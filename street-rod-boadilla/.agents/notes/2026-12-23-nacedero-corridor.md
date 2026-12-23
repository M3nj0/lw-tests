# Correct the Nacedero corridor

The maintainer requested a local map correction along a saved street selection. The only saved selection containing the reported bridge was Easy Track 1 First part. The [corridor asset](../../public/map-details/corridors/nacedero.json) followed its streets using OpenStreetMap geometry, PNOA orthophotos and [ground-level reference photographs](../../public/README.md#nacedero-corridor).

The [roadway layer](../../src/editor/corridor-mesh.ts) raised the bridge deck over the stream and refined curbs, markings, the roundabout, the pedestrian bridge and retaining walls. The [frontage model](../../src/editor/corridor-frontage.ts) added detail to nearby houses. The asphalt used [world-coordinate grain](../../src/editor/pavement.ts) to remove tiled cracks. Deck heights and building finishes were modeled from the available references.

`npm.cmd test` passed 23 tests and `npm.cmd run build` produced the production bundle.
