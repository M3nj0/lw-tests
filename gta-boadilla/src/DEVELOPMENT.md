# Change the viewer

Start with the [project process](../DEVELOPMENT.md). Use Node.js 24. Run `npm run dev` for the live view and `npm run build` for the type check and production bundle.

- Use metres. In EPSG:25830, subtract 425000 from easting for X and subtract northing from 4473000 for Z. Y increases upwards. Use [the terrain sampler](map.ts) to place features on the same triangles as the ground.
- Add tile layers to [the stream](stream.ts) with an index, a cancellable download and an explicit lifetime. Release per-tile geometry, textures and instance buffers on eviction. Keep shared materials alive across tiles.
- Check the overview after jumping between distant locations. Keep the low-resolution surface visible until a replacement is ready.
- For camera and interface changes, test keyboard, touch and narrow screens, then update [the visitor controls](../docs/explore.md). Run [the test suites](../tests/DEVELOPMENT.md).
