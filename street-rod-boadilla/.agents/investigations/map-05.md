# MAP-05 — Track 2 route and return

Confirmed · Road coverage and timing · Track 2 · 2026-12-26

## Reason

The maintainer recorded a [second course](../../editor/selections/street-track-2.json) and requested the same automatic parking sequence as [Track 1](map-04.md).

## Explanation

Follow the 112 street sections in order. Connect the missing driveable surfaces on San Sebastián and check that the return from the Mártires crossing can enter the west side of the Palace roundabout and rejoin the start road.

## Evidence

The [route tests](../../tests/game-track-2.test.mjs) trace the 1,483 m course and check road clearance, tyre lifts, bridge passage and final bay alignment. The [catalogue tests](../../tests/game-catalogue.test.mjs) check both tyre paths on the new road. Moving gate three from 875 to 865 m keeps the illuminated line inside the kerbs.

The manual lap crossed the gates at 17.293, 33.010, 40.782 and 52.533 seconds and finished in 65.620 seconds. Rounding each sector up gives 18, 16, 8, 12 and 14 seconds.

## History

2026-12-26 — Checked the new surfaces, captured a full lap and validated the three parking bays.

## Next step

Recheck the sampled route and return if the crossing, garage or roundabout changes.
