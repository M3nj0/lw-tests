# Engine failures

When engine `damage` reaches 1, the simulation measures how violent the cause was and draws one or more outcomes from a seeded catalogue. [failure.ts](../../src/game/failure.ts) holds the catalogue, the severity and the draw. [dynamics.ts](../../src/game/dynamics.ts) applies them on the 120 Hz tick. [failure-effects.ts](../../src/game/failure-effects.ts) plays one show per outcome.

All 16 outcomes are implemented, with 11 [combos](#combos) and 6 [small touches](#small-touches). The [effects playbook](../effects-playbook.md) records how they were developed and what a crash effect can reuse.

## Simulation and presentation

The choice of outcomes and every effect that changes where the car goes belong to the simulation. Its random numbers come only from generator `srb-failure-1`. Changing the generator, a weight, an exclusion or the draw order changes what a recorded drive does and needs a new generator ID.

Particles, sound and car parts read the drive and never write to it. They use `Math.random`, so they may differ between two replays of the same drive.

## State

All new state is flat numbers on `Motion`, so the existing shallow copies in tests keep working and a future recording can digest it field by field.

| Field | Meaning |
| --- | --- |
| `seed` | Unsigned 32-bit seed given at `createDrive`. The client draws it from `crypto.getRandomValues`. The default is 1. |
| `rng` | State of generator `srb-failure-1` (mulberry32). It advances only when an outcome is drawn. |
| `failures` | Bit mask of the outcomes that have happened in this drive. Bit `i` is catalogue index `i`. |
| `failureSeverity` | Severity of the last failure event, 0 to 1. |
| `failureSeed` | Generator output captured at the last event. Every continuous parameter of an outcome is a pure hash of it. |
| `failureAge` | Seconds since the last event. Timed physical effects are pure functions of the mask, the seed and this age. |
| `failurePlan` | Mask to use for the next failure instead of drawing. 0 means draw. Only tests and the development panel write it. |
| `cylinders` | 4, 3 or 2. |
| `missPhase` | Phase of the missing beat of a limping engine, 0 to 1. |
| `seized` | Whether the engine holds the driven wheels locked on this tick. Written every tick, read by presentation. |
| `frontDrop` | Metres the front wheel contacts have come up since `bonnetBlast` folded the wheels, 0 to 0.113. |
| `combos` | Bit mask of the [combos](#combos) of this drive. Bit `i` is index `i` of their list. |
| `comboPlan` | Combos to force at the next failure instead of rolling them. 0 means roll. Only tests and the development panel write it. |
| `held` | Outcomes that a false alarm holds back, or 0. `heldFor` counts down the seconds until they happen. |
| `extras` | Bit mask of the [small touches](#small-touches) of the last failure. `extraPlan` forces them once. |

`engineFailed` keeps its meaning: the engine is dead. An engine that limps or is still dying has `engineFailed` false. A drive whose `engineFailed` is set by hand with `failures` 0, as one existing test does, behaves exactly as today.

This follows the replay proposal in [drive replays](drive-replays.md): the randomness has its own versioned generator and its state is recorded with the drive.

## Severity

`failureSeverity(cause, shaftRpm, speed)` returns `s` in 0..1. The cause is `forced` when the tick that took `damage` to 1 added damage from a forced over-rev (the hit at clutch bite, or holding a gear above 8000 RPM). Otherwise it is `limiter`.

```text
limiter:  s = 0.10 + 0.10 * clamp(kmh / 200)
forced:   fast = clamp((kmh - 60) / 160)
          above 15,400 RPM:  s = 0.70 + 0.15 * clamp((shaftRpm - 15400) / 9000) + 0.15 * fast
          otherwise:         s = min(0.69, 0.15 + 0.55 * clamp((shaftRpm - 8000) / 12000) + 0.30 * fast)
```

Any gear that forces the engine past twice its maximum revs gives an extreme failure. The maximum is 7700 RPM, so the limit is 15,400 RPM. That is about 127 km/h in first and 191 km/h in second. The higher gears cannot reach it at the car's top speed. The maintainer set this rule. Nothing below the limit is extreme.

| Situation | Shaft RPM | `s` | Tier |
| --- | --- | --- | --- |
| Limiter abuse at a standstill | 7700 | 0.10 | mild |
| Limiter abuse at 200 km/h | 7700 | 0.20 | mild |
| A slightly forced shift finishes an already damaged engine, 70 km/h into first | 8464 | 0.19 | mild |
| 140 km/h into second | 11,285 | 0.45 | serious |
| 120 km/h into first | 14,509 | 0.56 | serious |
| 220 km/h into third | 12,737 | 0.67 | serious |
| 190 km/h into second | 15,316 | 0.69 | serious, at the cap |
| 130 km/h into first | 15,718 | 0.77 | extreme |
| 150 km/h into first | 18,137 | 0.83 | extreme |
| 220 km/h into second | 17,734 | 0.89 | extreme |
| 200 km/h into first | 24,180 | 0.98 | extreme |
| **220 km/h, fifth into first** | 26,600 | **1.00** | extreme |

Tiers: **mild** `s < 0.35`, **serious** `0.35 ≤ s < 0.70`, and **extreme** `s ≥ 0.70`. First gear passes that line from 128 km/h and second gear from 192 km/h.

## Draw

`pickOutcome` is a weighted choice over the catalogue in index order, using the weights of one tier column, skipping entries with weight 0, entries already in the mask and entries incompatible with the mask. If nothing is eligible it returns nothing. Every random number comes from `rng`.

| Tier | Draw |
| --- | --- |
| Mild | One normal primary from the mild column. With probability 0.25, one more normal from the mild column. **Never a rare one.** |
| Serious | One normal primary from the serious column. With probability 0.6 a second normal, and with probability 0.2 a third. **Never a rare one.** |
| Extreme | Rare ones first: `rareCount(s)` of them, which is `1 + 5 * ((s - 0.70) / 0.29)^1.5` and 6 from `s` 0.99. The whole part always, one more with a probability equal to the fraction. Then one normal from the extreme column, plus a second with probability 0.5. |

Every extreme failure, which is any gear forced past 15,400 RPM, takes its headliners from the six rare outcomes. The maintainer chose that their number rises with speed, up to all six at 220 km/h into first gear.

| Shift | `s` | Rare outcomes |
| --- | --- | --- |
| 127 km/h into first, 191 into second, anything into third | below 0.70 | none |
| 130 km/h into first | 0.77 | one or two (two in 60% of the cases) |
| 150 km/h into first | 0.83 | two or three |
| 192 km/h into second, just past the line | 0.825 | two or three (three in 42%) |
| 220 km/h into second | 0.89 | three or four (four in 63%) |
| 180 km/h into first | 0.92 | four or five (five in 27%) |
| 190 km/h into first | 0.95 | five |
| 200 km/h into first | 0.98 | five or six (six in 68%) |
| 210 km/h into first and faster | 0.99 and above | all six, every time |

A long stay on the limiter can only give one or two of the mild normal outcomes.

Intensity is the second level of variation. Inside each outcome, counts, sizes and durations scale with `s` and with hashed parameters `p0, p1, …` in 0..1 from `failureSeed`.

## Catalogue

Weights are per tier column: mild / serious / extreme. "Add-on" means never drawn as the primary. "Ends" says whether the engine is dead afterwards.

| # | Id | Kind | Weights | Ends | One line |
| --- | --- | --- | --- | --- | --- |
| 0 | `puff` | normal | 30 / 6 / 0 | yes | A soft "puf", three balls of black smoke from the pipes, silence. |
| 1 | `limp` | normal | 25 / 10 / 0 | no | Drops to 3 cylinders (−50% power and top speed) or 2 (−80%), misfiring and smoking. |
| 2 | `backfireBlast` | normal | 25 / 12 / 6 | yes | One loud bang, metre-long flames from both pipes, then dead. |
| 3 | `smokeScreen` | normal | 12 / 12 / 0 | after 6–10 s | Head gasket: a wall of white smoke from the pipes while the power fades away. |
| 4 | `geyser` | normal | 5 / 12 / 4 | after 1.5 s | Radiator bursts: a steam geyser 4 m high over the car. |
| 5 | `bonnetPop` | normal | 0 / 20 / 10 | yes | The bonnet springs open; parts, steam and oil fly up and rain on the road behind. |
| 6 | `seize` | normal | 5 / 18 / 8 | yes | The engine locks solid: the driven wheels lock and lay rubber until the clutch frees them. |
| 7 | `rodThrow` | normal | 0 / 14 / 8 | yes | A rod exits through the sump: shrapnel under the car, an oil slick on the road, the tail goes light. |
| 8 | `exhaustDrop` | normal, add-on | 10 / 14 / 12 | no | The exhaust drops and drags, showering sparks behind the car. |
| 9 | `engineFire` | normal | 0 / 10 / 12 | yes | Flames from the bonnet seams and wheel arches, a black smoke trail. |
| 10 | `hollywood` | rare | – / – / 12 | yes | A fireball under the engine throws the car into the air. |
| 11 | `bonnetBlast` | rare | – / – / 12 | yes | An explosion launches the bonnet skyward and splays the front wheels out sideways. |
| 12 | `engineEject` | rare | – / – / 8 | yes | The engine itself leaves through the bonnet, burning, and lands on the road. |
| 13 | `fireTrails` | rare | – / – / 10 | yes | Fuel ignites on the road: two burning tyre tracks behind the car. |
| 14 | `broadside` | rare | – / – / 10 | yes | The drivetrain locks and snaps the car sideways in a cloud of tyre smoke. |
| 15 | `tankBlast` | rare | – / – / 8 | yes | Fire runs back to the fuel tank: a second explosion at the rear kicks the tail up and blows the bumper at the camera. |

**Combinations.** Any two outcomes can happen together except these pairs:

| Outcome | Never together with |
| --- | --- |
| `limp` | everything except `exhaustDrop`. It only makes sense while the engine survives. |
| `puff` | `backfireBlast`, `smokeScreen`, `bonnetPop`, `rodThrow`, `engineFire` and all six rare ones. It is the quiet one. It can join `seize`, `geyser` and `exhaustDrop`. |
| `bonnetPop` | `bonnetBlast`, `engineEject`, `hollywood`. Those three throw the bonnet off. |
| `seize` | `broadside`, which already includes the lock. |

When one event mixes delayed and immediate endings, the engine dies at once and the delayed outcome keeps only its visuals.

**Second failures.** `limp` leaves the engine running with `damage` reset to 0.6 (3 cylinders) or 0.8 (2 cylinders). More abuse brings a second event. A 3-cylinder engine can drop to 2. A 2-cylinder engine cannot draw `limp` again, so its next failure ends it.

## Limping on 3 or 2 cylinders

| Cylinders | Torque | Top speed | `damage` after the event |
| --- | --- | --- | --- |
| 3 | × 0.5 | 110 km/h | 0.6 |
| 2 | × 0.2 | 44 km/h | 0.8 |

The torque fades out over the last 2 m/s below the top speed and never brakes the car. A car that loses a cylinder at speed coasts down, and it can pass the limit downhill.

## Seized engine

`seize` stops the crank at once and locks the front wheels, which drive the hatch. They stay locked while a gear is engaged and the clutch is closed. The clutch pedal or neutral frees them on the same tick, and the lock returns at the clutch's usual bite point. The locked wheels use all the grip of the front axle, so the car slows at 6 to 12 m/s² and keeps 35% of its steering.

The tyre marks and the squeal follow from each wheel's `skid`, as in a handbrake slide. The show adds the clunk, sparks under the engine, a grinding sound and white smoke from both front tyres while `seized` is true and the car moves.

## Dying engines and lost fluids

`smokeScreen` and `geyser` end the engine later. `engineLife` gives the seconds left, 6 to 10 for the smoke screen and 1.5 for the geyser. Until then `engineFailed` stays false, `damage` stays at 1 and the torque fades from 42% of a healthy engine's to nothing. An outcome that ends the engine at once wins over a delay. A drive gets a single failure from `endingMask`, so a dying engine does not fail again on the limiter. A gear forced past twice the maximum revs is the exception: it brings a new extreme failure once more.

`rodThrow` sprays oil on the rear tyres. For 2.5 to 4 seconds the tail swings wider under steering, through the same slide model as the handbrake. The oil on the road is a [ground ribbon](../../src/game/ground-ribbon.ts), a fading strip that conforms to the driving surface. It fades 30 seconds after it was laid and does not change the grip.

Smoke and steam at speed have to keep most of the car's speed. Otherwise they pass the camera before they spread.

## Dragging exhaust and fire

`exhaustDrop` never happens alone, and it is the only outcome that can join `limp`. The pipes turn about their front hanger until the tips almost touch the road. Smoke, flames and sparks leave from wherever the tips are.

`burn` in the [failure shows](../../src/game/failure-shows.ts) draws a lasting fire from a list of places on the car: flames, black smoke, embers and a glow. Use it for every fire. `engineFire` burns at the rear edge of the bonnet and in both front arches. It builds for 3 s, burns until 25 s and then smoulders for the rest of the drive. `setSoot` blackens the front, the rear or all of the car's panels, and `restore()` cleans them.

## Big explosions

`hollywood` throws the car up at 5 to 7.5 m/s, with the nose rising and a tilt to one side. The suspension then handles the flight and the landing like any other jump. `failureMoment` says when the blow of an outcome lands, and the simulation and the show both read it. The big blast waits 0.45 s when `bonnetBlast`, `engineEject` or `broadside` comes with it. Without that wait it would lift the car before the slide begins.

Big explosions share four building blocks:

- [Fireballs](../../src/game/fireball.ts) are spheres pushed out of shape by moving noise. They go from white-hot to soot and tear into shreds.
- [Ground decals](../../src/game/ground-decals.ts) draw the ring of dust, the light on the road and the scorch mark.
- The [flash](../../src/game/flash.ts) lights the whole picture for 0.18 s. It is drawn in the scene and is not part of the HUD. It never exceeds 35%, never repeats within a second and is off under reduced motion.
- [Props](../../src/game/props.ts) are pieces of the car itself in flight. A guided prop lands a set distance behind the car, whatever its speed, so the player sees it come down.

`detach` in [vehicle.ts](../../src/game/vehicle.ts) hands over a part of the car, and `restore()` takes it back. It returns nothing when the part has already left, so two outcomes at once throw the bonnet only once.

`bonnetBlast` folds the front wheels outward. `frontDrop` in the [suspension](../../src/game/suspension.ts) lowers the front wheel contacts until the nose sits 0.113 m lower. The [driving model](../../src/game/dynamics.ts) then cuts the front grip and steering and drags the nose along the road at about 3.5 m/s². On screen the wheels also move 0.7 m outward, because the body would hide them from the chase camera otherwise. The tyre marks follow them there. The contacts of the simulation keep their usual track.

`engineEject` launches the engine block as a prop. The block burns in flight and on the road, and sheds its top on the way unless `bonnetBlast` has already thrown it. When both happen, the engine leaves 0.15 s after the bonnet.

## Fire trails, broadside and the tank

`fireTrails` only shows. It lays a burning [ground ribbon](../../src/game/ground-ribbon.ts) behind each rear tyre for 3 to 5 seconds. Each stretch burns for 5 seconds and leaves a scorched line. The chase camera sees only the first metres of the road behind the car, so most flames are born at the tyres.

`broadside` locks the front wheels like `seize` and forces a sideslip of up to 1.2 rad to one side for 1.4 to 2 seconds. `broadsideSlip` gives the angle, and the usual correction of the driving model turns the car to it. The angle stays well below 90°, where the direction of travel would flip. In slides beyond 0.75 rad the chase camera keeps looking down the road, so the car shows its flank. Handbrake slides stay below that.

`tankBlast` waits 1.2 to 2.5 seconds while fire creeps back under the car. Then the tank goes off, kicks the tail up and throws the rear bumper past the camera.

Several shows can ask for the hiss, the scraping or the crackle of fire at once. The loudest request of each frame wins. Soot at both ends adds up to a black car.

## Several failures at once

| Time | Outcome | What the car does |
| --- | --- | --- |
| 0 s | `broadside`, `bonnetBlast`, `fireTrails` | The front wheels lock and fold, the slide starts and the car hops. |
| 0.15 s | `engineEject` | The engine leaves and pushes the car down and back. |
| 0.45 s | `hollywood` | The blast lifts the car. |
| 1.2 to 2.5 s | `tankBlast` | The tail is kicked up. |

Four or five rare outcomes follow the same table with the missing ones skipped. Without `bonnetBlast`, the engine leaves at 0 s.

- The first show that wants the bonnet takes it.
- `hollywood` throws only `lowerParts` when another outcome has already thrown the top of the engine.
- Fires that start from the same place burn like the strongest one, not like the sum.
- A car thrown up in mid-slide has no grip to stop its spin. The driving model stops it before the car would travel backwards.

Two failures with all six rare outcomes keep the order of the first half second. These details differ, measured over 400 shifts from fifth into first at 220 km/h:

- One or two normal outcomes join: `engineFire`, `exhaustDrop`, `rodThrow`, `backfireBlast` or `geyser`. That gives 15 different sets.
- The slide goes left or right and lasts 1.4 to 2 s.
- The tank goes off after 1.2 to 2.5 s. In 26% of the cases the car is still in the air. In 20% its flash is left out, because the last one was less than a second before.
- The car rises 1.1 to 3.5 m. The bonnet leaves at 12 to 16 m/s and the engine at 10 to 12 m/s.
- The bonnet, the engine, the bumper and the tilt of the camera each have their own seeded side.
- The fire trails are laid for 3 to 5 s.
- Every part, spark and puff takes its own direction.

Lasting smoke and fire go through `stream`, and bursts through `particles`. Above 1,100 live particles `stream` drops part of what it gets, down to a quarter of it at 1,625, so bursts always find room. Use `stream` for anything that keeps emitting.

## Combos

A combo is what happens when outcomes of the same failure react to each other: something that none of them does alone. [combos.ts](../../src/game/combos.ts) lists them, and [combo-shows.ts](../../src/game/combo-shows.ts) plays them. Several can play in one failure.

`pickCombos` looks at the outcomes of the drive after each failure. It rolls every combo that the new outcomes complete with a hash of the failure seed, from slot 32 on. It takes no number from the generator, so combos never change which outcomes are drawn. Two of them touch the drive. The engine of `returnToSender` pushes the car down when it lands, at `returnMoment`. `falseAlarm` stops the engine and holds the same failure back. The draw has already happened by then, so outcomes and details stay the same. `combos` keeps the ones that play. `comboPlan` forces them once, for the lab and the tests.

| Combo | Outcomes | Chance | What is new |
| --- | --- | --- | --- |
| `oilFire` | `rodThrow` with any spark or fire | 85% | The sump pours for 4.5 s and the trail lights at 0.8 s. One front runs back under the camera, the other gains on the car at 8 m/s and sets fire to its underside. |
| `machineGun` | `limp` and `exhaustDrop` | 85% | A volley of shots in the loose pipes at 0.45 s, and one of 5 to 9 at every lift of the throttle while the engine lives. The pipes hop and glow. |
| `smokeRings` | `backfireBlast` and `smokeScreen` | 85% | Three to five white rings that grow and pass around the camera. The smoke screen waits 1.9 s for them. |
| `pressureCooker` | `geyser` and `bonnetPop` | 85% | Steam hisses from the seams and the bonnet rattles for 1.5 s. Then it bursts open under a column of steam almost twice as tall. |
| `fuse` | `tankBlast` with `fireTrails` or `exhaustDrop` | 50% | The tank dribbles a line of fuel. The flame races up it during the last second and reaches the car as the tank goes off. |
| `torch` | `bonnetPop` and `engineFire` | 85% | The open bonnet scoops wind into the fire, and one long flame streams over the roof. The bonnet tears off after 3.6 s and flies back burning. |
| `exhaustCannon` | `backfireBlast` and `exhaustDrop`, from severity 0.35 | 85% | The bang shoots the exhaust off at 0.3 s. It passes beside the camera and bounces down the road, and the car goes on without it. |
| `fireOut` | `engineFire` and `geyser` | 85% | The fire bursts the radiator after 3.6 s and a white cloud puts it out. Half of the times it flares up again at 7 s with a small fireball. |
| `pistonShot` | `rodThrow` and `bonnetPop` | 85% | One piston climbs 12 to 13 m with a white trail. The camera looks up after it, and it rings on the road 3.3 s later. |
| `falseAlarm` | any first serious or extreme failure, except `limp` | 10% | A puff and a dead engine, 2.2 s of silence while the camera leans in, and then the real failure. |
| `returnToSender` | `engineEject` with `bonnetBlast`, `broadside` or `seize` | 50% | The engine goes straight up and comes down on the roof of its own car about 2 s later. The car sags, and the engine rides there burning. |

`engineEject` plays `returnToSender` itself, because it holds the engine. Every other combo has a show. A combo starts after the shows of its outcomes and runs after them in each frame, so it has the last word about the car. `replaces` names the outcomes whose own show it plays itself. `from` is the lowest severity at which it plays, which keeps limiter failures small. A show that asked for steam, scraping or fire has to ask for 0 when it stops, because these sounds hold their last level. A show can also step aside for a combo, as `smokeScreen`, `tankBlast` and the oil of `rodThrow` do. Give a new combo the next free bit and never move the old ones.

## Small touches

Every failure also gets up to two small touches, so that two failures with the same outcomes still look different. [extras.ts](../../src/game/extras.ts) picks them with a hash of the failure seed, from slot 63 on, and [extra-shows.ts](../../src/game/extra-shows.ts) plays them. Each has a chance of 40%. Nine mild failures in ten get at least one, and a finale with all six rare outcomes one in four. They are presentation only.

| Touch | What it adds | Left out with |
| --- | --- | --- |
| `wisps` | White or black smoke from the seams of the bonnet for 6 to 12 s | anything else that comes out of the bonnet |
| `colouredSmoke` | Blue, brown or black smoke from both pipes for 3 to 6 s | `smokeScreen`, `fireTrails`, `puff` |
| `lastGasp` | One to three late flames from the pipes, 2.6 to 5 s after the failure | `limp`, `fireTrails`, `tankBlast` |
| `dribble` | A thin, crooked line of oil on the road | `rodThrow` |
| `droppedParts` | Two to four engine parts that fall out behind the car, one by one | `rodThrow`, `hollywood` |
| `underSparks` | Sparks and scraping in fits and starts under one side | `exhaustDrop`, `seize`, `broadside` |

Each touch starts at its own seeded moment, so the first bang does not hide it.

## How many different failures

The number of distinct results that one failure of a healthy engine can give:

| Tier | Outcome sets | With combos | With combos and touches |
| --- | --- | --- | --- |
| Mild | 22 | 25 | 346 |
| Serious | 102 | 352 | 3,556 |
| Extreme | 1,176 | 6,156 | 25,636 |
| **All** | **1,278** | **6,508** | **29,192** |

The design review walked every pick the draw can make and checked it against 3,000,000 draws per tier. An engine left on 3 or on 2 cylinders counts as two results. Every mild result can also come out of a serious failure, so the rows do not add up. Sides, timings and seeded details are not counted.

## Size of each outcome

| Outcome | Explosion | Engine parts thrown |
| --- | --- | --- |
| `puff`, `smokeScreen`, `exhaustDrop` | none | none |
| `limp` | 0.45 | none |
| `seize`, `geyser`, `broadside` | 0.5 | none |
| `engineFire` | 0.6 | none |
| `backfireBlast` | 0.8 | none |
| `rodThrow` | 0.9 | 4 to 8 |
| `bonnetPop` | 1 | 10 to 24 |
| `fireTrails` | 1.2 | none |
| `bonnetBlast` | 1.4 | 15 |
| `engineEject` | 1.5 | 15 |
| `hollywood` | 2, then 0.5 | 30 |
| `tankBlast` | 2 | none, but the rear bumper flies |

## Bonnet and debris

The [hatch](../../src/rally-car.ts) has a separate bonnet, hinged under the windscreen, over an engine bay cut out of the shell. The engine is its own mesh and stays hidden while the bonnet is shut. `bonnetPop` swings the bonnet to 72°, so that it stands above the roof line from the chase camera, and throws parts, steam and oil. `restore()` in [vehicle.ts](../../src/game/vehicle.ts) puts every part back.

Loose parts live in the [debris pool](../../src/game/debris.ts): one batch of 96 pieces that fall, bounce on the driving ground, come to rest lying flat and shrink away. A full pool reuses its oldest piece. Debris is presentation and never touches the drive.

The pieces are recognisable [low-poly engine parts](../../src/game/engine-parts.ts): pistons, connecting rods, a carburettor, an air filter, a rocker cover, a camshaft, spark plugs and valves. They are a little larger than life, so that they read from the chase camera. `looseParts` lists what a four-cylinder engine can lose, with the best-known parts first, so a mild failure throws those. Throw these parts in new failures too, never plain shapes.

## Explosions

Every outcome that blows something up calls `explode(context, strength, move)` in the [failure shows](../../src/game/failure-shows.ts). It plays the boom, shakes the camera and sends the outcome's own camera move. The shake does not shrink with the severity, so a mild explosion is felt too. Only `puff`, `smokeScreen` and `exhaustDrop` go without, because nothing bursts in them. Use `explode` for every new explosion.

The boom in [sound.ts](../../src/game/sound.ts) adds four layers: a falling sub, a blast of noise that closes down into a roar, crackling debris, and echoes from both sides. The engine and the tyres duck under it for a moment. A smaller explosion during a bigger one only adds its crack. Cracks and bangs that start together keep the loudest of each part.

Strengths go from 0 to 2. The normal outcomes use up to 1 and the rare ones more. Above 1 the boom gets no louder. It starts lower, lasts about twice as long and has a second report 0.22 s after the first. The shake goes further and holds for up to 0.25 s before it fades. The lab's **Boom** buttons play four strengths without a failure.

## Camera direction

Each show can move the [chase camera](../../src/game/chase.ts) with a beat: a shake plus any of seven channels, `push`, `rise`, `slide`, `yaw`, `roll`, `look` and `fov`. A channel eases to its amount, holds it and releases it. While it holds, only an equal or stronger beat replaces it, so two outcomes at once give the stronger move.

Beats are written for severity 1 and `context.beat` scales their amounts by `0.5 + 0.5 * s`. `context.side` is -1 or 1, fixed by the failure seed, and gives lateral moves a direction. A shake moves the camera and also turns the lens a few degrees, and it fades within a second. The offsets go on top of the solved chase pose and never feed back into it. The camera stays at least 0.85 m above the ground, and a beat never brings it closer to the car than 3.5 m. Crossing the finish line stops the chase, and a move in progress runs out there. A new drive starts without any. Reduced motion skips every offset.

## Failure lab

`npm run game:dev` adds a **Lab** button in the top-left corner. **F2** also opens it. Its options sit in sections that start collapsed, and the readout below them is always in sight. The [lab](../../src/game/dev/failure-lab.ts) triggers outcomes at a chosen severity, draws a random failure for limiter abuse, 140 km/h into second and 130, 180 and 220 km/h into first, forces each combo and each small touch, arms outcomes for the next real failure, plays all six rare ones with **The works**, shows live particles, loose parts and draw calls, places the car at 220 km/h in fifth and repairs the engine. Its **Crashes** section belongs to the [collisions](collisions.md#crash-lab), and its **AI driver** section lets one of three trained networks [drive the car](ai-driver.md#watch-it-in-the-game). Triggering an outcome on a dead engine repairs it first.

A failure forced from the lab is not part of the recorded input. The production build leaves the lab out.
