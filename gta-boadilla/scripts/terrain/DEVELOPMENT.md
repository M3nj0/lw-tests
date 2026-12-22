# Regenerate terrain and canopy

Follow the [project development guide](../../DEVELOPMENT.md). Run these commands from the repository root with Node.js 24, `uv`, Python 3.13 or later and `curl` available. Prepare the [OSM](../osm/README.md) and [building](../buildings/README.md) layers first.

```sh
uv run --project scripts/terrain --locked python -m unittest discover -s scripts/terrain
uv run --project scripts/terrain --locked python scripts/terrain/generate.py --cache .cache/terrain
uv run --project scripts/terrain --locked python scripts/terrain/generate_trees.py --cache .cache/terrain
```

Keep the cache to reuse IGN responses when changing the generator or recovering an interrupted download. The terrain generator uses one WMS overview request, one WMS detail request per block containing land and one WCS terrain request for an empty cache. It limits work to two concurrent detail requests. The canopy generator uses one WCS request and clips candidates to the municipal outline before applying the road, rail and building masks. Use a fresh cache when updating the source data and check the attribution and capture dates in the [README](README.md).

Use `--output` with either generator to inspect a separate regeneration. When changing tile coverage, check the regenerated index and remove any obsolete tiles before committing the assets. The asset formats and coordinate conventions are in the [README](README.md).
