import argparse
import json
import subprocess
from itertools import groupby
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from PIL import Image
from shapely import LineString, Polygon, STRtree, contains_xy, points

from generate import ORIGIN, ROOT, TILE_METRES, fetch, read_arc_grid

MDS_WCS = "https://wcs-mds.idee.es/mds"
MIN_HEIGHT = 3.25
MIN_SPACING = 5.2
# Upper terrace from the palace facade to the garden's retaining wall.
PALACE_TERRACE = Polygon([(790, -253), (869, -325), (918, -272), (836.3, -198.5)])


def vegetation_url():
    return MDS_WCS + "?" + urlencode([
        ("SERVICE", "WCS"),
        ("VERSION", "2.0.1"),
        ("REQUEST", "GetCoverage"),
        ("COVERAGEID", "mdsn_v025"),
        ("FORMAT", "ArcGrid"),
        ("SUBSET", "x(419200,428910)"),
        ("SUBSET", "y(4470065,4478800)"),
    ])


def inside_boundary(xs, zs, boundary):
    """Find which pixel centers lie inside the municipality by scanline crossings."""
    vertices = np.asarray(boundary)
    x_start, z_start = vertices.T
    x_end, z_end = np.roll(vertices, -1, axis=0).T
    inside = np.empty((len(zs), len(xs)), dtype=bool)
    for row, z in enumerate(zs):
        crossing = (z_start > z) != (z_end > z)
        intersections = x_start[crossing] + (
            (z - z_start[crossing]) * (x_end[crossing] - x_start[crossing])
            / (z_end[crossing] - z_start[crossing])
        )
        inside[row] = np.searchsorted(np.sort(intersections), xs, side="right") % 2
    return inside


def canopy_peaks(canopy, allowed, step):
    """Pick dominant canopy cells, resolving ties by north-to-south, west-to-east order."""
    padded = np.pad(canopy, 1, constant_values=-np.inf)
    height, width = canopy.shape
    candidates = allowed & np.isfinite(canopy) & (canopy >= MIN_HEIGHT)
    for row in range(3):
        for col in range(3):
            candidates &= canopy >= padded[row:row + height, col:col + width]
    rows, cols = np.nonzero(candidates)
    order = np.argsort(-canopy[rows, cols], kind="stable")

    radius = int(MIN_SPACING / step)
    axis = np.arange(-radius, radius + 1)
    disk = step ** 2 * (axis[:, None] ** 2 + axis[None, :] ** 2) <= MIN_SPACING ** 2
    suppressed = np.zeros((height + 2 * radius, width + 2 * radius), dtype=bool)
    selected = []
    for point in order:
        row, col = rows[point], cols[point]
        if not suppressed[row + radius, col + radius]:
            selected.append(point)
            suppressed[row:row + 2 * radius + 1, col:col + 2 * radius + 1] |= disk
    return rows[selected], cols[selected]


def write_tree_tiles(output, xs, zs, heights):
    output.mkdir(parents=True, exist_ok=True)
    xs = np.rint(xs * 10).astype(int)
    zs = np.rint(zs * 10).astype(int)
    tile_size = TILE_METRES * 10
    west, north = xs // tile_size, zs // tile_size
    records = np.column_stack((xs % tile_size, zs % tile_size, np.rint(heights * 10))).astype("<i2")
    order = np.lexsort((xs, zs, west, north))
    names = []
    for (i, j), indices in groupby(order, key=lambda index: (west[index], north[index])):
        name = f"{i}_{j}"
        records[list(indices)].tofile(output / f"{name}.bin")
        names.append(name)
    (output / "index.json").write_text(json.dumps(names, separators=(",", ":")) + "\n")
    return len(names)


def planting_mask(root, xs, zs):
    """Keep trunks off mapped structures, transport routes and open surfaces."""
    candidates = STRtree(points(xs, zs))
    obstacles, distances = [], []

    def exclude(shape, clearance):
        obstacles.append(shape)
        distances.append(clearance)

    def contents(layer):
        folder = root / layer
        for key in json.loads((folder / "index.json").read_text()):
            yield json.loads((folder / f"{key}.json").read_text())

    # The clipped parterres and their hedges are already modelled in the viewer.
    exclude(PALACE_TERRACE, 2)
    for buildings in contents("buildings"):
        for building in buildings:
            for part in building["parts"]:
                outer, *holes = part["rings"]
                exclude(Polygon(outer, holes), 1.5)
    for geo in contents("geo"):
        for area in geo.get("areas", []):
            if area["t"] in {"water", "pool", "sports", "parking", "paved"}:
                exclude(Polygon(area["p"], area.get("h")), .5)
        for road in geo["roads"]:
            exclude(LineString(road["p"]), road["w"] / 2 + .5)
        for rail in geo.get("rails", []):
            exclude(LineString(rail), 2)

    # Query the whole island so an obstacle also protects the next tile.
    keep = np.ones(len(xs), dtype=bool)
    _, blocked = candidates.query(obstacles, predicate="dwithin", distance=distances)
    keep[blocked] = False
    return keep


def visible_canopy(terrain, xs, zs):
    """Check the older survey against a two-metre patch of the 2023 orthophoto."""
    keep = np.zeros(len(xs), dtype=bool)
    west, north = xs // TILE_METRES, zs // TILE_METRES
    offsets = np.linspace(-1, 1, 5)
    for i, j in set(zip(west, north)):
        ids = np.flatnonzero((west == i) & (north == j))
        with Image.open(terrain / f"{int(i)}_{int(j)}.webp") as tile:
            def pixels(coords):
                samples = coords[ids, None] % TILE_METRES + offsets
                return np.clip(samples * tile.width / TILE_METRES, 0, tile.width - 1).astype(int)

            samples = np.asarray(tile)[pixels(zs)[:, :, None], pixels(xs)[:, None, :]]
            red, green, blue = samples.astype(np.int16).transpose(3, 0, 1, 2)
            foliage = (green > red) & (green >= blue - 3) & (green < 145)
            keep[ids] = foliage.mean(axis=(1, 2)) >= .4
    return keep


def main():
    parser = argparse.ArgumentParser(description="Generate canopy peak tiles from IGN LiDAR data.")
    parser.add_argument("--cache", type=Path, required=True, help="directory for reusable IGN responses")
    parser.add_argument("--output", type=Path, default=ROOT / "public/trees", help="asset directory")
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    with fetch(args.cache / "mdsv.asc", vegetation_url()).open("rb") as source:
        canopy, left, top, dx, dy = read_arc_grid(source)
    boundary = json.loads((ROOT / "public/geo/boundary.json").read_text())
    xs = left - ORIGIN[0] + np.arange(canopy.shape[1]) * dx
    zs = ORIGIN[1] - top + np.arange(canopy.shape[0]) * dy
    rows, columns = canopy_peaks(canopy, inside_boundary(xs, zs, boundary), min(dx, dy))
    planting = json.loads(subprocess.check_output(["node", Path(__file__).with_name("planting.mjs")]))
    survey = np.column_stack((xs[columns], zs[rows], canopy[rows, columns]))
    records = np.vstack((survey, planting["coast"], planting["orchard"]))
    xs, zs, heights = np.round(records, 1).T
    keep = planting_mask(ROOT / "public", xs, zs)
    # Keep only designed rows inside the landscaped grounds.
    orchard_start = len(survey) + len(planting["coast"])
    garden = Polygon(planting["garden"])
    keep[:orchard_start] &= ~contains_xy(garden, xs[:orchard_start], zs[:orchard_start])
    check = np.flatnonzero(keep[:orchard_start])
    keep[check] = visible_canopy(ROOT / "public/terrain", xs[check], zs[check])
    tiles = write_tree_tiles(args.output, xs[keep], zs[keep], heights[keep])
    print(f"Canopy peaks: {keep[:len(survey)].sum()}, coastal planting: {keep[len(survey):orchard_start].sum()}, "
          f"garden trees: {keep[orchard_start:].sum()} across {tiles} tiles")


if __name__ == "__main__":
    main()
