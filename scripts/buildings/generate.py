# /// script
# requires-python = ">=3.12"
# dependencies = ["shapely==2.1.2", "rasterio==1.5.0"]
# ///

"""Convert municipal INSPIRE Buildings into compact building-volume tiles."""

import argparse
from collections import defaultdict
from contextlib import nullcontext
import json
from math import floor
from pathlib import Path
import tempfile
from urllib.request import urlretrieve
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np
import rasterio
from rasterio.features import geometry_mask, geometry_window
from rasterio.errors import WindowError
from shapely import make_valid, orient_polygons, union_all
from shapely.affinity import affine_transform
from shapely.geometry import Polygon


CADASTRE_URL = (
    "https://www.catastro.hacienda.gob.es/INSPIRE/Buildings/28/"
    "28022-BOADILLA%20DEL%20MONTE/A.ES.SDGC.BU.28022.zip"
)
PARCEL_URL = CADASTRE_URL.replace("Buildings/", "CadastralParcels/").replace(".BU.", ".CP.")
HEIGHT_URL = (
    "https://wcs-mds.idee.es/mds?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage"
    "&COVERAGEID=mdsn_e025&FORMAT=image/tiff"
    "&SUBSET=x%28419000%2C429000%29&SUBSET=y%284470000%2C4479000%29"
)
EASTING = 425000
NORTHING = 4473000
TILE_SIZE = 400
PALACE_REFERENCE = "6135601VK2763S"
NAMESPACES = {
    "gml": "http://www.opengis.net/gml/3.2",
    "base": "urn:x-inspire:specification:gmlas:BaseTypes:3.2",
    "bu": "http://inspire.jrc.ec.europa.eu/schemas/bu-ext2d/2.0",
    "core": "http://inspire.jrc.ec.europa.eu/schemas/bu-core2d/2.0",
}


def features(archive, file_type):
    entry = next(name for name in archive.namelist() if name.lower().endswith(f".{file_type}.gml"))
    with archive.open(entry) as stream:
        events = ET.iterparse(stream, events=("start", "end"))
        _, root = next(events)
        for event, member in events:
            if event == "end" and member.tag.endswith(("}featureMember", "}member")):
                yield member[0]
                root.remove(member)


def polygon_components(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif geometry.geom_type in {"MultiPolygon", "GeometryCollection"}:
        for child in geometry.geoms:
            yield from polygon_components(child)


def points(ring):
    coordinates = ring.findtext(".//gml:posList", namespaces=NAMESPACES)
    if not coordinates:
        return []
    numbers = map(float, coordinates.split())
    return [(easting - EASTING, NORTHING - northing) for easting, northing in zip(numbers, numbers)]


def read_polygons(feature):
    for surface in feature.findall(".//gml:Surface", NAMESPACES):
        if not surface.attrib.get("srsName", "").endswith((":25830", "/25830")):
            raise ValueError(f"Expected EPSG:25830 geometry, got {surface.attrib.get('srsName')}")
        for patch in surface.findall(".//gml:PolygonPatch", NAMESPACES):
            exterior = patch.find("gml:exterior", NAMESPACES)
            if exterior is None:
                continue
            shell = points(exterior)
            if len(set(shell)) < 3:
                continue
            holes = [hole for ring in patch.findall("gml:interior", NAMESPACES) if len(set(hole := points(ring))) >= 3]
            polygon = Polygon(shell, holes)
            yield from polygon_components(polygon if polygon.is_valid else make_valid(polygon))


def ring_coordinates(ring):
    return [[round(x, 2), round(z, 2)] for x, z in list(ring.coords)[:-1]]


def measure_height(dataset, polygon, floors):
    if dataset is None or polygon.area < 9:
        return None
    georeferenced = affine_transform(polygon, [1, 0, 0, -1, EASTING, NORTHING])
    try:
        window = geometry_window(dataset, [georeferenced])
    except WindowError:
        return None
    cell_heights = dataset.read(1, window=window, masked=True)
    inside = geometry_mask([georeferenced], transform=dataset.window_transform(window),
                           out_shape=cell_heights.shape, invert=True)
    samples = cell_heights[inside].compressed()
    valid = samples[np.isfinite(samples) & (samples >= 1.8) & (samples <= 4.5 * floors + 7)]
    if len(valid) < 3 or len(valid) < 0.45 * len(samples):
        return None
    return round(float(np.quantile(valid, 0.7)), 1)


def encode_part(polygon, floors, heights):
    cleaned = polygon.simplify(0.10, preserve_topology=True)
    fixed = orient_polygons(cleaned)
    rings = [ring_coordinates(ring) for ring in [fixed.exterior, *fixed.interiors]]
    rings = [ring for ring in rings if len({tuple(point) for point in ring}) >= 3]
    part = {"floors": floors, "rings": rings}
    height = measure_height(heights, cleaned, floors)
    if height is not None:
        part["height"] = height
    return part


def read_catalog(archive):
    catalog = {}
    for feature in features(archive, "building"):
        reference = feature.findtext(".//base:localId", namespaces=NAMESPACES)
        use = feature.findtext("bu:currentUse", default="", namespaces=NAMESPACES)
        catalog[reference] = use
    return catalog


def read_parts(archive):
    buildings = defaultdict(lambda: defaultdict(list))
    for feature in features(archive, "buildingpart"):
        reference = feature.findtext(".//base:localId", namespaces=NAMESPACES)
        if not reference:
            continue
        floors = feature.findtext("bu:numberOfFloorsAboveGround", default="0", namespaces=NAMESPACES)
        if floors.strip().isdigit() and int(floors) > 0:
            parent = reference.split("_part", 1)[0]
            buildings[parent][int(floors)].extend(read_polygons(feature))
    return buildings


def read_parcels(path):
    parcels = {}
    with ZipFile(path) as archive:
        for record in features(archive, "cadastralparcel"):
            reference = record.findtext("{*}nationalCadastralReference")
            shape = max(read_polygons(record), key=lambda p: p.area, default=None)
            if shape is not None and 160 < shape.area < 5600:
                parcels[reference] = shape
    return parcels


def garden_plot(parcel, footprint, floors, use):
    if use != "1_residential" or floors > 3 or parcel is None:
        return None
    if not .035 < footprint.area / parcel.area < .57 or not parcel.covers(footprint.centroid):
        return None
    inset = parcel.buffer(-.24, join_style="mitre").simplify(.28)
    if inset.geom_type == "Polygon" and not inset.is_empty:
        return ring_coordinates(inset.exterior)
    return None


def merge_ring(tiles, ring_path):
    """Append OSM footprints from the municipal buffer band, keyed by their center tile."""
    for building in json.loads(Path(ring_path).read_text()):
        x, z = building["center"]
        tiles[f"{floor(x / TILE_SIZE)}_{floor(z / TILE_SIZE)}"].append(building)


def convert_archive(archive_path, destination, height_path=None, parcel_path=None, ring_path=None):
    parcels = read_parcels(parcel_path) if parcel_path else {}
    height_source = rasterio.open(height_path) if height_path else nullcontext(None)
    with ZipFile(archive_path) as archive, height_source as heights:
        if heights is not None and heights.crs.to_epsg() not in {25830, 3042}:
            raise ValueError(f"Expected ETRS89 / UTM zone 30, got {heights.crs}")
        catalog = read_catalog(archive)
        tiles = defaultdict(list)
        for reference, groups in sorted(read_parts(archive).items()):
            parts = []
            shapes = []
            for floors, polygons in sorted(groups.items()):
                merged = union_all(polygons, grid_size=0.01)
                for polygon in polygon_components(merged):
                    if polygon.area < 0.65:
                        continue
                    part = encode_part(polygon, floors, heights)
                    if part["rings"]:
                        parts.append(part)
                        shapes.append(polygon)
            if not parts:
                continue
            footprint = union_all(shapes, grid_size=0.01)
            center = footprint.centroid
            x, z = round(center.x, 2), round(center.y, 2)
            building = {"id": reference, "center": [x, z], "parts": parts}
            use = catalog.get(reference)
            if reference == PALACE_REFERENCE:
                building["kind"] = "palace"
            elif use == "3_industrial":
                building["kind"] = "industrial"
            if garden := garden_plot(parcels.get(reference), footprint, max(groups), use):
                building["garden"] = garden
            tiles[f"{floor(x / TILE_SIZE)}_{floor(z / TILE_SIZE)}"].append(building)

    if ring_path is not None:
        merge_ring(tiles, ring_path)
    destination.mkdir(parents=True, exist_ok=True)
    for key, buildings in tiles.items():
        (destination / f"{key}.json").write_text(json.dumps(buildings, separators=(",", ":")) + "\n")
    index = sorted(tiles, key=lambda key: tuple(map(int, key.split("_"))))
    (destination / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    return sum(map(len, tiles.values())), len(tiles)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Use a local INSPIRE municipal ZIP instead of downloading it")
    parser.add_argument("--parcels", type=Path, help="Local municipal cadastral parcels ZIP")
    parser.add_argument("--heights", type=Path, help="Use a local IGN MDSnE2.5 GeoTIFF")
    parser.add_argument("--ring", type=Path, help="Merge OSM ring-buildings.json footprints from the buffer band")
    parser.add_argument("--download-heights", action="store_true", help="Download the IGN building-height raster")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[2] / "public/buildings")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="boadilla-buildings-") as temporary:
        archive = args.archive or Path(temporary) / "buildings.zip"
        if args.archive is None:
            urlretrieve(CADASTRE_URL, archive)
        heights = args.heights
        if heights is None and args.download_heights:
            heights = Path(temporary) / "heights.tif"
            urlretrieve(HEIGHT_URL, heights)
        parcels = args.parcels or Path(temporary) / "parcels.zip"
        if args.parcels is None:
            urlretrieve(PARCEL_URL, parcels)
        buildings, tiles = convert_archive(archive, args.output, heights, parcels, args.ring)
    print(f"Wrote {buildings:,} buildings in {tiles:,} tiles to {args.output}")


if __name__ == "__main__":
    main()
