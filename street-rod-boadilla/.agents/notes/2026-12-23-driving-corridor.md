# Polish the first driving corridor

ASTRA designed and implemented the art pass for the existing route. The [block replacements](../../src/editor/corridor-frontage.ts) removed the selected buildings by original finish batch and rebuilt their consolidated footprints. The start block received a terracotta hip roof, green shutters, balconies, planting and a gate aligned with the parking area.

The [road mesh](../../src/editor/corridor-mesh.ts) added kerbs and terrain-aligned paint. The [surface data](../../public/map-details/corridors/nacedero-surfaces.json) widened the approach at Adolfo Suárez and joined both visible exits. The [trees](../../src/editor/features.ts) gained forked trunks, asymmetric deciduous crowns and tapered evergreens in the corridor. The saved alignment, bridge, island and editor controls stayed in place. The [asset guide](../../public/README.md#nacedero-corridor) recorded the artistic scope and regeneration procedure.

The [focused tests](../../tests/editor-corridor.test.mjs) reproduced the narrow approach before the change and passed after it. Desktop Chrome 159 with SwiftShader rendered the route, parking and junction views. Hardware frame rates remained unmeasured.
All 29 tests passed with `npm.cmd test`. The `npm.cmd run build` production bundle rendered the Mártires address without browser errors in the local preview. The review covered 20 camera positions and caught a duplicate centre line near the bend, which was removed and checked again.
