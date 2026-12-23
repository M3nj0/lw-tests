# Restore the source map's visual detail

The maintainer reported that the creation viewport was missing detail from `gta-boadilla`. The [map asset export](../../public/README.md) supplied the painted terrain, shaped relief, detailed buildings, garden geometry, street furniture, road markings and coastal objects. It also supplied the sky, water, canopy and lighting assets. The [editor map loader](../../src/editor/map.ts) streamed the exports around the creation camera.

All eight tests and the production build passed. Chrome rendered the opening palace view and loaded the southern beach after moving across the map. The production preview loaded the palace terrain and glTF on a subdirectory URL. Façade finishes use repeating textures, and the water uses a static bake.
