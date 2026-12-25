# Crash finales

Most crashes only cost speed and bodywork. A few end the race of this car, and those are played like a stunt in a film. [wreck.ts](../../src/game/wreck.ts) decides which ones, inside the simulation. The [director](../../src/game/crash-director.ts) shows them, and it never writes to the drive. What happens to the wreck then is its [ending](#endings). The [vision](../vision.md) says why crashes get all this attention.

## Which crashes count

`stepWreck` runs on every tick after the [damage](car-damage.md). It judges a crash on the tick of the blow and keeps the answer in `drive.wreck`.

| Cause | When |
| --- | --- |
| `square` | Into a wall, a grown tree, a lamp or a mast with 120 km/h or more against it, straight on. A post has to stand within 62 cm of the middle of the car. A lamp that comes out counts as well. |
| `embed` | The car stays stuck in the wall. |
| `stunt` | A [stunt](collisions.md#rolling-over) that ends on a side or the roof or goes over the roof end over end, and a roll that is planned with half a turn or a quarter too many. |
| `rolled` | The car comes down on its roof or its side in any other way. |
| `lostWheel` | A wheel comes off above 54 km/h. |
| `radiator` | A blow of 120 km/h or more bursts the radiator. |

Taps, scrapes, hits, kerbs, bollards that fly while the car drives on and a hero landing never count. One crash is one event, however often the car touches something on its way. A car that turns out to drive after all just drives on, and its next crash is judged again.

`rest` says how the wreck lies in the end: on its `roof`, on its `side`, on its `wheels` with a dead engine, or `embedded`. The seed in `drive.wreck` is a hash of the state of the crash generator. It takes no number from it, so the finale of a crash never changes what an obstacle does later.

## Slow motion

On the blow the game drops to a fifth of its speed within four frames, holds that for 0.5 s after a crash at 120 km/h and up to 1.2 s after one at 200 km/h, and takes 0.4 s to come back. These are real seconds. At the top of a tumble it slows to a third for another 0.35 s.

The simulation takes the same ticks of 1/120 s. The [clock](../../src/game/clock.ts) only lets more real time pass between them: `setRate` stretches the tick on the wall clock and keeps the part of a tick that has already begun. So a recorded drive replays exactly with the director and without it, and the run timer reads the same after the same ticks. The controls keep working. Particles, debris and everything else on the road follow the time of the game, and the shake of the camera slows down less.

The sound follows. Every voice sinks by an octave and a low-pass filter closes over the mix, and both snap back at full speed. With reduced motion none of this happens.

## Angles

At the blow the camera leaves the chase and cuts to an angle that fits the cause. [crash-shots.ts](../../src/game/crash-shots.ts) has one row for each.

| Angle | Where | Opens |
| --- | --- | --- |
| `tracking` | Beside the car at 6.6 m, on rails along its way. | Any crash |
| `ahead` | Low, 5 to 13 m in front and to one side, looking back as the car comes. It stays where it is. | All but `embed` |
| `object` | From what the car hits: along the face of the wall, or past the post into the windscreen. | `square`, `embed` |
| `overhead` | 10.5 m up, a little behind. | Any crash |
| `wheel` | A few centimetres over the road beside the front wheel. | `stunt`, `rolled`, `lostWheel`, `radiator` |
| `orbit` | Slowly round the car at 6.3 m. | Never. It shows a long tumble and the wreck at rest. |

The seed of the crash draws among them by weight. Each is tried on both sides and at three distances, and the first place with a clear view is taken. When none has one, the next angle is drawn, and without any the chase camera keeps the picture.

`clearView` answers whether one sees a point from another. It tests lines to the middle and both ends of the car against the obstacle grid: walls and hedges by their height, trunks and poles by how much of the picture they would fill, the leaves of trees as cylinders, and five samples of the ground. The eye itself has to stand 45 cm from any wall, outside every tree and above the ground. What the car struck may stand in the picture. The test runs on every frame of a shot, and a car that is hidden for more than 0.12 s, or that comes closer than 2.5 m, brings a cut.

A long crash gets up to three shots. The cuts fall on the beats: the top of the flight or of a rising tail, the landing, and the moment the car lies still. A shot lasts at least 0.95 s, and a camera that stays behind gives way once the car is 15.5 m off. The lens widens up to 74 degrees to hold the whole car and, on the first shot, what it hits. The shake of the chase camera reaches every angle at about half its size.

3 s after the car lies still, or 0.35 s after it drives on, the camera travels back in 1.15 s. It goes round the car on the side that is open, or over it, and ends exactly in the pose of the chase camera, which has followed all along. Reduced motion keeps the chase camera throughout.

## Endings

A wreck that lies still draws an ending. A car that drives on has none. [endings.ts](../../src/game/endings.ts) is the catalogue, and `stepWreck` runs what it draws. Each row has a fixed bit, the ways the wreck has to lie, the causes that allow it, a weight, how long it waits, what it may follow and the chance that another follows it. A wreck has three quiet endings at most, and what burns goes on until it is burnt out.

| Bit | Ending | Rests on | Weight | What happens |
| --- | --- | --- | --- | --- |
| 0 | `wheelSpin` | roof, side | 6 | The highest wheel turns on for some 6 s and slows to a stop. The others stop sooner. |
| 1 | `hubcap` | all but embedded | 4 | A hubcap rolls away from the wheel nearest to the camera, circles and rings flat like a coin. |
| 2 | `ticking` | any | 4 | Hot metal ticks, slower and slower, and a little steam rises. 16 s. |
| 3 | `horn` | any | 3 | The horn sticks for 3 to 6 s. Then its note sags and dies. |
| 4 | `flicker` | any, with a lamp that works | 3 | The lamps flicker for 2 to 4 s and go out. |
| 5 | `dropOpen` | all but embedded | 3 | A door or the tailgate drops open. On its roof only a door can, on its side only the tailgate. |
| 6 | `lastPart` | any | 4 | After 1.4 to 3 s one more part falls off and lies beside the car. |
| 7 | `puddle` | any | 3 | A dark film spreads under the car and stays. |
| 8 | `bonnetFire` | any | 2.4 | A small fire under the bonnet grows for 7 s and dies down. |
| 9 | `fuelFire` | any | 1.6 | Fuel drips and runs out in a trail 4.6 m long. After 2.7 s a spark lights its far end, the flames run back to the car, and the tank explodes after 4.6 to 5.6 s. |
| 10 | `blowUp` | any | 7 % of the `square` and `embed` crashes | Rare. The crash sets the tank off 0.1 to 0.2 s after the blow, while the slow motion lasts. Never while a piece of the wall is on its way down. |
| 11 | `lateBlast` | any, after a fire or an explosion | 1 | Rare. 12.5 to 16 s after the fire began, when it seems to be over, the car explodes again. |
| 12 | `rollingFire` | none | 35 % of the cars that roll out of a crash with a dead engine | The car burns while it rolls to a stop. |
| 13 | `burntShell` | any, after a fire or an explosion | 3 | The whole car burns out, pipes and wheels included, and it smokes for the rest of the run. |
| 14 | `wrapAround` | embedded | 12 % of the `square` crashes into a tree or a pole that stays up | Rare. The car stays wrapped round the trunk, which snaps 1.3 s later and comes down across it. |
| 15 | `buried` | embedded | 35 % of the `embed` crashes | Rare. The masonry over the hole comes down on the nose in two lots. |
| 16 | `roofSpin` | roof | 16 % of the cars that slide on their roof at 27 to 47 km/h | Rare. The slide turns into a spin that takes 4.6 s to die. |
| 17 | `teeterOver` | side | 6 % of the `square` crashes with the nose | Rare. The car stands up on its nose, rocks there for 1.9 s and falls on its side. |
| 18 | `splay` | wheels | 1.4 | Rare. The car sits there. Then its wheels fold out one after another, and both bumpers fall off. |

`blowUp`, `wrapAround`, `buried` and `teeterOver` come with the blow, and `rollingFire` and `roofSpin` while the car moves, so they have a chance of their own instead of a weight. At most one of them comes with a blow. A fire or an explosion is always followed by `lateBlast` or `burntShell`, and `lateBlast` by `burntShell`. One that comes on the way, before it is clear how the car lies, stays in `owes` until the wreck lies still, and what follows it is drawn then.

The seed of the crash decides all of it as hashes, so a recorded drive ends the same way every time and no draw of an obstacle moves. `endings` holds the bits that have begun, `coming` those on their way, and `ages` the seconds since each began, so another feature can count and combine them. `wreck.plan` forces them. The engine of a wreck still answers the throttle, as long as the radiator holds.

[wreck-effects.ts](../../src/game/wreck-effects.ts) shows the endings and [hubcap.ts](../../src/game/hubcap.ts) moves the hubcap. To add one, append a row, give it a deed in [wreck.ts](../../src/game/wreck.ts) if it changes the car, and a show. Nothing here reads or draws from the catalogue of the [engine failures](engine-failures.md).

What the driver does then is in a [catalogue of its own](driver-events.md).

## Fire and explosions

A burning car never drives again, because every fire stops its engine for good. `explode` throws the car up with 4.7 to 5.8 m/s and away from what it struck, off its roof as well, and a car that is stuck in a wall jumps where it is. The bonnet, the doors, the tailgate and the exhaust always leave, the smaller parts in three of five cases, and one or two wheels go with them. Every window and lamp bursts, and the tyres that are left burn off their rims. The wreck then comes to rest a second time.

[wreck-fire.ts](../../src/game/wreck-fire.ts) shows it: three fireballs, a flash, a shock ring, burning fuel in high arcs, torn sheet metal, both seats and the steering wheel, the loudest boom that the game has and a shake of about 70 cm. Flames then stand in the engine bay, the cabin and the tail, each with its own strength, and a column of smoke rises from the hottest. The paint burns off in patches down to grey ash and rust. The scorch on the ground stays, and [soot-marks.ts](../../src/game/soot-marks.ts) blackens the nearest wall, trunk or pole within 5 m.

`fuse` counts the seconds until the next explosion, so the director stays with a car that is about to go. If the camera is already home, it sets up a shot 0.7 s before. These shots stand up to 60 % further back, the game slows to 0.3 for 0.6 s, the shake reaches the shot in full, and the camera watches the wreck burn for 4.6 s.

## Set pieces

The entries in `courses` of [wreck.ts](../../src/game/wreck.ts) move the car on every tick of a set piece, and the wreck draws its last word when that is over. `wrapAround` takes the rebound away and holds the car with `pinned`. The trunk falls 50 to 57 degrees off the line to the car, so its crown lies beside the car and leaves it in sight. `felled` and `fellWay` say how far it is down and which way, its collider leaves the map, and the director counts the crown where it will lie from the crack on, for its shots and for the way back to the chase. When every way back leads through the leaves, it cuts. A slide pays for `roofSpin` with its speed, so the car gains no energy. `teeterOver` guides the attitude of the car until it has fallen. A wheel that folds out counts as bent by more than half of 1.12 radians, and the car lies on its belly.

[set-pieces.ts](../../src/game/set-pieces.ts) turns the trunk about the place where it broke, 98 cm over the road, leaves a stump, and lets the masonry fall and pile up.

## Lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a switch for the director and a slider for the speed at the impact. **Last crash** with the name of an angle plays the last crash again, from the same spot and with the same numbers, and opens with that angle. **Wreck the car here** lays the car down on its roof, its side, its wheels or in a wall, and **Draw an ending** and a button for each ending show what follows. With **at the next crash** the ending waits for a real one instead, which is how to see `blowUp` against a wall, and stays set until **Draw an ending** is pressed. The buttons of `wrapAround`, `buried` and `teeterOver` set up the crash that they need. The readout names the cause of the last destructive crash how the wreck rests and its endings.
