# Ground surfaces

The ground grips differently on asphalt, stone, paving, gravel and grass. [surfaces.ts](../../src/game/surfaces.ts) holds one row for each and tells what lies under a point. It is part of the simulation: it runs on the 120 Hz drive tick, reads no clock and no `Math.random`, and does not import three.js.

A surface changes how the car drives and nothing else. Leaving the road never ends, scores or penalises the run.

| Surface | Grip | Rolling drag | Extra slip in a turn | Answer to the steering | Where it is |
| --- | --- | --- | --- | --- | --- |
| `asphalt` | 1 | 1 | 0° | 1 | The carriageways. |
| `stone` | 0.92 | 1 | 1° | 1 | The palace avenue, and the streets paved with blocks. |
| `paving` | 0.85 | 1 | 2° | 1 | The pavements and the crossings of the palace avenue. |
| `gravel` | 0.6 | 4 | 13° | 0.8 | The shoulders of the M-513. |
| `grass` | 0.5 | 7 | 9° | 0.5 | Verges, dry verges, planters and roundabout islands. |
| `none` | 1 | 1 | 0° | 1 | Everything outside the traced corridors, which has no data. |

On `asphalt` and `none` no number of the drive changes. A test compares both with a drive that has no surfaces at all.

## Finding the surface

`createTerrainMap` paints the polygons of the seven corridors once, when the map loads, into a raster with cells of 25 cm. The raster is split into chunks of 32 m, and only the 307 that a corridor touches exist. That takes 5 MB and about 0.1 s. A lookup reads one byte, whatever the size of the polygons.

The order is that of the picture. A later corridor covers an earlier one. Within a corridor islands lie over planters, paving, carriageways, shoulders and verges, as in `corridorSurfaceAt` of [corridor-surfaces.ts](../../src/editor/corridor-surfaces.ts). The dry verges of the Pozuelo road count as grass too, because the map draws them.

## What it does to the car

Each wheel stores the row of its surface, and [dynamics.ts](../../src/game/dynamics.ts) reads the four of them on the next tick.

- **Hold.** The push of a wheel, forwards or in braking, is limited to its share of the load times the grip of its surface.
- **Turns.** A hard turn asks for 22 m/s² on asphalt. The mean grip of the loaded wheels sets how much of that the car gets. The rest makes it run wide, with the nose turned further in than its path. A slow turn asks for little and stays the same.
- **Rolling.** The drag of the surface multiplies the rolling resistance of its wheel. Below 29 km/h that resistance grows as the car slows down, while the brake is free and the throttle is up or the gearbox is in neutral. At a standstill it adds 0.18 m/s² on asphalt.
- **Pull.** With two wheels on a softer surface the car drifts to that side. The drift grows with the push that those wheels lose under braking and power, and with their drag.
- **Give.** A wheel sinks up to 1.4 cm into gravel and 3.5 cm into grass, unevenly, so the suspension works all the time. The depth changes over half a metre of travel, without a step.

The tyres squeal and leave rubber only on firm ground.

## Kerbs

The kerbs of the map are 21 cm wide and rise 10.5 cm above the ground on both sides. Their 1,440 pieces go into a grid of 4 m cells of their own, next to the raster, because only the wheels feel them and a kerb is never a contact. The [map](../../src/editor/map.ts) hands over exactly the pieces that it draws. `liftAt` looks into the one cell that holds the wheel.

A tyre of 34 cm climbs the edge in a curve that starts 25 cm before it, and rolls down on the other side. A wheel that would pass a whole kerb within a tick is still lifted.

- The wheels climb and the body stays calm, because the racing line crosses kerbs. While a wheel is on a kerb, its damper works at no more than 0.8 m/s and the tyre swallows the rest. A kerb met square pitches the car by about 2° at 25 km/h, 1° at 50 km/h and half a degree at 100 km/h or more. The body rises by 3 to 5 cm and the car stays on the ground.
- 50% of the load that the full damper would give on a climbing wheel pushes back against the car. A kerb met square costs 3 to 4 km/h up to 100 km/h, and less above. The push stops a car that crawls, and never pushes the car on or back.
- That push acts at the wheel, so a kerb met at a shallow angle turns the car. The turn is 3.6 times what the lever gives, or the tyres would hide it, and the tyres lose up to half of their hold for a tenth of a second.

`kerbCount` and `kerbSpeed` on the drive tell the presentation when a wheel met a kerb and how fast. The [surface effects](../../src/game/surface-effects.ts) answer with a low, muffled tap of about 35 ms and tilt the picture by 0.2 to 0.4°, up on the side that climbs. The tilt lasts while a wheel is on the kerb and goes back to zero when the car comes off it. It gives way to the camera move of a crash. Both grow a little with speed. A kerb never shakes the camera and never sounds like a collision. A kerb leaves no damage and no mark.

## What is shown

[surface-effects.ts](../../src/game/surface-effects.ts) watches the wheels and never writes the drive. Asphalt and ground without data show nothing.

| Surface | Thrown | Kept | Heard | Camera |
| --- | --- | --- | --- | --- |
| `stone` | A faint dust. | Nothing. | A low rumble that grows with speed. | A fine, fast vibration of 1 cm. |
| `paving` | Pale dust. | Nothing. | The rumble of `stone`, at 60% of its level. | 45% of that. |
| `gravel` | Pale stones and plumes of dust behind each wheel, and chips in a slide. | Pale tracks. | A crunch. | 70%. |
| `grass` | Blades, soil and brown dust, and whole sods where the tyres dig in. | Brown ruts. | A dull swish. | 40%. |

The amounts grow with speed and more with the slip of each wheel. The dust keeps 30 to 70% of the speed of the car, so that it is in the picture before it passes the camera. The sods and chips come from the shared [debris pool](../../src/game/debris.ts), which keeps a third of its places free for crashes.

The tracks are two [ground ribbons](../../src/game/ground-ribbon.ts) that do not fade. Each holds 16,000 pieces of 35 cm, which is 1.4 km with all four wheels off the road. After that the oldest ones go. `reset()` clears them for the next drive.

Reduced motion turns the vibration off.

## Lab

The **Crashes** section of the [lab](engine-failures.md#failure-lab) has a button for each surface. It places the car on the road next to a stretch of it, or 20 m before it when the road itself is made of it. **Face a kerb** and **Kerb at 15°** place it 22 m before the nearest kerb with open asphalt before it. The readout names the surface under each wheel.
