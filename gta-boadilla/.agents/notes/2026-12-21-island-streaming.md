# Stream the island around the camera

The [island model](../../src/map.ts) turned the municipal outline into a continuous band of sand and slopes. The [terrain renderer](../../src/terrain.ts) kept a regional overview in memory and matched the height samples at tile boundaries. The [stream](../../src/stream.ts) prioritised nearby squares, cancelled obsolete requests and disposed of detailed resources when the camera left. The [export filter](../../scripts/terrain/land.mjs) skipped tiles entirely below sea level.
