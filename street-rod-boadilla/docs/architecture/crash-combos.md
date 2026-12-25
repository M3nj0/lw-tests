# Combos of the crashes

[Architecture index](README.md) · [Collisions](collisions.md) · [Crash finales](crash-finales.md) · [What the driver does](driver-events.md)

A combo is a named moment that happens when two or more outcomes of a crash coincide: of an obstacle, of the car, of the wreck or of its driver. It has a small show of its own that ties them together. The combos of the crashes share nothing with [those of an engine failure](engine-failures.md).

## How one comes about

[`src/game/crash-combos.ts`](../../src/game/crash-combos.ts) holds the catalogue and the state, `crashCombos`, on the drive. It runs at the end of `stepWreck`, after the wreck and its driver, so it sees everything that the tick has done. Each row has a fixed bit and a `chance`, which decides how often the combo happens once everything for it is there. The chance is a hash of the seed of the contact or of the wreck, so a combo takes no number from the obstacles, and the same drive gives the same combos. No combo favours another. `plan` forces the ones whose bits it has and keeps every other away, for the lab and the tests.

| Combo | What has to coincide | What ties them together |
| --- | --- | --- |
| `bowling` | A bollard is torn out, and two or more stand in a row ahead of it, up to 2.7 m apart | It stays low and rolls through them. They go to one side and the other, each a tone higher than the last |
| `dominoes` | A pole or a young tree flies or falls, and something stands where it comes down | It comes down across that, which falls on the next thing in line, and so on. A sign is too light for anything but a sign or a bollard |
| `pinball` | Three blows against walls within 4 seconds of each other | Each rebound rings higher, throws more sparks and kicks the picture harder away from the wall |
| `runaway` | A wheel comes off above 32 km/h, and a sign, a bollard, a lamp or a young tree stands up to 45 m ahead in plain sight | The wheel hops past the car and knocks it over. The camera goes with the wheel |
| `encore` | The hubcap of a wreck rolls away, and something that the crash has bent leans within 8 m | The hubcap rolls round the car to it and touches it. After a moment it falls over |

The things that fall go through `knockOver` in [`src/game/collision.ts`](../../src/game/collision.ts). A pole goes over about its foot, and a bollard jumps out of its hole. From then on they are as loose as anything that the car tears out: they lie there, and the car can strike them. `order` says as the how manieth of a row something fell, and `aim` which obstacle a loose body is on its way to. The [crash effects](collisions.md) show both.

[`src/game/crash-combo-shows.ts`](../../src/game/crash-combo-shows.ts) has the shows that belong to no other module, and hands the wheel or the hubcap to the camera of the [director](crash-finales.md).

## In the lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a button for each combo. It plants what the combo needs, drives the car into it and forces the combo. The readout names the ones that have begun.
