# MAP-01 · Locate the Nacedero road bridge

**Status.** Confirmed · **Stage.** Complete · **Scope.** Easy Track 1 First part · **Opened.** 2026-12-23

## Reason

The maintainer observed a dip in the marked road where a bridge carries Avenida de España over the stream in Boadilla del Monte.

## Explanation

The imported road geometry followed a municipal ground elevation grid. OpenStreetMap identifies the crossing as a bridge on layer 1. Its endpoints agree with the saved road section after projecting the coordinates to the map grid. The road surface therefore needed a raised deck separate from the stream terrain.

## Evidence

[OpenStreetMap bridge way](https://www.openstreetmap.org/way/259997602), [municipal monument record](https://www.visitaboadilla.com/en/monumentos/bridge-over-nacedero-stream-madrid-boadilla-highway), PNOA orthophotos and the [modeled corridor](../../public/map-details/corridors/nacedero.json). The deck fit was estimated from the approach elevations. The [corridor tests](../../tests/editor-corridor.test.mjs) checked the raised surface and the connection between the marked streets.

## History

- 2026-12-23. Matched the saved selection to the mapped bridge and verified that the original ground grid lowered the roadway at the crossing.
- 2026-12-23. Traced the full corridor from the PNOA orthophotos. The [municipal photograph](https://ayuntamientoboadilladelmonte.org/sites/default/files/images/50172821282_68897a91e0_k.jpg) confirmed the three lights inside the Mártires island and its stone apron, striped curb and conifers. Road markings, street furniture and façades without recent photographs remain estimates.

- 2026-12-23. The [driving pass](../notes/2026-12-23-driving-corridor.md) retained the deck and route. The revised widths and building silhouettes were chosen for driving visibility without a new survey.

## Next step

Reopen if surveyed deck heights or new close-range imagery become available.
