# Collisions

The car collides with the obstacles that the map declares. [collision.ts](../../src/game/collision.ts) finds the contact, names it, draws what the obstacle does and pushes the car. It is part of the simulation: it runs on the 120 Hz drive tick, reads no clock and no `Math.random`, and does not import three.js. No physics library is involved.

Granite bollards, the walls of the buildings, low walls and everything thin and upright are obstacles. The map has 23 bollards on the palace approach and 13 on San Babilés, away from the track. [Walls](#walls) stop the car, turn it or throw it off. [Posts](#signs-lamps-and-trees) are the signs, the lamps and the trees.

What a blow does to the car is on the page about [car damage](car-damage.md), what follows a hard one on [crash finales](crash-finales.md) and [what the driver does](driver-events.md), and what several of these things do together on [combos and touches](crash-combos.md). [Surfaces](surfaces.md) covers the ground.

A crash never ends, scores or penalises the run. Crashes and [engine failures](engine-failures.md) are separate systems. Neither sets off, feeds or changes the other.

## Obstacles

`createObstacles()` returns a uniform grid with cells of 4 m. The collider of an obstacle is a segment with a radius, and a circle is a segment of no length. Posts and trunks are circles. Walls and hedges are segments with half their thickness as the radius. Each one also has the height of the ground at its foot and a band `[bottom, top]` in metres above it.

The tick asks the grid for the cells around the car and looks at nothing else. The [map](../../src/editor/map.ts) returns `bollards`, each with its corridor, its point and the group that holds its meshes. The [client](../../src/game/client.ts) adds one obstacle for each and keeps the model under the obstacle's id. The editor draws the same meshes in the same places as before.

## Finding the contact

The car is an oriented rectangle of 4.10 by 1.82 m, the outline of the bumpers and the wheel arches. Its lowest and highest points are 0.18 and 1.5 m above the wheels. An obstacle outside that band does not touch it, so a car in the air can pass over a bollard.

At 220 km/h the car covers 0.51 m in a tick, more than the width of a bollard. `sweep` therefore follows the motion of the tick. From the gap between both shapes and the highest speed of any point of the car, it computes how far it can advance without a collision, and repeats until they touch or the tick ends. Up to four contacts are resolved in one tick, and the car then covers the rest of its motion.

## Walls

[walls.ts](../../src/game/walls.ts) turns the map into walls when the game loads.

| What | Kind | Where it comes from |
| --- | --- | --- |
| The rebuilt blocks and frontages | `wall` | [corridor-frontage.ts](../../src/editor/corridor-frontage.ts) hands over the outline of every part it draws, with the height and the distance of the drawn face. |
| The exported buildings within 80 m of the track | `wall` | The [cadastral tiles](../../public/buildings/index.json), from which their meshes were made. The game loads the seven tiles along the track. |
| The masonry walls and the gate posts of the garden | `wall` | [corridor-mesh.ts](../../src/editor/corridor-mesh.ts), 1.3 and 1.41 m high. |
| The bridge parapets, the garden boundary and the brick walls of San Babilés | `parapet` | The same file, 0.84, 0.96 and 0.45 m high. |
| The hedges along the streets | `hedge` | The same file, about 0.6 m high, one obstacle for each block of 0.65 m. |

An edge that stands against another part or another house is left out. A building that stands on the centreline of the track would be wrong data, so it is left out and the development build logs it. There is none today. Walls reach 6 m above the roof, because the ground under a house would let a car fall into it. The low garden walls of the exported map are parapets within 80 m of the track, and the railings of the footbridge are solid too. Buildings further away, hedges and flowers of the exported map and its kerbstones off the corridors are not.

All the walls of a building share a `run`. As long as the car touches the same run, and the wall does not turn away by more than about 25°, it is one contact.

At the contact the velocity splits into the part into the wall and the part along it.

- The wall gives back 10% of the part into it, and up to 20% more when the car only nudges it.
- A hard blow at less than 45° gives back up to 25% more, because a corner of the car deflects where a flat nose crushes. That makes the car bounce off.
- Rubbing takes 35% of the push into the wall from the speed along it. A brush at a flat angle therefore costs little.
- A corner turns the car with half its lever, so the blow throws the whole car off and not only its nose. The tail comes round and often hits the wall as well.
- A flank or a nose that lies nearly flat against the wall takes the push along its whole length. Without that, the car would rattle along the wall.
- From 11 km/h into the wall the tyres hardly hold for up to 1.1 s, `stun` on the drive. The car slides, spins or rolls back until they catch it, whatever way it points.

| Angle, at 100 km/h | What happens |
| --- | --- |
| 5 to 15° | The car scrapes, turns parallel and keeps 90% of its speed. The driver can steer away. |
| 30° | It bounces off at about 70 km/h, the tail swings out and it crosses the road. |
| 45° | It leaves at 45 km/h, broadside. |
| 60° and more | It stops and rolls back a metre or two. |

The chase camera looks for walls between it and the car, and moves in front of them.

[wall-effects.ts](../../src/game/wall-effects.ts) follows a contact for as long as it lasts. The front end of the flank draws a line on the wall with the paint of the car and gouged plaster, and the line goes on over the joints of a low wall. It ends when the car has been off the wall for 0.12 s. The part of the flank that has lain against the wall is scratched from end to end, and again, deeper, after 1, 6, 20 and 50 m. Sparks grow with the square of the speed along the wall, and dust and grinding with the speed, so a car that rubs at walking pace only murmurs. A tap leaves nothing.

[wall-marks.ts](../../src/game/wall-marks.ts) holds all the lines in one mesh of 1,600 pieces of half a metre, 6 mm off the drawn face. A full mesh overwrites its oldest piece. The marks stay for the rest of the run.

### What a blow does to a wall

The outcome is drawn like that of a bollard, from the table of the kind. The speeds are those into the wall.

| Outcome | Speed | What happens |
| --- | --- | --- |
| `scuff` | below 20 km/h | A smear of paint. A tap leaves nothing. |
| `chip` | 20 to 60 km/h | The plaster comes off and the brick shows. |
| `crack` | 60 to 120 km/h | A larger patch, with cracks that run out from it, and bricks and slabs on the pavement. |
| `breach` | from 120 km/h | A hole. Bricks burst out, more follow for 1.3 s, a heap grows below and the dust hangs for a few seconds. |
| `embed` (rare) | from 120 km/h and straight in, 1 in 10 | The nose goes 0.8 m into the hole and stays there. At any other angle it is a `breach`. |
| `cornice` (rare) | from 120 km/h, 1 in 10 | A hole, and 0.6 to 1 s later a piece of the roof edge falls, two times in three on the car. |

The scars are quads with a shader that breaks plaster along a ragged edge and brick along its bond, 60 at most. Up to 10 holes have a rim of broken bricks and a heap. Full sets reuse the oldest one. The damage changes nothing about the wall as an obstacle.

The piece of cornice is a loose obstacle of kind `masonry`. It aims at where the car is when it lets go. On the car it counts as a contact with the roof, pushes the springs down and slides off to one side. A wall lower than 2.6 m has none.

### Low walls and hedges

A parapet holds and turns the car like a house, but it ends below the bonnet, so a car in the air passes over it.

| Outcome | Speed | What happens |
| --- | --- | --- |
| `scuff`, `chip` | below 60 km/h | As on a wall. |
| `chunk` | from 60 km/h | One to three metres of it break off, and a stub remains. The stub still stops the car. |
| `vault` (rare) | from 120 km/h and straight in, 1 in 9 | The top breaks off, and the car goes over with 55% of its speed and lands beyond or below. `over` on the drive names the wall that it ignores until it lands. |

A hedge never enters the sweep. Each tick `brush` looks for blocks under the outline of the car. A block goes to `gone`, and takes 5% of the speed and 0.3 m/s, but never leaves the car slower than 1.5 m/s. Straight across that costs about a quarter of the speed. Along the hedge the drag lasts. There is no contact record and no blow.

The map draws a low wall in lengths of about a metre and a hedge in its blocks. Each [barrier](../../src/editor/corridor-profile.ts) knows where they lie in the mesh. `createBreakage` in [walls.ts](../../src/game/walls.ts) folds the corners of a broken one into a point, and puts them back for the next run. Stubs, rubble and trampled leaves are instances, 24 and 160 at most.

### Square on

From 55 km/h a wall that stops the car throws its other end up. `topple` sets how fast the car pitches, and `rearUp` hands it to the [box of the flights](#off-its-wheels), so the ground and the wall do the rest. It gets its wheels back once the end has come down.

| Speed | What happens |
| --- | --- |
| 45 km/h | The nose dips and the car rolls back a little. |
| 60 to 120 km/h | The tail rises 11 to 25° and drops, and the car ends a metre or two from the wall. |
| from 120 km/h | Of ten wrecks, about three throw the tail up to 25 to 50°, two and a half spin away, two and a half stand on the nose at 50 to 75° and fall back on the wheels, and two turn half round up there and fall on the roof. |

`fallOver` brings a car down that stood on one end. It falls the way it leans, within about two seconds even with a kerb below it, and it comes to rest on its wheels, its roof or its side, never on an edge.

In reverse the nose goes up the same way, without the rare endings. While an end is up, the chase camera moves round to show the flank.

A car that is stuck has `pinned` above 0. The driving model then only runs the engine, the steering and the springs. The driven wheels spin and take it nowhere, and the revs stay below the limiter, so being stuck never breaks the engine. A restart frees it, and so does **Free the car** in the lab.

## Signs, lamps and trees

[posts.ts](../../src/game/posts.ts) makes everything upright near the track solid when the game loads. [standing.ts](../../src/editor/standing.ts) reads the exported files and holds the rules by which a corridor replaces what they draw. The map uses the same rules, so nothing that is drawn is missing and nothing solid is invisible.

| What | Kind | Source | Solid |
| --- | --- | --- | --- |
| Signs on a steel tube | `sign` | `signs` of the corridors | 20 |
| Cast-iron lanterns, 4.3 m | `lamppost` | `streetLights` of the corridors | 22 |
| Roundabout lights, 6.3 m, one with a sign on it | `tallLamp` | `islandLights` of the Nacedero corridor | 3 |
| Road lights, 5.6 m | `tallLamp` | [Exported objects](../../public/map-details/index.json) | 56 |
| The flagpole and its block | `mast`, `plinth` | `flagRoundabout` | 2 |
| Trees from 5 m | `tree` | [Tree tiles](../../public/trees/index.json) 377, corridors 61 | 438 |
| Trees below 5 m, and the four shrubs on the roundabout | `youngTree` | Tree tiles 155, corridors 47, shrubs 4 | 206 |

The corridors are solid as a whole, and the exported tiles within 80 m of the centreline. The radius of a trunk follows the drawn one, 7 to 42 cm. Three signs of the survey at the palace junction lie just inside the traced edge of the asphalt. The map used to leave them out. `besideAsphalt` now stands them 40 cm beside the road.

The corridors draw their posts as models. Exported lamps and trees are instances among hundreds. When something touches one, `lift` in [map.ts](../../src/editor/map.ts) takes it out of the instances and draws a model of its own in the same place, also after its tile has been unloaded and loaded again.

A trunk is as hard as a wall, but the car turns about it.

| Where it hits the nose, at 80 to 90 km/h | What happens |
| --- | --- |
| Up to 0.3 m from the middle | The car stops and its tail goes up, [as at a wall](#square-on). |
| 0.3 to 0.6 m | The nose stays and the tail comes round, by 55 to 90°. |
| 0.6 to 0.74 m | The nose hooks on it. The car stops at 25 to 40° to its way. |
| From 0.75 m to the corner | The metal folds back. `foldCorner` turns the blow to the side, and the car slips past with 20 to 70% of its speed, the less broadside the less of the post stood in its way. |
| The flank | It scrapes past. |

### Signs

| Outcome | Speed | What happens |
| --- | --- | --- |
| `hold` | a tap | The tube quivers and the plate rattles. |
| `lean` | 6 to 30 km/h | It stops the car and leans by 9 to 36° for good. A car that keeps pushing, or comes again, folds it. |
| `fold` | from 30 km/h, 4 in 11 | It lies flat at its foot, and the car goes over it. |
| `tear` | from 30 km/h, 5 in 11 | The bumper sweeps its foot away. The top comes back over the car, and the pole cartwheels off. |
| `shear` (rare) | from 60 km/h, 1 in 11 | The pole folds, and the plate sails on ahead of the car like a disc. |
| `hook` (rare) | from 40 km/h, 1 in 11 | The pole goes under the car and drags behind it for 2.6 to 4.2 s, sparking. |

Whatever it does above 30 km/h takes about 4% of the speed, and hardly rocks the car. The blow marks the bumper, the pole scratches the bonnet, and one that comes back over the car scratches the roof as well.

### Lamps

The [example of the vision](../vision.md#the-lamppost-example), with its speeds filled in. They are those into the pole, so a corner or a brush counts for less.

| Outcome | Speed | What happens |
| --- | --- | --- |
| `hold` | below 20 km/h | The pole shakes, the lantern blinks and drops a few sparks. |
| `lean` | 20 to 80 km/h | It stops the car like a wall, tail up from 55 km/h, and leans by 2.5 to 9°, the road lights up to 11°. The lantern keeps flickering, and after a hard blow it dies. |
| `tear` | from 80 km/h, 9 in 10 | It comes out with 320 kg to push away, 260 for a road light, which takes about 20% of the speed. It turns over its foot and falls across the road, on the verge or on the car. |
| `drop` (rare) | from 80 km/h, 1 in 10 | The pole stands and stops the car. The lantern comes loose, and about a second later it falls on the car. |

A corner of the car folds back further round a lamp than round a trunk (`glance`), so it turns the car aside and lets it go on. The flagpole and its block hold at any speed.

`letFall` hangs a piece over the car and lets it go later. The cornice of a house uses it as well.

### Trees

| Outcome of a grown tree | Speed | What happens |
| --- | --- | --- |
| `hold` | below 20 km/h | The tree shudders and drops a few leaves. |
| `strip` | 20 to 60 km/h | The bark comes off at the height of the bumper and shows pale wood, which stays. A brush strips a long piece. |
| `break` | from 60 km/h | A branch comes down beside the car as well. |
| `limb` (rare) | from 120 km/h, 1 in 8 | A big one comes down on the car. |

| Outcome of a young tree | Speed | What happens |
| --- | --- | --- |
| `lean` | 6 to 50 km/h | It stops the car and leans by 5 to 17°. |
| `tear` | from 50 km/h, 5 in 9 | It comes out with its roots and falls. |
| `snap` | from 50 km/h, 4 in 9 | It breaks at the bumper and leaves a splintered stump. |
| `carry` (rare) | from 100 km/h, 1 in 10 | It lies down across the bonnet and rides along for 1.5 to 2.6 s. |

A young tree takes about 15% of the speed. A grown one holds at any speed, and a square blow [throws the tail up](#square-on) with the endings of a wreck. The leaves have the colour of their tree, and the harder the blow, the more of them fall and the longer it goes on. A fallen tree lies on its trunk and its crown and is in the way.

### Posts from the air

A car that flies or rolls meets a post at the height at which it passes, and leaves its paint or strips the bark there. It passes over whatever is lower.

- In the top metre of a lamp it only takes the lantern, which flies on with it, and hardly loses speed. The pole stands. `over` lets the car clear the bare end.
- A sign struck in its upper half folds.
- Nothing hooks on to a car in the air or rides on it. `hook`, `carry` and `drop` become `tear`.
- A trunk stops the car in whatever attitude it is, and it falls down beside it.

### Long things that fall

A pole that comes out is a loose obstacle with a `rod`. [rods.ts](../../src/game/rods.ts) moves it as a stiff rod that tips in one upright plane, `lay`, by the angle `tip`, while the plane turns. Both ends strike the ground, bounce and drag, until it lies on them and slides to a stop. On the way it can come down on the car, which `comeAcross` records as a contact with the roof. Lying, it is an obstacle of its own kind, as thick as `falls` in the table says. A `ride` ties it to the car for a while.

[post-effects.ts](../../src/game/post-effects.ts) draws all of this for signs, lamps and trees.

## The contact record

Every touch adds a `Contact` to `contacts` on the drive, up to the last 200. Contacts with the same obstacle within 0.3 s extend the same record, unless they hit at 20 km/h or more, or a tap turns into something harder.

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
| `faceX`, `faceZ`, `x`, `z` | The way out of the obstacle and the place where the car touches it now, on the map. |
| `rubbed`, `pressed` | How far the car has rubbed along it, in metres, and what that took from its speed, in m/s. |
| `spanFrom`, `spanTo` | The part of the flank that has lain against it, in metres ahead of the centre. |
| `outcome`, `seed` | What the obstacle did, and the number behind every fixed detail of the contact. |

| Tier | Closing speed |
| --- | --- |
| `tap` | below 6 km/h, while the car slides along the obstacle at less than 15 km/h |
| `scrape` | below 20 km/h |
| `hit` | 20 to 60 km/h |
| `crash` | 60 to 120 km/h |
| `wreck` | from 120 km/h |

The closing speed is the speed along the contact normal, including the turn of the car. A car that brushes a stone at 200 km/h can close at 5 km/h, and that is a scrape. A tap leaves no mark on either side. `tapSpeed` and `tapSlide` hold its limits.

## Kinds and outcomes

`kinds` holds one row for each kind of obstacle: its mass, its restitution and its outcomes, each with a fixed bit, a range of closing speeds and a weight. Adding a kind means adding a row and its shows.

The outcome comes from generator `srb-crash-1`. Its state is `crashRng` on the drive, apart from the `rng` of the engine failures, so neither changes the numbers of the other. `crashPlan` forces an outcome once, for the lab and the tests.

| Outcome | Closing speed | What happens |
| --- | --- | --- |
| `hold` | below 20 km/h | The bollard does not move. |
| `lean` | 20 to 40 km/h | It holds, but stays 8 to 25° crooked, away from the blow, over cracked ground. |
| `tear` | from 40 km/h | It comes out in one piece, flies to the side it was hit on, bounces and rolls. A pit with broken paving remains. |
| `launch` (rare) | from 120 km/h, 1 in 10 | It climbs 7 to 9 m, spinning, and lands on the road 10 to 13 m ahead of the car. |
| `overhead` (rare) | from 120 km/h, 1 in 10 | It passes over the roof, even while the car vaults, and lands about 4 m behind the car, in front of the camera. |
| `nudge` | any, on a loose bollard | It is knocked along. |

A bollard that already leans draws as if the blow were 40% faster, so 29 km/h tears it out. That never opens the rare outcomes.

## Loose obstacles

A torn-out bollard moves to `loose` on the drive, and its id goes to `gone`, so its old place is free. `stepLoose` moves it on the tick: gravity, bounces that keep 32% of the fall and 70% of the way, then rolling until it stops. It stays there for the rest of the run, at no further cost, until something knocks it again. Obstacles that still stand, and other loose bodies, stop it: `block` walks its way in steps of 12 cm and looks only at the grid cells around it. It gives back 35% of the blow, two loose ones share it, and a rare flight that hits something falls from there. `knocks` and `clout` tell the presentation, which answers with a knock, dust and chips. After the finish the client keeps calling `stepLoose`, so a bollard in the air still comes down.

A loose bollard is an obstacle of kind `looseBollard` with a collider that lies across its way. The car sweeps against its motion too. For a moment after each blow the car cannot touch it, so that one hit does not count several times.

A rare flight has to land in view at any speed. Until 0.3 s before it lands, it aims at a spot that keeps its distance from the car.

## What is shown

[crash-effects.ts](../../src/game/crash-effects.ts) watches the drive for new contacts and moves the models. It never writes the drive. [ground-scars.ts](../../src/game/ground-scars.ts) holds up to 40 pits and 40 cracks in two draw calls. `reset()` puts every model back in its place for the next drive. The shadow map of the world is drawn once, so it cannot follow a bollard in flight. [fall-shadows.ts](../../src/game/fall-shadows.ts) puts a soft spot under it instead, longer or shorter with its tumbling and fainter the higher it flies, in one draw call. The shadow map is drawn again where it stops.

### Sound, camera and dust

`impacts` in the same file has one row for each tier. The camera amounts below are those of a head-on blow. A blow on a flank pushes less, slides the picture sideways and rolls it. A tap and a scrape scale with their speed. Reduced motion turns the camera moves off, as in the rest of the game.

| Tier | Sound | Shake | Push, roll | Puffs, chips, sparks |
| --- | --- | --- | --- | --- |
| `tap` | A soft knock. | 0.2 | none | 3, 0, 0 |
| `scrape` | A dull stone knock and a short grate. | 0.42 | none | 18, 4, 20 |
| `hit` | A louder knock, a crack and a little sheet metal. | 0.72 | 0.5 m, none | 20, 6, 20 |
| `crash` | The same, harder, with a heavy thud. | 1 | 1 m, 0.05 rad | 24, 9, 24 |
| `wreck` | All of it over a low boom. | 1.25 | 1.4 m, 0.09 rad | 30, 15, 32 |

The body hides a blow on the front from the chase camera. Most of that dust therefore squirts out to both sides and keeps 72% of the speed of the car, so it rolls past the flanks. The sparks shoot out to both sides for the same reason. A bollard that comes out gets the row of a `crash` even when the blow was only a `hit`, because `showOf` looks at the outcome too. A pit throws up dark soil, clods and paving shards, which pass the camera. Each landing thuds, shakes and raises dust by the force of the fall and its distance. The rare flights tilt the camera up and draw it back.

The pieces are [stone parts](../../src/game/stone-parts.ts): granite chips, paving shards and clods. They share the [debris pool](../../src/game/debris.ts) with the engine parts and strike no sparks when they bounce. The grating lasts while the body rubs along a stone and stops when the drive stops ticking.

## What it does to the car

The driving model keeps a speed, a heading, a turn rate and an angle of slip. The contact turns them into a velocity, applies an impulse at the contact point and turns them back.

- The car counts as 1,000 kg. An obstacle that holds gives back 20% of the closing speed. Below 2 km/h it gives back nothing, so a car that leans on a stone lies still.
- A bollard that comes out counts as 150 kg. It takes about 12% of the closing speed at 40 km/h and 6% from 160 km/h, because a harder blow throws it off the bumper sooner. Its turning kick is 2.6 times what the lever gives, or the tyres would hide it.
- The lever of the contact point turns the car, up to 6 rad/s. Rubbing along the obstacle takes up to 18% of the impulse.
- The body rocks on its springs, below. The tyres lose part of their hold for a tenth of a second, and the driving model then gathers the car.
- The speed after a contact is never above the speed before it.

### How the body rocks

`shake` in [suspension.ts](../../src/game/suspension.ts) takes the closing speed, the normal and the place of a contact, and nothing about what was hit. A new kind of obstacle gets the reaction for free.

- The blow turns into a turn rate, `0.175 × (1 − e^(−closing / 25 m/s))` times 21 for pitch and 27 for roll. It reaches the body over 25 ms, not in one tick. The share of a hard blow shrinks, because a wheel in the air no longer holds the body back.
- A blow on an end dips that end and lifts the other. A blow on a flank lifts the struck side. A blow off the centre does a little of both.
- For up to 1.5 s the dampers keep as little as 18% of their force, so that the body swings back once or twice before it rests. Meanwhile the tyres lean it less.
- Past 0.17 rad from the slope of the ground the body stops leaning further. Without that, a crest would double the swing. Meeting a kerb brings the dampers back.

| Closing speed | Front or rear, pitch | Flank, roll and the swing back |
| --- | --- | --- |
| 4 km/h | 0.3° | 0.5° |
| 14 km/h | 1.2° | 1.5°, 0.2° |
| 32 km/h | 2.8° | 3.1°, 0.6° |
| 90 km/h | 6.6°, the other end in the air | 6.4°, 3.9° |
| 150 km/h | 7.5° | 7.6°, 4.3° |
| 220 km/h | 7.9° | 7.9°, 4.7° |

These are peaks on level ground. On the map the slope adds to them. A car that is knocked sideways over a kerb at 60 km/h leans about as far as on level ground and stays on it.

A blow that throws the car up does not rock it. See below.

## Off its wheels

[chassis.ts](../../src/game/chassis.ts) is the car as a rigid box. It is made to look right from the chase camera, and it leaves out whatever does not show. The drive has two regimes, and `flight.flying` says which one is in charge.

| | On its wheels | Off its wheels |
| --- | --- | --- |
| Moves the car | The [driving model](../../src/game/dynamics.ts) and the springs. | The box: speed, attitude as a quaternion and spin in three dimensions. |
| The pedals | Drive it. | Reach the engine and the driven wheels. They never change the path. |
| Obstacles | `collide`, seen from above. | `fly`, against the box and the four wheels in three dimensions. |

Both regimes keep the speed in the same three numbers, `vx`, `verticalSpeed` and `vz`, and the box writes `point`, `bodyY`, `heading`, `pitch` and `roll` after every tick. `toWorld` and `toWay` turn a place on the car into one in the world, whoever is in charge.

### Taking off

- A bollard that comes out under the nose or the tail throws that end up. `liftOf` gives the climb of the whole car: nothing at 40 km/h, 0.6 m/s at 50, 2.4 at 90 and 3.8 at 150. A car that already climbs gets less from the next one, so a row adds up without end. `lift` in the row of the kind scales it.
- The struck end leaves first, with up to 1.7 rad/s. A blow under a corner also rolls the car away from that corner, a lot more from 184 km/h.
- `takeOff` hands the car over from a climb of 1 m/s. A smaller one goes to the springs.
- A crest or a kerb that throws the car 35 cm clear of the ground also hands it over, once it still climbs at 2 m/s or hangs at more than 23°. Smaller jumps stay with the springs, and so does every flight of an [engine failure](engine-failures.md).

### Flying and landing

Gravity is 9.2 m/s², a little less than on Earth, so that the eye can follow the flight. The angular momentum is kept. A slow rise of the nose dies away, so a vault peaks at 20 to 30° and comes down on its rear wheels first. The wheels hang at the end of their travel.

The ground holds 20 points: the lowest point of each tyre, the bumpers, the belt line, the sills and the edges of the roof. Each touch is an impulse. A tyre rolls forwards and holds on sideways, at 1.5 times its load. Sheet metal slides at 0.58 and gives back 16%. Every blow swallows spin and speed, and none throws the car back up faster than about 2.2 m/s, because a car that bounces like a ball looks light. Nothing on the ground may add energy.

`landed` gives the car back when a wheel comes down on the ground, the nose is within 30° and the sides within 24° of it, the spin is slow, and the car does not travel sideways faster than 36 m/s. The springs take the fall in the same tick, with weak dampers for a moment, so the car sinks in and rebounds. Otherwise the box goes on until it lies still. A car at rest off its wheels sleeps in the box and cannot drive.

### Rolling over

A rollover needs a cause, and the sideways speed decides how far it goes.

| Cause | When |
| --- | --- |
| A kerb | Two wheels slide into it faster than 13 m/s across its edge. |
| Soft ground | Both leading wheels plough sideways through grass or gravel faster than 25 m/s, for 4 to 9 m. |
| A blow on a flank | A bollard hits the side at 137 to 205 km/h or more. From about 130 the blow alone can do it. |
| A blow under a corner | A bollard hits a corner at 155 to 215 km/h or more. |
| A landing | The car comes down sideways, or on an edge. |

`trip` stops the wheels at their height while the body goes on. That is a barrel roll once the car slides faster than 22 to 37 m/s, and otherwise the box finds out by itself whether it goes over.

The car does not roll easily. Up to 130 km/h, a bollard that it hits from the air lifts it and hardly tips it, and a car that comes down more or less upright straightens out, so that its wheels take the fall. `steadiness` fades both out until 185 km/h.

`perform` starts one of the `stunts`: a barrel roll of one to four turns, end over end, or a corkscrew. The speed limits the turns. The spin builds up over 0.3 s, `guide` keeps a roll going until its turns are done, and the car then comes down on its wheels, its roof or a side. A square blow above 205 km/h throws the car end over end in 14% of cases, and one on a corner above 190 km/h turns it like a corkscrew in 22%. The hash of the seed draws these, so the same drive always ends the same way. Rest on its side and rest on its roof exist for the lab, and `flight.plan` forces any of them once.

Two results are rare. The `hero` rolls once in the air, turns its nose into its way, lands on its wheels and drives on. It takes a blow under a corner above 175 km/h, in 7% of cases, or a slide into a kerb between 19 m/s and the speed of a barrel roll, in 10%. A car that comes to a stop on its side balances there in 35% of cases: `balance` rocks it for 2.2 s, a little further each time, and it falls back on its wheels or over on its roof.

The [failures of the engine](engine-failures.md) never see any of this, and a car on its roof keeps its healthy engine.

### Hitting things from the air

`fly` moves the box in steps of 10 cm at most, so nothing slips through at any speed. It finds the point on the box or on a wheel that is nearest to the obstacle, whatever way the car lies. A bollard is 0.64 m high and the body starts 0.18 m above the tyres, so a car whose tyres clear 0.5 m passes over it, unless a hanging wheel or a tail that hangs low catches it. The contact goes into the same list as any other, with `aloft`. Its zone and its height come from the point on the car: a hit from below is on the `floor`, and one on a car upside down on the `roof`.

### Seeing and hearing it

[flight-effects.ts](../../src/game/flight-effects.ts) watches the box. A landing on the wheels thumps, shakes the camera and squirts dust from all four tyres, all scaled with the speed of the fall. A slam of bodywork adds a crack, a clang and sparks. As long as bodywork slides, it sheds sparks and `screech` holds a long tearing sound, louder with the speed. On grass and gravel there are clods instead of sparks, and the screech is a mutter.

The chase camera follows the centre of the car in the air instead of the point under its tyres, so a roll does not swing the picture. It looks along the way of the car, backs off by 1.3 m and by another 0.55 m for each metre of altitude, and rises 0.3 m for each. After the landing it comes back in over a second or so. The horizon stays level, but for the shake.

A car that crosses the finish in the air keeps flying, and `coastOut` brakes it to a stop once it is down. Its time does not change.

## Marks on the car

This section is about the paint. Dents and the rest are on the [car damage](car-damage.md) page.

Every contact from a scrape up scratches the car where it happened. `scratchOf` turns a contact into a mark on the outline: its place, its height, how far it runs and how deep it goes. A lasting contact adds to its line as the stone slides along the car. The stone keeps up to three smears of paint.

| Tier | Height of the mark | What shows |
| --- | --- | --- |
| `scrape` | 0.17 m | A few lines of primer and metal. |
| `hit` | 0.3 m | More lines, and wider. |
| `crash` | 0.48 m | Most of the paint is gone. |
| `wreck` | 0.58 m | The same over a larger area. |

A contact from the air leaves a patch on the side that it touched, the roof included. `grazeOf` lays its lines along the way the stone went. A blow on the glass marks the panel under it, because the glass keeps no scratches. The floor shows none.

The road scratches too. Each slam of bodywork leaves a patch on the panels that meet at that corner, and a slide adds one every half metre, with the lines along the slide. On its roof the car rubs the paint off the whole top, a little less than from a hard blow. `chafe` does this from what the box reports, so the simulation knows nothing about paint.

[car-paintwork.ts](../../src/car-paintwork.ts) draws the marks on the vertex colours of the body. The colour that shows is the paint, which scratches replace for good, darkened by the soot of an engine failure. `restore()` cleans the soot only, and `polish()` gives the paint back at the start of a new drive.

The driven car has its lower outside, between 0.14 and 0.78 m, cut into triangles of up to 7 cm by 3.5 cm. The roof, the bonnet and the wing at the back are cut a little coarser. That adds about 50,000 triangles and no draw call. The parked car does without them.

## Crash lab

The **Crashes** section of the [lab](engine-failures.md#failure-lab) places the car about 60 m before the first bollard, and has one button for each zone and tier and one for each rare outcome. A button plants a real bollard next to the car and sets the car in motion towards it, so the hit goes through the same code as any other. **Go to a sign** and four more bring the car to the nearest of each kind of post, and **Hit a** chooses what the buttons plant. **Go to a wall**, **Go to the bridge parapet** and **Go to a hedge** put the car in front of one, and a table drives it into the wall at 5 to 90° and 30 to 160 km/h. Three buttons drive through a row of six bollards at 90, 150 and 220 km/h, two slide it sideways into a kerb at 70 and 100, seven force a named stunt, and **Put the car back on its wheels** does that where it lies. **Free the car** pulls it out of a wall. The readout says whether the car stands on its wheels, how high it is and how it leans. A checkbox draws the colliders and the last contact, and the readout describes that contact. The lab exists only in the development server.

### Lab tour

Every thing that was built and the button that shows it, all in **Crashes**. **Hit a** applies to the grid of zones and speeds, and **Last crash** with an angle plays any of them again.

| What to see | Button |
| --- | --- |
| Marks, dents, sound and camera by speed and place | A cell of the zone and speed grid, with **Hit a** set to a bollard |
| A bollard that flies high, or over the roof | **Rare: launch**, **Rare: overhead** |
| Grass, gravel and stone | **Go to grass** and the others, and then drive |
| Kerbs | **Face a kerb**, **Kerb at 15°** |
| The vault and the flight | **Six bollards at 90**, **150**, **220** |
| Rollovers and stunts | **Side trip on a kerb**, and the seven stunts next to it |
| Scraping along a wall | The wall table, 5 to 30° |
| Plaster, cracks and holes, and the tail that goes up | The wall table, 90° at 30 to 160 |
| A cornice that falls, a car stuck in a wall | **Wall: cornice**, **Wall: embed**, and **Free the car** |
| Low walls and hedges | **Parapet at 30°**, **Parapet: chunk**, **Parapet: vault**, **Through a hedge**, **Along a hedge** |
| Signs, lamps and trees by speed | **Hit a** with the kind, then the front cells at 32, 90 and 150 |
| Their rare outcomes | **sign: shear**, **sign: hook**, **lamppost: drop**, **big tree: limb**, **young tree: carry** |
| Each kind of damage to the car | **Damage at the** with a zone, then the name of the damage, and **Repair body** |
| How the car drives with it | The same with **flatTyre**, **bentWheel**, **bentSteering**, **wingJam**, **lostWheel** or **radiator**, and then drive |
| The endings of a wreck | **Wreck the car here** with a way of lying, then **Draw an ending** or its name |
| The set pieces | **wrapAround**, **buried**, **roofSpin**, **teeterOver**, **splay** |
| Fire and explosions | **bonnetFire**, **fuelFire**, **lateBlast**, **rollingFire**, and **blowUp** with **at the next crash** and a wall at 90° and 160 |
| The director | **Crash director** and **Slow motion**, then the front cell at 150 with a big tree, and **Last crash** with each angle |
| What the driver does | **driver thrown ahead** and the other 17, and **Put the driver back** |
| Combos | **Combo: bowling** and the other eleven |
| Small touches | **Touch: birds** and the other five |
| What the simulation thinks | **Show colliders and the last contact**, and the readout |
