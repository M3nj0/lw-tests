# Collisions

The car collides with the obstacles that the map declares. [collision.ts](../../src/game/collision.ts) finds the contact, names it, draws what the obstacle does and pushes the car. It is part of the simulation: it runs on the 120 Hz drive tick, reads no clock and no `Math.random`, and does not import three.js. No physics library is involved.

The granite bollards are the first kind of obstacle. The map has 23 of them on the palace approach and 13 on San Babilés, away from the track. They stop the car at any speed.

A crash never ends, scores or penalises the run. Crashes and [engine failures](engine-failures.md) are separate systems. Neither sets off, feeds or changes the other.

## Obstacles

`createObstacles()` returns a uniform grid with cells of 4 m. The collider of an obstacle is a segment with a radius, and a circle is a segment of no length. Posts and trunks are circles. Walls and hedges are segments with half their thickness as the radius. Each one also has the height of the ground at its foot and a band `[bottom, top]` in metres above it.

The tick asks the grid for the cells around the car and looks at nothing else. The [map](../../src/editor/map.ts) returns `bollards`, each with its corridor, its point and the group that holds its meshes. The [client](../../src/game/client.ts) adds one obstacle for each and keeps the model under the obstacle's id. The editor draws the same meshes in the same places as before.

## Finding the contact

The car is an oriented rectangle of 4.10 by 1.82 m, the outline of the bumpers and the wheel arches. Its lowest and highest points are 0.18 and 1.5 m above the wheels. An obstacle outside that band does not touch it, so a car in the air can pass over a bollard.

At 220 km/h the car covers 0.51 m in a tick, more than the width of a bollard. `sweep` therefore follows the motion of the tick. From the gap between both shapes and the highest speed of any point of the car, it computes how far it can advance without a collision, and repeats until they touch or the tick ends. Up to four contacts are resolved in one tick, and the car then covers the rest of its motion.

## The contact record

Every touch adds a `Contact` to `contacts` on the drive, up to the last 200. Contacts with the same obstacle within 0.3 s extend the same record, unless they hit at 20 km/h or more.

| Field | Meaning |
| --- | --- |
| `serial`, `obstacle`, `kind` | Number of the contact in the drive, id and kind of what was hit. |
| `ahead`, `right` | Where it began, in metres from the centre of the car. |
| `toAhead`, `toRight` | Where the obstacle last touched the car, after sliding along it. |
| `zone` | `front`, `front-left`, `front-right`, `left`, `right`, `rear-left`, `rear-right` or `rear`. |
| `bottom`, `top`, `band` | The heights that the obstacle reaches on the car, and the part it touches first: `under` up to 0.25 m, `bumper` from below 0.75 m, `body` from below 1.3 m, `above` beyond. |
| `closing`, `sliding`, `incidence` | Speeds along the contact normal and along the surface in m/s, and their angle from 0, head-on, to 1, glancing. |
| `slideAhead`, `slideRight` | The direction in which the obstacle moves past the car. |
| `normalAhead`, `normalRight` | The direction out of the car, towards the obstacle. |
| `tier` | How hard it was, below. |
| `outcome`, `seed` | What the obstacle did, and the number behind every fixed detail of the contact. |

| Tier | Closing speed |
| --- | --- |
| `scrape` | below 20 km/h |
| `hit` | 20 to 60 km/h |
| `crash` | 60 to 120 km/h |
| `wreck` | from 120 km/h |

The closing speed is the speed along the contact normal, including the turn of the car. A car that brushes a stone at 200 km/h can close at 5 km/h, and that is a scrape.

## Kinds and outcomes

`kinds` holds one row for each kind of obstacle: its mass, its restitution and its outcomes, each with a fixed bit, a range of closing speeds and a weight. Adding a kind means adding a row and its shows.

The outcome comes from generator `srb-crash-1`. Its state is `crashRng` on the drive, apart from the `rng` of the engine failures, so neither changes the numbers of the other. `crashPlan` forces an outcome once, for the lab and the tests.

## What it does to the car

The driving model keeps a speed, a heading, a turn rate and an angle of slip. The contact turns them into a velocity, applies an impulse at the contact point and turns them back.

- The car counts as 1,000 kg. An obstacle that holds gives back 20% of the closing speed. Below 2 km/h it gives back nothing, so a car that leans on a stone lies still.
- The lever of the contact point turns the car, up to 6 rad/s. Rubbing along the obstacle takes up to 18% of the impulse.
- The body nods towards the blow, and the tyres lose part of their hold for a tenth of a second. The driving model then gathers the car.
- The speed after a contact is never above the speed before it.

## Crash lab

The **Crashes** section of the [lab](engine-failures.md#failure-lab) places the car about 60 m before the first bollard, and has one button for each zone and tier. A button plants a real bollard next to the car and sets the car in motion towards it, so the hit goes through the same code as any other. A checkbox draws the colliders and the last contact, and the readout describes that contact. The lab exists only in the development server.
