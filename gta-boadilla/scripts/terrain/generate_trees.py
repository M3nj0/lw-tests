import argparse
import json
from itertools import groupby
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from PIL import Image, ImageDraw

from generate import ORIGIN, ROOT, TILE_METRES, fetch, read_arc_grid

MDS_WCS = "https://wcs-mds.idee.es/mds"
MIN_HEIGHT = 3.25
MIN_SPACING = 5.2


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
    """Reject outdated canopy peaks on present-day roofs, carriageways and tracks."""
    grid = Image.new("1", (11200, 11200))
    draw = ImageDraw.Draw(grid)

    def coordinates(points):
        return [(round(x + 6400), round(z + 6400)) for x, z in points]

    def contents(layer):
        folder = root / layer
        for key in json.loads((folder / "index.json").read_text()):
            yield json.loads((folder / f"{key}.json").read_text())

    for buildings in contents("buildings"):
        for building in buildings:
            for part in building["parts"]:
                for i, ring in enumerate(part["rings"]):
                    draw.polygon(coordinates(ring), fill=int(i == 0))
    for geo in contents("geo"):
        for road in geo["roads"]:
            if road["w"] >= 3:
                draw.line(coordinates(road["p"]), fill=1, width=round(road["w"]))
        for rail in geo.get("rails", []):
            draw.line(coordinates(rail), fill=1, width=3)
    return ~np.asarray(grid)[np.rint(zs + 6400).astype(int), np.rint(xs + 6400).astype(int)]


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
    keep = planting_mask(ROOT / "public", xs[columns], zs[rows])
    rows, columns = rows[keep], columns[keep]
    heights = canopy[rows, columns]
    tiles = write_tree_tiles(args.output, xs[columns], zs[rows], heights)
    print(f"Canopy candidates: {len(heights)} across {tiles} tiles")


if __name__ == "__main__":
    main()
