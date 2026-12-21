# /// script
# requires-python = ">=3.13"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0", "shapely==2.2.0"]
# ///

import argparse
import json
import subprocess
import unicodedata
from collections import defaultdict
from math import atan2, degrees, floor, hypot
from pathlib import Path

import numpy as np
import shapely
from PIL import Image, ImageColor, ImageDraw


ROOT = Path(__file__).resolve().parents[2]
ORIGIN, SPAN = -6400, 11200
SIZE, SUPERSAMPLING = 4096, 2
OCEAN, SAND, LAND = "#124057", "#a39672", "#34414a"
AREA_COLORS = {
    "forest": "#415c4c", "scrub": "#485c48", "grass": "#566952", "park": "#60775a",
    "golf": "#587252", "farmland": "#55594c", "sand": "#8f8267", "sports": "#52756a",
    "water": "#3b849b", "pool": "#478ea2", "parking": "#465159", "paved": "#5c6669",
    "residential": "#3c4951", "industrial": "#465059", "commercial": "#495359",
}
ROAD_GROUPS = (
    ({"footway", "path", "bridleway", "steps", "cycleway", "track"}, "#909681", "#34423b", 0.9, 0.18),
    ({"service", "road"}, "#adae9c", "#303a3e", 1.15, 0.26),
    ({"residential", "living_street", "unclassified", "pedestrian"}, "#d6d1b5", "#2d363a", 1.9, 0.34),
    ({"tertiary", "secondary", "tertiary_link", "secondary_link"}, "#e5d0a2", "#303638", 2.8, 0.44),
    ({"primary", "trunk", "motorway", "primary_link", "trunk_link", "motorway_link"}, "#e7be7e", "#313635", 3.65, 0.55),
)
SEARCHABLE = set().union(*(group[0] for group in ROAD_GROUPS[1:])) - {"pedestrian"}


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def tile_payloads(folder):
    for tile in load_json(folder / "index.json"):
        yield load_json(folder / f"{tile}.json")


def street_key(name):
    return "".join(char for char in unicodedata.normalize("NFD", name.casefold()) if not unicodedata.combining(char))


def street_index(roads):
    named = defaultdict(list)
    for road in roads:
        if road["t"] in SEARCHABLE and (name := road.get("n", "").strip()):
            named[street_key(name)].append(road)
    results = []
    for key in sorted(named):
        routes = named[key]
        major = [road for road in routes if road["t"] != "service" and not road["t"].endswith("_link")]
        routes = major or routes
        lines = [shapely.LineString(road["p"]) for road in routes]
        network = shapely.line_merge(shapely.union_all(lines))
        sections = list(network.geoms) if network.geom_type == "MultiLineString" else [network]
        middle = max(sections, key=lambda section: section.length).interpolate(0.5, normalized=True)
        segments = []
        for road in routes:
            for (ax, az), (bx, bz) in zip(road["p"], road["p"][1:]):
                length = hypot(bx - ax, bz - az)
                if length:
                    x, z = (ax + bx) / 2, (az + bz) / 2
                    score = hypot(x - middle.x, z - middle.y) + max(0, 15 - length) * 2
                    segments.append((score, x, z, degrees(atan2(bx - ax, az - bz)) % 360))
        _, x, z, heading = min(segments)
        name = max((route["n"].strip() for route in routes), key=lambda label: (not label.isascii(), len(label)))
        results.append([name, round(x, 2), round(z, 2), round(heading, 1) % 360])
    return results


def to_pixel(point, size):
    x, z = point
    return (x - ORIGIN) * size / SPAN, (z - ORIGIN) * size / SPAN


def read_shore(geo):
    program = """
import { readFileSync } from 'node:fs'
import { Island, SIDE } from './src/map.ts'
const ring = JSON.parse(readFileSync(process.argv[1], 'utf8'))
const { shore } = new Island(new Int16Array(SIDE ** 2), ring)
process.stdout.write(Buffer.from(shore.buffer))
"""
    command = ["node", "--input-type=module", "-e", program, str((geo / "boundary.json").resolve())]
    raw = subprocess.run(command, cwd=ROOT, check=True, stdout=subprocess.PIPE).stdout
    side = round((len(raw) / 4) ** 0.5)
    return np.frombuffer(raw, dtype="<f4").reshape((side, side))


def render_background(shore, size):
    image = Image.new("RGB", (size, size))
    positions = (np.arange(size, dtype=np.float32) + 0.5) * ((len(shore) - 1) / size)
    indices = positions.astype(np.int32)
    u = positions - indices
    sea = np.array(ImageColor.getrgb(OCEAN), dtype=np.float32)
    shallows = np.array(ImageColor.getrgb("#226779"), dtype=np.float32)
    for first in range(0, size, 256):
        rows = indices[first:first + 256, None]
        v = (positions[first:first + 256] - rows[:, 0])[:, None]
        northwest = shore[rows, indices]
        northeast = shore[rows, indices + 1]
        southwest = shore[rows + 1, indices]
        southeast = shore[rows + 1, indices + 1]
        edge = np.where(
            u + v <= 1,
            northwest + (northeast - northwest) * u + (southwest - northwest) * v,
            southeast * (u + v - 1) + northeast * (1 - v) + southwest * (1 - u),
        )
        # Island caps distance offshore, where its coastal ripple no longer defines contours.
        near = np.clip(1 + edge / 230, 0, 1)[..., None] ** 1.9
        colors = sea + (shallows - sea) * near
        for contour, alpha in ((-185, 0.16), (-140, 0.20), (-97, 0.24), (-58, 0.28), (-25, 0.36), (-8, 0.46)):
            weight = np.clip(1 - np.abs(edge - contour) / 2.8, 0, 1)[..., None] * alpha
            colors += (np.array((111, 168, 169)) - colors) * weight
        colors[edge >= 0] = ImageColor.getrgb(SAND)
        colors[edge >= 75] = ImageColor.getrgb(LAND)
        image.paste(Image.fromarray(colors.astype(np.uint8)), (0, first))
    return image


def paint_polygon(image, rings, color):
    exterior = [to_pixel(point, image.width) for point in rings[0]]
    if len(rings) == 1:
        ImageDraw.Draw(image).polygon(exterior, fill=color)
        return
    left = floor(min(x for x, _ in exterior))
    top = floor(min(y for _, y in exterior))
    right = floor(max(x for x, _ in exterior)) + 1
    bottom = floor(max(y for _, y in exterior)) + 1
    mask = Image.new("L", (right - left, bottom - top))
    drawing = ImageDraw.Draw(mask)
    drawing.polygon([(x - left, y - top) for x, y in exterior], fill=255)
    for hole in rings[1:]:
        pixels = [to_pixel(point, image.width) for point in hole]
        drawing.polygon([(x - left, y - top) for x, y in pixels], fill=0)
    image.paste(color, (left, top, right, bottom), mask)


def draw_areas(image, areas):
    for area in areas:
        if color := AREA_COLORS.get(area["t"]):
            paint_polygon(image, [area["p"], *area.get("h", [])], color)


def draw_buildings(image, buildings):
    for building in buildings:
        for part in building["parts"]:
            color = "#6e7775" if building.get("kind") == "palace" else "#525c63"
            paint_polygon(image, part["rings"], color)


def draw_roads(image, roads):
    canvas = ImageDraw.Draw(image)
    scale = image.width / SIZE
    for types, fill, casing, minimum, multiplier in ROAD_GROUPS:
        paths = [
            ([to_pixel(point, image.width) for point in road["p"]], max(minimum, multiplier * road["w"]))
            for road in roads if road["t"] in types
        ]
        for color, trim in ((casing, 1.2), (fill, 0)):
            for path, width in paths:
                stroke = max(1, round((width + trim) * scale))
                canvas.line(path, fill=color, width=stroke, joint="curve")
                radius = (stroke - 1) / 2
                if radius:
                    for x, y in (path[0], path[-1]):
                        canvas.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)


def main():
    parser = argparse.ArgumentParser(description="Build the map atlas and street destinations")
    parser.add_argument("--geo", type=Path, default=ROOT / "public/geo")
    parser.add_argument("--buildings", type=Path, default=ROOT / "public/buildings")
    parser.add_argument("--streets-only", action="store_true", help="Refresh street destinations without rendering the atlas")
    args = parser.parse_args()
    tiles = list(tile_payloads(args.geo))
    roads = [road for tile in tiles for road in tile["roads"]]
    streets = street_index(roads)
    street_file = args.geo / "streets.tmp"
    street_file.write_text(json.dumps(streets, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    street_file.replace(args.geo / "streets.json")
    print(f"Indexed {len(streets)} streets")
    if args.streets_only:
        return
    image = render_background(read_shore(args.geo), SIZE * SUPERSAMPLING)
    draw_areas(image, (area for tile in tiles for area in tile["areas"]))
    draw_buildings(image, (building for tile in tile_payloads(args.buildings) for building in tile))
    draw_roads(image, roads)
    image = image.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    atlas_file = args.geo / "atlas.tmp"
    image.save(atlas_file, format="WEBP", quality=89, method=6)
    atlas_file.replace(args.geo / "atlas.webp")
    print(f"Rendered {SIZE} × {SIZE} atlas")


if __name__ == "__main__":
    main()
