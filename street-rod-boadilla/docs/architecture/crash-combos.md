# Combos and touches of the crashes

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
| `boomerang` | A blow stops the car and tears off the bonnet, the tailgate, the spoiler or the front bumper | The part goes up end over end and comes down on the roof with a clang. It stays there |
| `christmasTree` | A lamp that holds ends the race of the car, and drops its lantern | The lantern waits for the wreck to stand still, lands on its roof and burns on. The lamps of the car blink in turns with it, and the horn honks along |
| `convertible` | The car slides on its roof, with four windows or more gone | The skin of the roof peels off and stays behind on the road |
| `chainReaction` | The wreck explodes next to something loose or leaning, up to 9 m away | What is loose flies outwards and what leans falls. The nearest tree loses its leaves, and the nearest lamp goes out in sparks |
| `lastStraw` | The driver kicks a wreck that stands on its four wheels | Its wheels fold out, or, less often, it blows up in his face |
| `softLanding` | The driver is thrown out, and a hedge stands 5 to 13 m ahead of him | He lands in it head first. His legs kick in the air until he climbs out, and he sheds leaves for a while |
| `buriedTwice` | The wall has come down on the nose, and it has eaves | A piece of the eaves falls on the tail, which loses its tailgate and its bumper. A moment later comes one last brick |

The things that fall go through `knockOver` in [`src/game/collision.ts`](../../src/game/collision.ts). A pole goes over about its foot, and a bollard jumps out of its hole. From then on they are as loose as anything that the car tears out: they lie there, and the car can strike them. `order` says as the how manieth of a row something fell, and `aim` which obstacle a loose body is on its way to. The [crash effects](collisions.md) show both.

A combo may set off an ending of its own accord, through `setOff` in [`src/game/wreck.ts`](../../src/game/wreck.ts): the horn, the lamps, the wheels that fold out or the late explosion.

[`src/game/crash-combo-shows.ts`](../../src/game/crash-combo-shows.ts) has the shows that belong to no other module, such as the roof that peels off. The part that comes back belongs to the loose parts, the lantern to the posts, the concert to the wreck and the hedge to the acts of the driver. The module also hands the wheel or the hubcap to the camera of the [director](crash-finales.md).

## Touches

A touch is a small thing that now and then goes with a crash, so that two of them never look quite the same. It means nothing and changes nothing. [`src/game/crash-touches.ts`](../../src/game/crash-touches.ts) draws them after a blow from the `hit` tier up, by a hash of the seed of the contact: two at the most, and no new ones within 3 seconds of the last crash.

| Touch | What it needs | What you see |
| --- | --- | --- |
| `plate` | The plate is still there, and the blow is hard or comes from behind | The number plate goes up and flutters down like a leaf, last of all |
| `wiper` | The tailgate is still there | The rear wiper starts by itself, and slows down until it stops half way |
| `birds` | A tree or a lamp | A flock bursts out of it and circles it, wider and higher, until it leaves |
| `alarm` | One lamp of the car still works | The indicators blink and the car chirps, unless the horn or the lamps are already busy |
| `nut` | Nothing | A wheel nut hops away with a tinkle that gets higher, and rolls to a stop |
| `trickle` | A wall or a parapet | Grit keeps running out of the wall, in fits and starts, for nine seconds |

[`src/game/crash-touch-shows.ts`](../../src/game/crash-touch-shows.ts) shows them, except the plate, which belongs to the [loose parts](car-damage.md).

## In the lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a button for each combo. It plants what the combo needs, drives the car into it and forces the combo. The readout names the ones that have begun. It also has a button for each touch, which stages a plain crash and forces it.
