# Map preparation

[Development](DEVELOPMENT.md) · [Output layers](../public/README.md)

These generators rebuild map assets outside the browser. The viewer already includes their output. Regenerate in this order when replacing the sources.

1. [OpenStreetMap](osm/README.md) exports the municipal boundary, roads, tracks, crossings and land cover.
2. [Building volumes](buildings/README.md) combine cadastral buildings, parcels and IGN heights.
3. [Terrain and canopy](terrain/README.md) use the boundary to select the land imagery. Export the canopy after the aerial tiles. Rebuild the [painted overview](terrain/paint.mjs) from the land index, roads, rails, land cover, building footprints and [palace garden plan](../src/gardens.ts).
4. [The atlas](osm/DEVELOPMENT.md#refresh-the-map-and-street-search) draws the final shoreline, roads and buildings and exports street search results.

Give a new layer its own folder, fixture test and source notes. Record where it fits in this order.
