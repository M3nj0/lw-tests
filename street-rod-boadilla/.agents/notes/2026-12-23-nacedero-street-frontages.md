# Rebuild the Nacedero roadway and frontages

The maintainer identified overlapping lanes, markings and street furniture in the previous corridor model. The correction covered the full saved section from the eastern merge on Avenida de España through the Mártires roundabout. Existing bridge geometry and deck elevation were retained.

The [traced polygons](../../public/map-details/corridors/nacedero-surfaces.json) aligned the pavement and paint with the 2023 PNOA imagery. The [surface layer](../../src/editor/corridor-surfaces.ts) applied the trace to the terrain and bridge and masked superseded markings. The [furniture correction](../../src/editor/corridor-furniture.ts) removed conflicting procedural props and modeled the central island from the [municipal photograph](https://ayuntamientoboadilladelmonte.org/sites/default/files/images/50172821282_68897a91e0_k.jpg).

The [frontage model](../../src/editor/corridor-frontage.ts) followed the existing building footprints, adapted thresholds and plinths to the local grade and used the available photographs for the library and shopfront. The [asset guide](../../public/README.md#nacedero-corridor) records source and accuracy limits.

`npm.cmd test` passed 26 tests and `npm.cmd run build` produced the production bundle. Desktop Chrome with SwiftShader rendered and captured 12 viewpoints across the corridor. A production preview loaded the traced surface asset and rendered the Mártires address without browser errors.
