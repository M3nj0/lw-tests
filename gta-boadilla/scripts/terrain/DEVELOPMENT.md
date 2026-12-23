# Regenerate terrain and canopy

Follow the [project development guide](../../DEVELOPMENT.md). Run these commands from the repository root with Node.js 24, the locked npm dependencies, `uv`, Python 3.13 or later and `curl` available. Prepare the [OSM](../osm/README.md) and [building](../buildings/README.md) layers first.

```sh
uv run --project scripts/terrain --locked python -m unittest discover -s scripts/terrain
uv run --project scripts/terrain --locked python scripts/terrain/generate.py --cache .cache/terrain
uv run --project scripts/terrain --locked python scripts/terrain/generate_trees.py --cache .cache/terrain
```

Keep the cache to reuse IGN responses when changing the generator or recovering an interrupted download. The terrain generator uses one WMS overview request, one WMS detail request per block containing land and one WCS terrain request for an empty cache. It limits work to two concurrent detail requests.

The canopy generator uses one WCS request and reads the local aerial tiles, elevations, mapped obstacles and [planting layout](planting.mjs). Rerun the last command after changing the [garden plots](../../src/gardens.ts), coastal planting or any of those layers. Use a fresh cache when updating source data and check the attribution and capture dates in the [README](README.md).

Use `--output` with either Python generator to inspect a separate regeneration. When changing tile coverage, check the regenerated index and remove any obsolete tiles before committing the assets. The asset formats and coordinate conventions are in the [README](README.md).

## Paint the island overview

After updating the land index, geography, building footprints, palace grounds or ground palette, run the [overview painter](paint.mjs). It uses the project dependencies and installed Google Chrome. The [browser checks](../../tests/DEVELOPMENT.md) describe the alternative Chromium setup.

```sh
node scripts/terrain/paint.mjs
uv run --project scripts/terrain --locked python -m unittest discover -s scripts/terrain
```

Pass a file path as the first argument to preview the image separately. Check the transition from the island view to the roads at street level.
