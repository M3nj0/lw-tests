# Developing OpenStreetMap tiles

Follow the [repository development guide](../../DEVELOPMENT.md) for changes to this module.

## Regenerate the data

Run from the repository root with `curl` and `uv` installed. The generator declares its Python version and dependencies in its script metadata. The committed data was generated from replication sequence 1902, dated 2026-12-20 at 21:21:20 UTC.

```sh
curl --fail --location --retry 2 \
  https://download.geofabrik.de/europe/spain/madrid/madrid-261220.osm.pbf \
  --output /tmp/boadilla-madrid.osm.pbf
uv run --script scripts/osm/generate.py /tmp/boadilla-madrid.osm.pbf
```

To refresh the snapshot, download `madrid-latest.osm.pbf` from the same directory. To preview changes in a separate directory, pass `--output /path/to/geo` to the generator. It reports feature counts after replacing the tiles and index.

The generator resolves ways and relations with pyosmium, transforms locations to the game coordinate system, and clips them to the municipal relation and tile boundaries. Area exteriors are counterclockwise and their holes are clockwise. When a multipolygon's outer way repeats the relation's classification, keep the relation's geometry so its holes remain open. Roads use `width`, then `est_width`, then lane-based or class-based estimates. Crossing points exclude unmarked crossings. Rail geometry follows the surface tracks. Watercourse centerlines become polygons using mapped widths or estimates by type.

## Refresh the map and street search

After updating [the building data](../buildings/README.md) or OpenStreetMap tiles, run the atlas generator from the repository root with Node.js 24 and `uv` installed.

```sh
uv run --script scripts/osm/atlas.py
```

The atlas takes its shoreline from the same [island model](../../src/map.ts) as the game and renders it with the building and street geometry. It covers the full 11,200 m square at 4,096 × 4,096 pixels, with north at the top. The street index matches accents and capitalization, prefers through streets over service roads, and stores each destination at the midpoint of a road segment with a bearing clockwise from north. Pass `--streets-only` to refresh the destinations independently.

## Test

```sh
PYTHONDONTWRITEBYTECODE=1 uv run --python 3.13 \
  --with osmium==4.3.1 --with pyproj==3.8.0 --with shapely==2.2.0 \
  --with numpy==2.5.5 --with pillow==13.0.0 \
  python -m unittest discover -s scripts/osm -v
```

The tests run locally and check clipping at the town and tile boundaries, forest holes, pools, paths, tree placement, atlas orientation, and street destinations.
