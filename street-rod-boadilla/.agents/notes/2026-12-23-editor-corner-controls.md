# Move editor controls into the corner and show location

The maintainer requested a small speed control in the upper-left corner and location context on Escape. The [editor controls](../../src/editor/menu.ts) replaced the centered dialog with a slider and readout. The [location lookup](../../src/editor/location.ts) showed the current chunk and heading and resolved nearby street and area names from the [map data](../../public/README.md). Clicking the viewport hid the controls and restored pointer capture.

All 13 tests and the build passed. Chrome verified the corner layout, Escape, the slider and the location readout near the palace and Avenida de Adolfo Suárez.
