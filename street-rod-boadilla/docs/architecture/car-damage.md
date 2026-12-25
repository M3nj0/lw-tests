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

## Outcomes

[damage-outcomes.ts](../../src/game/damage-outcomes.ts) is the catalogue of what else a blow can do. Each row says where on the car it can happen, at which heights and tiers, and how likely it is against the rest of its group. A blow draws from each group, and "nothing" is one of the options. Every draw is a hash of the seed of the contact, so the damage takes no number from the generator of the crashes and never changes what an obstacle does.

| Outcome | Where | Weight at scrape, hit, crash, wreck |
| --- | --- | --- |
| `lensCracked` | A lamp of the end or corner | 0.35, 2, 0.5, 0 |
| `lensBroken` | A lamp of the end or corner | 0, 1.6, 5, 5 |
| `lampHanging`, rare | A lamp of the end or corner | 0, 0.25, 1, 1 |
| `endCracked` | Windscreen or rear window | 0, 1.2, 4, 1.5 |
| `endBurst` | Windscreen or rear window | 0, 0, 1, 6 |
| `sideCracked` | The nearest window of the flank | 0, 1.6, 1, 0.3 |
| `sideBurst` | The windows of the flank | 0, 1, 6, 10 |
| `frontBumper`, `rearBumper` | Their end, and its corners most | 0, 2, 3, 3 |
| `bonnet`, `tailgate` | Their end and the roof | 0, 0.6, 2.5, 2.5 |
| `door` | The flank that was hit | 0, 1, 2.5, 3 |
| `mirror` | The flank that was hit | 0, 2, 2, 2 |
| `spoiler` | Rear and roof | 0, 0.6, 2, 2 |
| `grille` | Front | 0, 1.5, 2, 2 |
| `plate` | Rear | 0, 2, 2, 2 |
| `exhaust` | Rear and underside | 0, 1, 2, 2 |
| `wingJam` | A corner, or a flank | 0, 1, 2.2, 1.6 |
| `flatTyre` | A corner, a flank or the underside | 0, 0.5, 1.6, 1.6 |
| `bentWheel` | A corner, a flank or the underside | 0, 0.4, 1.8, 2 |
| `bentSteering` | The front and its corners | 0, 0.3, 1.4, 1.2 |
| `lostWheel`, rare | A corner, seldom a flank | 0, 0, 0, 1.6 |
| `radiator` | The front, seldom its corners | 0, 0, 2.6, 6 |

The zones scale the weights: a front corner counts 1.2 for the bumper and 0.7 for the bonnet, for example. A scrape cracks a lens at most, and a thing lower than 90 cm needs a crash to reach the glass.

## Lamps and glass

A broken lamp is dark, with a web of cracks and shards on the road. One that hangs is still lit and swings on its wire until the next blow takes it off. Cracks in a window start where the blow came from. The next one spreads them, and a window that is cracked all over bursts. A violent blow on a flank bursts the struck window at once, the other one of that flank within 0.12 s, and after a wreck often those of the other side. While the car rolls, each side that comes down can lose the window above it, 0.03 to 0.18 s later.

The shell is still one draw call. [car-parts.ts](../../src/car-parts.ts) gives every vertex the number of its piece. The vertex shader moves each piece with a matrix of its own, and the fragment shader draws the cracks, darkens the lamps and cuts a burst window down to its jagged rim. Behind each window lies a dark panel, so nothing shows through the car. The lumps of glass are one [instanced mesh](../../src/game/glass-pebbles.ts) of up to 420, one draw call in all. They bounce and stay on the road, and the newest replace the oldest.

## Parts that come off

A part is fixed, loose or gone, and each outcome takes it one step further. A hit takes it straight off one time in ten, a crash 35 times in a hundred and a wreck 65. A loose one lets go after 6 to 25 s at 50 km/h, sooner at speed and never while the car stands. A door takes its mirror and its window along, and the tailgate the spoiler and the rear window.

[loose-parts.ts](../../src/game/loose-parts.ts) shows them. A loose bumper or exhaust drags on the road with sparks and a rasp, the bonnet and the tailgate flap in the wind, a door swings out in corners, and the rest dangle and rattle. Each part has a row with its hinge, its springs and how it leaves. A part that goes tumbles over the road, comes back from a wall, and lies there for the rest of the run.

`carve` in [car-parts.ts](../../src/car-parts.ts) cuts the doors out of the flanks of the merged shell along straight lines, so the car looks the same until one opens. What lies behind a door, a bumper, the grille and the plate is dark. The matrix of a piece that has gone shrinks it to nothing, and a copy of its triangles, dents and scratches included, flies away as a mesh of its own. So a loose part costs no draw call, and each one on the road costs one, twelve at most, besides lost wheels. The bonnet, the rear bumper and the exhaust were meshes of their own already. While an [engine failure](engine-failures.md) runs, it moves those three, and one that a blow has taken off is not there for it.

The cuts and the dark insides cost about 2,800 triangles. The driven car has 59,000 in all.

## Wheels and steering

From a hit on, a blow can also change how the car drives. After a hit at a front corner that happens one time in seven, and after most crashes. `limbs` holds what is wrong with each wheel, and the [ground model](../../src/game/dynamics.ts) takes four numbers from it: the grip of the wheel, a drag, the share of the pull of the engine that still arrives, and how far the corner sinks. The drag doubles at 90 km/h. It pulls the car to its side, and the driver can always hold it with the steering.

| Trouble | Grip | Drag | Pull | Sinks | What else |
| --- | --- | --- | --- | --- | --- |
| Wing on the tyre | 95% | 1.8 m/s² | 85% | | Smoke and a howl for 4 to 9 s on the move. Then the tyre is free, or in 4 cases of 10 it is cut. |
| Flat tyre | 55% | 1 m/s² | 80% | 7 cm | Goes to pieces after 120 to 300 m. |
| Bare rim | 30% | 1.4 m/s² | 60% | 12.5 cm | Sparks. |
| Bent wheel | 80% | 0.5 m/s² | 95% | | Leans 14 to 21° and wobbles. The car goes 2.6° askew, and a front one also steers 5% of the lock. |
| Bent steering | | | | | Off by 8 to 16% of the lock, 20% at most. |
| Lost wheel | 12% | 2.2 m/s² | 40% | 27 cm | The corner drags on its brake disc in a fan of sparks, and ploughs a pale scar into the road that stays for the rest of the run. |

Two seconds of coasting from 100 km/h take the car 6 m to the side with a jammed wing, 4 m with a flat and 6 m without a front wheel. On three wheels it still reaches some 70 km/h.

A whole wheel has a grip of 1 and zeros for the rest, so an undamaged car, or one with only marks, drives exactly as before. After a hero landing the wheels are always whole, because the point of it is to drive on. [limping-wheels.ts](../../src/game/limping-wheels.ts) shows the smoke, the sparks, the bits of tyre and the wheel that rolls away.

## Radiator

A hard blow at the front can burst the radiator, a third of the crashes and two thirds of the wrecks. A jet of steam comes out of the grille, the engine coughs, and after 3 to 6 s it stops for the rest of the run. In gear it then holds the car back with 1.2 m/s², so the car coasts to a stop, and it stays there until the player leaves with Escape.

`harm.dead` says so, and `engineFailed` and the failure catalogue know nothing of it. So no outcome, combo or extra of an [engine failure](engine-failures.md) ever follows from a crash, and the HUD shows no failure. [radiator-steam.ts](../../src/game/radiator-steam.ts) has the steam and the hiss, which die away within some 35 s.

## Adding an outcome

Add a row to the catalogue with the next index, and a deed for its id in `damage.ts`. Every obstacle draws from the same rows. The kind only decides how hard the blow is and how high it reaches, so a new kind of obstacle needs nothing here. `inflict` does any mask of outcomes to the car at a given place, `drawHarm` picks the mask, and `harm.plan` forces it for the next blow.

## Lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a button for every outcome. Each does its damage at the place chosen under **Damage at the**, without a crash. **Repair body** gives the car its shape, its parts, its wheels and its engine back. The readout counts the dents, says how much shorter each end is and lists everything that is broken.
