# Add the square creation minimap

The maintainer requested a square minimap at 5× zoom. The [minimap](../../src/editor/minimap.ts) opened with the editor controls in the lower-left corner. It centered the [source atlas](../../public/geo/atlas.webp) on the camera and pointed the marker along the camera heading.

All 15 tests and the build passed. Chrome verified the square layout, atlas scale, marker position and Escape visibility on the production preview.
