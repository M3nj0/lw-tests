# /// script
# requires-python = ">=3.13"
# dependencies = ["osmium==4.3.1", "pyproj==3.8.0", "shapely==2.2.0"]
# ///

import argparse
import json
import re
from collections import Counter, defaultdict
from math import floor
from pathlib import Path

import osmium
import shapely
from pyproj import Transformer


MUNICIPALITY = 345607
SEARCH_BOUNDS = (-3.97, 40.36, -3.82, 40.47)
TILE_SIZE = 400
PRECISION = 0.01
# The island renders land up to ~285 m past the municipal ring, so streets and the
# footprints of the neighbouring municipalities are kept inside this buffer band.
RING = 260
PROJECT = Transformer.from_crs(4326, 25830, always_xy=True)
WKB = osmium.geom.WKBFactory()

ROAD_WIDTHS = {
    "motorway": 11, "trunk": 8, "primary": 8, "secondary": 7, "tertiary": 6.5,
    "motorway_link": 5, "trunk_link": 5, "primary_link": 5, "secondary_link": 5, "tertiary_link": 4.5,
    "unclassified": 5.5, "residential": 5.5, "living_street": 4, "service": 3.5,
    "road": 4, "pedestrian": 4, "track": 3, "cycleway": 2.2, "footway": 1.8,
    "bridleway": 1.8, "path": 1.4, "steps": 1.6,
}
LANE_WIDTHS = {
    "motorway": 3.5, "trunk": 3.5, "primary": 3.4, "secondary": 3.3, "tertiary": 3.2,
    "unclassified": 3, "residential": 3, "living_street": 3, "service": 3,
}
WATER_WIDTHS = {"river": 6, "canal": 4, "stream": 1.8, "ditch": 0.8, "drain": 0.8}
AREA_TAGS = {
    "amenity": {"parking": "parking", "marketplace": "paved"},
    "golf": {"bunker": "sand", "fairway": "grass", "green": "grass", "tee": "grass", "rough": "scrub"},
    "landuse": {
        "forest": "forest", "grass": "grass", "meadow": "grass", "village_green": "grass",
        "cemetery": "park", "recreation_ground": "park", "orchard": "farmland", "vineyard": "farmland",
        "plant_nursery": "farmland", "allotments": "farmland", "farmland": "farmland", "farmyard": "farmland",
        "reservoir": "water", "residential": "residential", "industrial": "industrial",
        "commercial": "commercial", "retail": "commercial",
    },
    "leisure": {
        "swimming_pool": "pool", "dog_park": "park", "garden": "park", "park": "park",
        "golf_course": "golf", "pitch": "sports", "sports_centre": "sports", "track": "sports",
    },
    "natural": {
        "wood": "forest", "scrub": "scrub", "heath": "scrub", "shrubbery": "scrub",
        "grassland": "grass", "sand": "sand", "beach": "sand", "water": "water",
    },
    "waterway": {"riverbank": "water", "dock": "water"},
}
AREA_ORDER = ("leisure", "waterway", "natural", "golf", "amenity", "landuse")
FILTER_KEYS = ("railway", "boundary", "highway", "area:highway", "building", "building:levels", *AREA_TAGS)
MEASURE = re.compile(r"\s*(\d+(?:[.,]\d+)?)\s*(?:m)?\s*")
TILE_NAME = re.compile(r"-?\d+_-?\d+\.json")


def project(lon, lat):
    easting, northing = PROJECT.transform(lon, lat)
    return easting - 425000, 4473000 - northing


def measure(value):
    match = MEASURE.fullmatch(value or "")
    return float(match[1].replace(",", ".")) if match else 0


def road_width(tags, kind):
    width = measure(tags.get("width")) or measure(tags.get("est_width"))
    lanes = tags.get("lanes", "")
    if not width and kind in LANE_WIDTHS and lanes.isdecimal():
        width = int(lanes) * LANE_WIDTHS[kind]
    return round(width or ROAD_WIDTHS[kind], 2)


def area_kind(tags):
    if tags.get("area") == "no" or tags.get("location") == "underground" or tags.get("building") == "roof":
        return None
    if tags.get("building") and tags.get("leisure") in {"swimming_pool", "sports_centre"}:
        return None
    for key in AREA_ORDER:
        if kind := AREA_TAGS[key].get(tags.get(key)):
            return kind
    if tags.get("area:highway") or (tags.get("area") == "yes" and tags.get("highway") in ROAD_WIDTHS):
        return "paved"
    return None


def components(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for component in geometry.geoms:
            yield from components(component, kind)


def projected(wkb):
    geometry = shapely.from_wkb(wkb)
    west, south, east, north = geometry.bounds
    limit_west, limit_south, limit_east, limit_north = SEARCH_BOUNDS
    if east < limit_west or west > limit_east or north < limit_south or south > limit_north:
        return None
    return shapely.transform(geometry, project, interleaved=False)


def read_osm(source):
    objects = osmium.FileProcessor(source).with_areas().with_filter(osmium.filter.KeyFilter(*FILTER_KEYS))
    boundary = None
    roads, areas, trees, crossings, rails, buildings = [], [], [], [], [], []
    area_ways, assembled_relations = [], set()
    outer_members = {}
    for feature in objects:
        tags = feature.tags
        if feature.is_node():
            tree = tags.get("natural") == "tree"
            marked = tags.get("highway") == "crossing" and tags.get("crossing") != "unmarked"
            if (tree or marked) and feature.location.valid():
                lon, lat = feature.location.lon, feature.location.lat
                if SEARCH_BOUNDS[0] <= lon <= SEARCH_BOUNDS[2] and SEARCH_BOUNDS[1] <= lat <= SEARCH_BOUNDS[3]:
                    (trees if tree else crossings).append(shapely.Point(project(lon, lat)))
        elif feature.is_way():
            highway, waterway = tags.get("highway"), tags.get("waterway")
            is_road = highway in ROAD_WIDTHS and tags.get("area") != "yes"
            is_water = waterway in WATER_WIDTHS and tags.get("tunnel", "no") == "no"
            rail = tags.get("railway") in {"light_rail", "tram"} and tags.get("tunnel", "no") == "no"
            if not (is_road or is_water or rail):
                continue
            try:
                line = projected(WKB.create_linestring(feature))
            except (RuntimeError, ValueError):
                continue
            if line is None:
                continue
            if rail:
                rails.append(line)
            if is_road:
                road = {"t": highway, "w": road_width(tags, highway)}
                if name := tags.get("name") or tags.get("ref"):
                    road["n"] = name
                roads.append((line, road))
            if is_water:
                width = measure(tags.get("width")) or WATER_WIDTHS[waterway]
                areas.append((line.buffer(width / 2, quad_segs=3), "water"))
        elif feature.is_relation() and tags.get("type") in {"multipolygon", "boundary"}:
            if kind := area_kind(tags):
                outer_members[feature.id] = [
                    member.ref for member in feature.members if member.type == "w" and member.role in {"outer", ""}
                ]
        elif feature.is_area():
            is_boundary = not feature.from_way() and feature.orig_id() == MUNICIPALITY
            building = tags.get("building")
            is_building = (
                feature.from_way() and building and building not in {"no", "roof"}
                and tags.get("location") != "underground" and not tags.get("building:part")
            )
            kind = area_kind(tags)
            if not (is_boundary or kind or is_building):
                continue
            try:
                shape = projected(WKB.create_multipolygon(feature))
            except (RuntimeError, ValueError):
                continue
            if shape is None:
                continue
            shape = shape if shape.is_valid else shapely.make_valid(shape)
            polygons = list(components(shape, "Polygon"))
            if is_boundary:
                if len(polygons) != 1 or polygons[0].interiors:
                    raise ValueError(f"Municipal relation {MUNICIPALITY} must have one exterior ring")
                boundary = polygons[0]
            elif is_building:
                levels = tags.get("building:levels", "")
                floors = int(levels) if levels.isdigit() and int(levels) > 0 else 2
                buildings.extend((part, floors, feature.orig_id()) for part in polygons if part.area >= 4)
            elif feature.from_way():
                area_ways.extend((part, kind, feature.orig_id()) for part in polygons)
            else:
                if polygons:
                    assembled_relations.add((feature.orig_id(), kind))
                areas.extend((part, kind) for part in polygons)
    if boundary is None:
        raise ValueError(f"Municipal relation {MUNICIPALITY} was not found in {source}")
    # A tagged outer way may repeat its relation and cover the relation's holes.
    repeated = {
        (way, kind) for relation, kind in assembled_relations for way in outer_members.get(relation, [])
    }
    areas.extend((part, kind) for part, kind, way in area_ways if (way, kind) not in repeated)
    return boundary, roads, areas, trees, crossings, rails, buildings


def grid_ids(geometry):
    west, south, east, north = geometry.bounds
    for i in range(floor(west / TILE_SIZE), floor(east / TILE_SIZE) + 1):
        for j in range(floor(south / TILE_SIZE), floor(north / TILE_SIZE) + 1):
            yield i, j


def tile_geometry(i, j):
    return shapely.box(i * TILE_SIZE, j * TILE_SIZE, (i + 1) * TILE_SIZE, (j + 1) * TILE_SIZE)


def tile_parts(shape, municipality, tile_bounds, kind):
    if not municipality.intersects(shape):
        return
    municipal_part = shapely.intersection(shape, municipality, grid_size=PRECISION)
    for component in components(municipal_part, kind):
        for tile in grid_ids(component):
            if tile in tile_bounds:
                clipped = shapely.intersection(component, tile_bounds[tile], grid_size=PRECISION)
                yield from ((tile, part) for part in components(clipped, kind))


def coordinates(line, closed=True):
    points = line.coords if closed else line.coords[:-1]
    return [[round(x, 2), round(z, 2)] for x, z in points]


def build_tiles(boundary, ring, roads, areas, trees, crossings, rails):
    shapely.prepare(boundary)
    shapely.prepare(ring)
    bounds = {tile: tile_geometry(*tile) for tile in grid_ids(ring)}
    tiles = defaultdict(lambda: {"roads": [], "areas": []})
    for shape, road in roads:
        for tile, line in tile_parts(shape, ring, bounds, "LineString"):
            tiles[tile]["roads"].append({"p": coordinates(line), **road})
    for shape, kind in sorted(areas, key=lambda entry: -entry[0].area):
        for tile, polygon in tile_parts(shape, boundary, bounds, "Polygon"):
            polygon = shapely.orient_polygons(polygon)
            area = {"p": coordinates(polygon.exterior, closed=False), "t": kind}
            if polygon.interiors:
                area["h"] = [coordinates(ring, closed=False) for ring in polygon.interiors]
            tiles[tile]["areas"].append(area)
    for rail in rails:
        for tile, segment in tile_parts(rail, boundary, bounds, "LineString"):
            tiles[tile].setdefault("rails", []).append(coordinates(segment))
    for label, points in [("trees", trees), ("crossings", crossings)]:
        for point in points:
            point = shapely.set_precision(point, PRECISION)
            if boundary.covers(point):
                tile = next(grid_ids(point))
                tiles[tile].setdefault(label, []).extend(coordinates(point))
    return tiles


def ring_building_data(boundary, ring, buildings):
    shapely.prepare(boundary)
    shapely.prepare(ring)
    result = []
    for polygon, floors, identifier in buildings:
        # Inside-the-municipality volumes come from the cadastral archive; only the
        # band outside the ring is filled from OpenStreetMap.
        if polygon.intersects(boundary) or not ring.covers(polygon):
            continue
        polygon = shapely.set_precision(polygon, PRECISION)
        if polygon.is_empty or polygon.area < 4:
            continue
        fixed = shapely.orient_polygons(polygon)
        rings = [coordinates(fixed.exterior, closed=False)]
        rings += [coordinates(hole, closed=False) for hole in fixed.interiors]
        rings = [ring for ring in rings if len({tuple(point) for point in ring}) >= 3]
        if not rings:
            continue
        center = fixed.centroid
        result.append({
            "id": f"osm{identifier}",
            "center": [round(center.x, 2), round(center.y, 2)],
            "parts": [{"floors": floors, "rings": rings}],
        })
    return result


def write_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(path)


def write_tiles(output, boundary, tiles):
    output.mkdir(parents=True, exist_ok=True)
    write_json(output / "boundary.json", coordinates(boundary.exterior))
    tile_names = [f"{i}_{j}" for i, j in sorted(tiles)]
    area_counts = Counter()
    road_count, tree_count = 0, 0
    for (i, j), tile in tiles.items():
        write_json(output / f"{i}_{j}.json", tile)
        road_count += len(tile["roads"])
        tree_count += len(tile.get("trees", []))
        area_counts.update(area["t"] for area in tile["areas"])
    write_json(output / "index.json", tile_names)
    active = {f"{name}.json" for name in tile_names}
    for path in output.glob("*.json"):
        if TILE_NAME.fullmatch(path.name) and path.name not in active:
            path.unlink()
    print(f"{len(tiles)} tiles, {road_count} road sections, {sum(area_counts.values())} area fragments, {tree_count} trees")
    print(dict(sorted(area_counts.items())))


def main():
    parser = argparse.ArgumentParser(description="Generate Boadilla's OpenStreetMap tiles from a Madrid extract")
    parser.add_argument("source", type=Path)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[2] / "public/geo")
    args = parser.parse_args()
    boundary, roads, areas, trees, crossings, rails, buildings = read_osm(args.source)
    ring = boundary.buffer(RING)
    ring_buildings = ring_building_data(boundary, ring, buildings)
    tiles = build_tiles(boundary, ring, roads, areas, trees, crossings, rails)
    write_tiles(args.output, boundary, tiles)
    write_json(args.output / "ring-buildings.json", ring_buildings)
    print(f"{len(ring_buildings)} ring buildings written to ring-buildings.json")


if __name__ == "__main__":
    main()
