import argparse
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
EXTENT = (-6400, -6400, 4800, 4800)
ORIGIN = (425000, 4473000)
TILE_METRES = 400
HEIGHT_STEP = 10
BASE_PIXELS = 4096
PNOA_WMS = "https://www.ign.es/wms-inspire/pnoa-ma"
MDT_WCS = "https://servicios.idee.es/wcs-inspire/mdt"


def bounds(left, top, right, bottom):
    """Convert local bounds to ETRS89 / UTM zone 30N in OGC order."""
    easting, northing = ORIGIN
    return easting + left, northing - bottom, easting + right, northing - top


def ortho_url(extent, width, height):
    return PNOA_WMS + "?" + urlencode({
        "SERVICE": "WMS",
        "VERSION": "1.3.0",
        "REQUEST": "GetMap",
        "LAYERS": "OI.OrthoimageCoverage",
        "STYLES": "",
        "CRS": "EPSG:25830",
        "BBOX": ",".join(map(str, bounds(*extent))),
        "WIDTH": width,
        "HEIGHT": height,
        "FORMAT": "image/jpeg",
    })


def height_url():
    left, bottom, right, top = bounds(*EXTENT)
    # Include the 5 m source cells needed to interpolate both ends of each axis.
    return MDT_WCS + "?" + urlencode([
        ("SERVICE", "WCS"),
        ("VERSION", "2.0.1"),
        ("REQUEST", "GetCoverage"),
        ("COVERAGEID", "Elevacion25830_5"),
        ("FORMAT", "ArcGrid"),
        ("SUBSET", f"x({left - 5},{right + 5})"),
        ("SUBSET", f"y({bottom - 5},{top + 5})"),
    ])


def read_arc_grid(source):
    # The WCS delivers the ASCII grid in a multipart response alongside metadata.
    for line in source:
        if line.startswith(b"ncols "):
            break
    else:
        raise ValueError("The WCS response did not contain an ArcGrid coverage")
    header = dict(field.split() for field in [line, *(next(source) for _ in range(4))])
    if b"dx" in header:
        key, value = next(source).split()
        header[key] = value
    width = int(header[b"ncols"])
    height = int(header[b"nrows"])
    dx = float(header.get(b"dx", header.get(b"cellsize")))
    dy = float(header.get(b"dy", header.get(b"cellsize")))
    source_left = float(header[b"xllcorner"]) + dx / 2
    source_top = float(header[b"yllcorner"]) + dy * (height - 0.5)
    rows = (line for line in source if line.strip() and not line.startswith(b"NODATA_value"))
    elevation = np.loadtxt(rows, dtype=np.float32, max_rows=height)
    if elevation.shape != (height, width):
        raise ValueError("The WCS grid data and header dimensions differ")
    return elevation, source_left, source_top, dx, dy


def sample_heights(source, utm_bounds, step):
    elevation, source_left, source_top, width_metres, height_metres = read_arc_grid(source)
    height, width = elevation.shape
    left, bottom, right, top = utm_bounds
    xs = (np.arange(left, right + 1, step) - source_left) / width_metres
    ys = (source_top - np.arange(top, bottom - 1, -step)) / height_metres
    if xs[0] < 0 or ys[0] < 0 or xs[-1] >= width - 1 or ys[-1] >= height - 1:
        raise ValueError("The WCS grid does not cover the requested height samples")

    columns = xs.astype(int)[None, :]
    rows = ys.astype(int)[:, None]
    dx = xs[None, :] - columns
    dy = ys[:, None] - rows
    upper = elevation[rows, columns] * (1 - dx) + elevation[rows, columns + 1] * dx
    lower = elevation[rows + 1, columns] * (1 - dx) + elevation[rows + 1, columns + 1] * dx
    decimetres = np.rint(10 * (upper * (1 - dy) + lower * dy))
    if not np.all(np.isfinite(decimetres) & (decimetres >= -32768) & (decimetres <= 32767)):
        raise ValueError("The WCS grid contains invalid elevations")
    return decimetres.astype("<i2")


def detail_blocks():
    # Group neighboring tiles into requests within the WMS 4096 px image limit.
    x_breaks = [-16, -11, -7, -3, 1, 6, 11, 12]
    z_breaks = [-16, -12, -8, -4, 0, 4, 8, 12]
    for top, bottom in zip(z_breaks, z_breaks[1:]):
        for left, right in zip(x_breaks, x_breaks[1:]):
            if left == 1 and top in (-4, 0):
                # Preserve native 25 cm samples around the palace and the old town.
                for north in (top, top + 2):
                    yield left, north, 2, 2, 1600
                yield left + 2, top, 3, 4, 1024
                continue
            urban = -11 <= left < 1 and -12 <= top < 4
            yield left, top, right - left, bottom - top, 1024 if urban else 768


def write_tiles(atlas, output, block, land=None):
    left, top, width, height, size = block
    if atlas.size != (width * size, height * size):
        raise ValueError(f"Unexpected WMS block dimensions {atlas.size} for {block}")
    quality = {1600: 87, 1024: 68}.get(size, 48)
    tiles = []
    for row in range(height):
        for column in range(width):
            tile = atlas.crop((column * size, row * size, (column + 1) * size, (row + 1) * size))
            name = f"{left + column}_{top + row}"
            if land is not None and name not in land:
                continue
            tile.save(output / f"{name}.webp", quality=quality, method=4)
            tiles.append(name)
    return tiles


def fetch(cache_path, url):
    if not cache_path.exists():
        print(f"Downloading {cache_path.name}", flush=True)
        temporary = cache_path.with_suffix(cache_path.suffix + ".part")
        try:
            subprocess.run([
                "curl", "--fail", "--silent", "--show-error", "--location", "--compressed",
                "--max-time", "120", "--retry", "2", "--output", str(temporary), url,
            ], check=True)
            temporary.replace(cache_path)
        finally:
            temporary.unlink(missing_ok=True)
    return cache_path


def generate(output, cache):
    output.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)

    base_path = fetch(cache / "base.jpg", ortho_url(EXTENT, BASE_PIXELS, BASE_PIXELS))
    with Image.open(base_path) as base:
        if base.size != (BASE_PIXELS, BASE_PIXELS):
            raise ValueError(f"Unexpected WMS base dimensions {base.size}")
        base.save(output / "base.webp", quality=82, method=4)

    with fetch(cache / "mdt5-padded.asc", height_url()).open("rb") as grid:
        heights = sample_heights(grid, bounds(*EXTENT), HEIGHT_STEP)
    heights.tofile(output / "heights.bin")
    print(f"Elevations in m: min {heights.min() / 10:.1f}, mean {heights.mean() / 10:.1f}, "
          f"max {heights.max() / 10:.1f}", flush=True)

    coastline = Path(__file__).with_name("land.mjs")
    land = set(json.loads(subprocess.check_output(["node", coastline, output / "heights.bin"])))

    def generate_block(block):
        left, top, width, height, size = block
        if not any(f"{x}_{z}" in land for x in range(left, left + width) for z in range(top, top + height)):
            return []
        extent = tuple(edge * TILE_METRES for edge in (left, top, left + width, top + height))
        path = cache / f"pnoa-{left}_{top}_{width}_{height}_{size}.jpg"
        with Image.open(fetch(path, ortho_url(extent, width * size, height * size))) as atlas:
            return write_tiles(atlas, output, block, land)

    with ThreadPoolExecutor(max_workers=2) as workers:
        tiles = [name for block in workers.map(generate_block, detail_blocks()) for name in block]
    if set(tiles) != land:
        raise ValueError("Missing aerial coverage on land")
    index = output / "index.json"
    previous = json.loads(index.read_text()) if index.exists() else []
    index.write_text(json.dumps(tiles, separators=(",", ":")) + "\n")
    for old in set(previous) - land:
        if old.count("_") == 1 and all(part.removeprefix("-").isdigit() for part in old.split("_")):
            (output / f"{old}.webp").unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Generate the terrain assets from IGN data.")
    parser.add_argument("--cache", type=Path, required=True, help="directory for reusable IGN responses")
    parser.add_argument("--output", type=Path, default=ROOT / "public/terrain", help="asset directory")
    args = parser.parse_args()
    generate(args.output, args.cache)


if __name__ == "__main__":
    main()
