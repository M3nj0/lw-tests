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
- **Pull.** With two wheels on a softer surface the car drifts to that side. The drift grows with the push that those wheels lose under braking and power, and with their drag.
- **Give.** A wheel sinks up to 1.4 cm into gravel and 3.5 cm into grass, unevenly, so the suspension works all the time. The depth changes over half a metre of travel, without a step.

The tyres squeal and leave rubber only on firm ground.

## Lab

The **Crashes** section of the [lab](engine-failures.md#failure-lab) has a button for each surface. It places the car on the road next to a stretch of it, or 20 m before it when the road itself is made of it. The readout names the surface under each wheel.
