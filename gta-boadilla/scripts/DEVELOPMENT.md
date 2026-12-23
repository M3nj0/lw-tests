# Refresh map layers

Follow the [project process](../DEVELOPMENT.md) and run commands from the root with Node.js 24 and `uv`. Start with local fixture tests in each module.

- [OSM commands](osm/DEVELOPMENT.md) cover both the initial geometry export and the final atlas.
- [Building commands](buildings/DEVELOPMENT.md) cover the cadastral archives, LiDAR heights and building mesh tests.
- [Terrain commands](terrain/DEVELOPMENT.md) cover imagery, elevation, canopy data and the painted overview.

Keep raw archives and service caches outside the distributed assets. Compare the new tile indices, geometry counts and landmark positions with the previous export. Check the [asset register](../public/README.md), [accuracy notes](../docs/accuracy.md) and [in-app credits](../index.html) for dates and counts. Run the [viewer checks](../tests/DEVELOPMENT.md) against the new output.
