# Keep search and loading feedback responsive

The [map shortcut](../../src/interface.ts) suppressed the key that opened the atlas so it left the query empty. The display also reacted to tile errors while the camera stood still. The [browser checks](../../tests/explore.e2e.mjs) exercised keyboard entry, simulated a delayed failure of the last local tile and verified automatic recovery.
