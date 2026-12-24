# Car damage

A [collision](collisions.md) marks the car where it was hit, and the car carries the damage for the rest of the run. [damage.ts](../../src/game/damage.ts) is the part that belongs to the simulation: `suffer` runs at the end of each 120 Hz tick, reads the new contacts and the falls on the road, and writes `harm` on the drive. It reads no clock and no `Math.random`, and it does not import three.js. [damage-effects.ts](../../src/game/damage-effects.ts) watches `harm` and shows it. It never writes the drive.

Crashes never set off, feed or reuse an [engine failure](engine-failures.md).

## How hard a blow is

`biteOf` turns a contact into the speed in km/h at which a blow against a solid wall would hurt as much. It is the closing speed times `heft` in the row of the kind: 1 for walls, trees and lamps, 0.8 for a bollard, 0.5 for a sign and 0.2 for a sign that lies on the road. A lamp or a tree that comes out of the ground takes 20% off. Damage uses the tiers of the crashes with this speed. A fall on bodywork counts as 8.6 km/h for each m/s.

| Tier | Speed | Bodywork |
| --- | --- | --- |
| `tap` | below 6 km/h | Nothing. |
| `scrape` | below 20 km/h | A [scratch](collisions.md#marks-on-the-car), no dent. |
| `hit` | below 60 km/h | A dent of 6 to 20 cm. |
| `crash` | below 120 km/h | 20 to 42 cm, and the end that was hit begins to fold. |
| `wreck` | from 120 km/h | Up to 46 cm, and the nose or the tail is up to 34 cm shorter. |

## Dents

A dent has a place, a direction into the car, a depth, a width and a height. A pole leaves an upright groove, and a flat wall shortens the whole end. `noseCrush` and `tailCrush` hold that, and `roofLeft` and `roofRight` say how much lower a car that came down on its roof is on each side, up to 13 cm.

[car-bodywork.ts](../../src/car-bodywork.ts) moves the vertices of the merged shell, the bonnet and the rear bumper. Every panel follows the same field, so layers that lie on each other stay together. Each vertex keeps its first place and the sum of its pushes, so repeated blows add up without drifting, and a cap keeps the car from turning inside out: 44 cm at the corners, 20 cm at the doors and 5 cm at the cabin. Folds run out from the middle and across a crushed end. Their metal is darker, on top of the paint, the scratches and the soot. Scratches look for a panel where it was before any dent.

This adds no draw call. The strip between the skirt and the belt line is cut a little finer than before, for about 1,900 more triangles. A blow costs one pass over the vertices, and a car that nothing hits costs nothing.

The box that the crash engine sweeps does not change shape.

## Lab

**Repair body** in the **Crashes** section of the [lab](collisions.md#crash-lab) gives the car its shape and its paint back. The readout counts the dents and says how much shorter each end is.
