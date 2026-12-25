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

## How many different crashes

[`tests/crash-count.mjs`](../../tests/crash-count.mjs) walks the real catalogues with their real weights and conditions. Run it with `node tests/crash-count.mjs`. It takes under two minutes.

**Without the zone of the car that was struck there are 12,850,267,906,051 different results. With it there are 26,164,853,719,377.** Each column adds one more thing that has to differ:

| Thing | Outcomes | With car damage | With endings | With the driver | With combos | With touches | Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `bollard` | 5 | 113,059 | 278,281,411 | 14,548,859,755 | 104,515,251,978 | 1,149,667,771,738 | 386,621 |
| `wall` | 6 | 114,795 | 214,872,437 | 14,616,722,691 | 147,181,752,950 | 2,354,908,047,140 | 554,198 |
| `parapet` | 4 | 74,328 | 197,860,268 | 15,370,074,204 | 166,458,412,068 | 2,663,334,593,028 | 414,800 |
| `railing` | 1 | 37,631 | 100,285,801 | 6,891,347,639 | 35,101,760,577 | 386,119,366,347 | 183,369 |
| `sign` | 5 | 17,602 | 18,321,602 | 814,968,002 | 3,038,053,002 | 33,418,583,022 | 185,221 |
| `lamppost` | 4 | 79,664 | 213,434,223 | 12,768,581,388 | 118,585,719,951 | 1,897,371,519,186 | 453,480 |
| `tallLamp` | 4 | 79,664 | 213,434,223 | 12,768,581,388 | 118,585,719,951 | 1,897,371,519,186 | 453,480 |
| `mast` | 1 | 37,631 | 102,075,820 | 6,139,374,241 | 34,976,512,779 | 384,741,640,569 | 163,511 |
| `plinth` | 1 | 37,631 | 102,075,820 | 6,139,374,241 | 34,976,512,779 | 384,741,640,569 | 163,511 |
| `tree` | 4 | 74,964 | 201,440,942 | 12,112,595,384 | 69,284,414,518 | 1,108,550,632,258 | 327,024 |
| `youngTree` | 4 | 113,693 | 117,522,413 | 5,227,511,165 | 36,877,662,063 | 590,042,593,008 | 138,916 |
| **All** | **39** | **780,662** | **1,759,604,960** | **107,397,990,098** | **869,581,772,616** | **12,850,267,906,051** | **3,424,131** |
| **All, with the zone** | **39** | **1,606,078** | **3,615,179,334** | **220,598,192,766** | **1,770,617,347,265** | **26,164,853,719,377** | **27,393,048** |

Two crashes are different when at least one of these is:

- What was struck, and what became of it. The eleven rows above give 39 outcomes.
- The set of damage outcomes of the first blow.
- How the wreck lies, and its endings in their order.
- What the driver does, in order.
- The set of combos and the set of touches.

The speed, the tier, sides, timings, angles and all seeded details are not counted. A result that both a `crash` and a `wreck` can give counts once. So does one that two causes can give.

Read the big number for what it is: a product of catalogues. Most of it differs in one more part on the road, and nobody will see it all. It is also not quite exact. It takes what follows a blow as independent of the exact damage, and it takes every combo that has what it needs as free to come or not. It leaves out hedges, loose things, blows from the air, second blows, and the endings that a combo sets off. For comparison, the [29,192 engine failures](engine-failures.md#how-many-different-failures) are sets of outcomes, combos and touches, with nothing after them.

The last column is closer to what a player would tell afterwards: what became of the thing, how the wreck ended and what the driver did, without the damage, the combos and the touches. That is 3.4 million stories.

What comes up in play says more:

- 1,000,000 drawn blows gave 107,425 different pairs of what the thing did and the set of damage.
- 5,000 crashes, played with the real simulation at 60 to 210 km/h into one thing each, ended the race 2,026 times. Those were 1,845 different stories with their combos. Without what was struck and the combos, they were 1,213.

## In the lab

The **Crashes** section of the [lab](collisions.md#crash-lab) has a button for each combo. It plants what the combo needs, drives the car into it and forces the combo. The readout names the ones that have begun. It also has a button for each touch, which stages a plain crash and forces it.
