# Vision

Read this before designing or implementing anything in the game. It records what the maintainer wants the project to become. [Working with the maintainer](../DEVELOPMENT.md#working-with-the-maintainer) covers how changes are delivered and reviewed.

## What the project is for

The project is a before-and-after showcase of what Fable can do on video game work. The method is to research existing techniques online, then push the results to the limit while balancing performance and visual impact.

Fable designs the work, writes the tickets and reviews. Opus develops and implements. This keeps Fable's context for the finer details. See the [division of roles](../DEVELOPMENT.md#design-implementation-and-review).

## People and the story

The game has a story and is being built from the inside out, so it needs people and characters. The maintainer asked for the first one, Pamela, to be the model for all the others: low-poly, but the best it can be. She is an adult in her twenties, blonde with a ponytail and light-blue eyes, dressed in the style of the 1980s with a short skirt and a cropped top. She has marked curves and is attractive, but never sexualised. She is an original character and not the imitation of a real person.

She gives the start with her own jacket as the flag, and the clock starts when she brings it down. The [characters page](architecture/characters.md) explains how she is made.

## Milestone: crashes and explosions

**Status:** in progress. The first part of the milestone is done: [engine failures](#first-part-engine-failures), the one kind of damage the car already had. The second part, [collisions](#second-part-collisions), is built from end to end and waits for the maintainer's review.

Read the [effects playbook](effects-playbook.md) before designing crash effects. The maintainer closed the first part by asking for a record of how it was developed, as the example for the impacts against lampposts, walls and the rest that he will ask for later.

The maintainer asked for the following.

- The game must be remembered for its crashes and explosions. They must be spectacular, memorable and surprising.
- The only way to achieve this is a considerable stock of effects and animations that appear at random, giving the feeling that something new will always happen.
- The most spectacular ones must occur at a different frequency from the everyday ones, normally tied to spectacular situations.
- Every crash or explosion always harms both sides: the one that hits and the one that is hit. A crash into a building must leave a mark on it at the very least.
- Look for the scenes in Hollywood, because film-makers do this well.
- Play with the camera on every impact. Shaking it, moving it in, rotating it or moving it in one direction is valid when it helps to dramatize the scene.
- Do not waste performance, because that counts against the result. For now, do not let GPU cost hold the work back. Concentrate on what can be seen on screen.
- The HUD is crucial and the maintainer looks after it himself. Unless it is a development tool, add no text and no element to the game screen.
- What flies out of a car must be recognisable. Coloured polygons are not accepted: when an engine comes apart, pistons, connecting rods and the top of the engine fly (the carburettor, the air filter), modelled low-poly.
- In every explosion the sound must be spectacular, and every explosion shakes the camera.

### The lamppost example

The maintainer described a crash into a lamppost to show the intent. What happens to the lamppost depends on the impact speed.

| Impact speed | Outcome |
| --- | --- |
| Within a given range | The pole can move and the lamp can throw sparks. The amplitude of the shake varies. |
| Above that range | The pole can be torn out. |
| Above that range, 1 time in 10 | The pole stays in the ground. The lamp comes loose instead and falls onto the car. |

What happens to the car depends on where it hits the lamppost.

| Point of impact | Outcome |
| --- | --- |
| A corner of the car | The impact can simply deflect the car, with a shake. The car keeps a dent at that spot and a broken headlight, and now and then the bulb is left hanging. The bulb may be hard to see from behind, so keep the work on it small. |
| The middle of the car | The impact can throw the driver out through the windscreen. |

The structure, the outcomes and the 1 in 10 come from the maintainer.

**Status:** the lamppost does all of it. It shakes and leans below 80 km/h and comes out above, a figure for the maintainer to judge. [Lamps](architecture/collisions.md#lamps) has the details. The car keeps the dent and the broken headlight, and now and then the lamp hangs on its wire. [Car damage](architecture/car-damage.md) has the details. One time in eight a square blow that ends the race takes the driver out through the windscreen, and he sits up further down the road. [The driver](architecture/driver-events.md) has the details.

### First part: engine failures

With no collisions yet, the maintainer started with what the game already had: the engine breaking from over-revving. Before this work the engine simply switched off.

**Status:** done. The game has the twin exhausts, 16 outcomes (10 normal and 6 rare), 11 combos and 6 small variations.

The maintainer asked for the following.

- Two exhaust pipes on the car, with smoke and backfires when they fit what the engine is doing.
- When the engine blows from over-revving, different plausible things happen, one or more at the same time, from a list of 16: 10 normal and 6 rare.
- Six entries of that list are his:
  - The bonnet opens, and parts, steam and oil fly through the air.
  - The car locks up as if braking and leaves marks on the road, because a piston or the crankshaft seized. Pressing the clutch stops the braking.
  - A Hollywood explosion in the engine lifts the car.
  - Just a "puf", and balls of black smoke from the exhaust.
  - The engine does not break completely. It misfires and runs on 3 or 2 cylinders, with a 50% and an 80% penalty on top speed and power.
  - An explosion under the bonnet throws it into the air and pushes the wheels out to the sides.
- What happens depends on how far the limits were passed.
  - Engaging any gear at more than twice its maximum revs triggers an extreme failure, and the six most extreme outcomes come from there, all the more when the car is going fast. His first example, fifth to first at 220 km/h, is one case of this rule and not the rule itself.
  - How many of the six play: more with speed. Just past twice the maximum revs, one or two. The number rises with the road speed. At 220 km/h into first gear, all six, every time. He chose this over a fixed number and over all six as a rare jackpot.
  - An engine that blows after being held over the limit for a while does something mild: a small explosion, fire from the exhaust, and nothing more.
- More than 16 effects, by combining the ones that make sense together. His words, translated from Spanish: "I think that, to get more effects, some that make sense could be combined, and so have more than 16." And then: "The idea is to maximise the combinations so that they seem more, so that there is that 'How crazy! Did you see what happened this time? Smoke came out of the exhaust and from above!'" He left the choice to the agents while he was away: "You choose and implement."

The designing agent derived the rest. The maintainer can overrule any of it.

- The other ten entries of the list, and which entries are normal and which rare.
- The numbers behind the rule. Twice the maximum revs is 15,400 RPM, twice the limiter's 7700. Below the line no rare outcome ever plays. Above it the count follows a curve between his two points: one or two at 130 km/h into first, two or three at 150, about four at 180, five or six at 200, and all six from 210 km/h. Second gear passes the line at 192 km/h and gives two to four.
- The order in which several rare outcomes play, so each one is seen from the chase camera: the slide, the bonnet and the fire lines at once, then the engine, then the blast that lifts the car, and the fuel tank a second or two later. When all six play every time, the slide's direction, the tank's fuse, the heights, the sides and the one or two normal outcomes that join still differ.
- Which outcomes count as explosions: thirteen of the 16. They share one layered boom in a strength that fits each, and each shakes the camera by at least 0.3 m, however mild the cause. The rare ones boom deeper and longer and shake further. The "puf" stays quiet, as he described it.
- Which engine parts each outcome throws, and how many.
- A camera move chosen for each of the 16 outcomes, switched off under the reduced-motion setting. A shake is never smaller than 0.18 m, because small ones were not noticed on screen.
- Which outcomes can happen together, and that a limping engine can be abused until it fails a second time.
- The eleven combos, in which one outcome sets off, feeds or interrupts another. A combo plays in 85% of the failures that hold its outcomes, the two biggest in 50%, and several can share a failure. They never change which outcomes are drawn.
- One of the combos, the false alarm, hides a failure behind a harmless puff for 2.2 s, one time in ten. He did not ask for a delay.
- Six small variations, up to two per failure, that start from his example of smoke from the exhaust and from above. Nine limiter failures in ten get at least one.

The [engine failure architecture](architecture/engine-failures.md) lists the 16 outcomes, their conditions and weights, the combos, the variations, and what belongs to the simulation.

### Second part: collisions

The maintainer asked for a collision engine that tells very precisely what the car hits, at what height and at what speed, and chooses the animation from that. The bollards of track 1 can be torn out, and lampposts are more serious. Every impact leaves a permanent mark on the car, even a scrape. Pavements and grass must grip differently. The aim is thousands of explosions and endings, built as the engine failures were.

He also ruled that crashes do not combine with the engine failures. The combos of this part are among its own outcomes, and the engine failures are only the example of the method.

These decisions are the designer's defaults. The maintainer may overrule any of them.

- A crash never ends, penalises or scores the run. A car that still moves drives on with its damage. A wrecked one stays in the scene until Escape.
- The damage covers scrapes, dents, broken lights and detached parts, never the cabin. Marks last the whole run and reset on a new drive. The [car damage](architecture/car-damage.md) page describes them.
- Four tiers by closing speed: scrape below 20 km/h, hit below 60, crash below 120 and wreck above.
- The order was bollards, ground surfaces, flight and rollovers, walls and buildings, then signs, lamps and trees, car damage, endings, the driver, and combos last.

**What is real now.** Each has its page, and the [lab tour](architecture/collisions.md#lab-tour) names the button that shows it.

- Everything along the track up to 80 m is solid: bollards, walls, parapets, hedges, signs, lamps and trees. Each has its own outcomes and keeps its marks.
- Grass, gravel, stone and pavement grip, sound and look different.
- The car flies, rolls over, stands on its nose and stays where it falls.
- The car dents, and its lamps, glass, parts, wheels and radiator break, with consequences for how it drives.
- A crash that ends the race is shown by a director in slow motion, from several angles, and has 19 endings that follow one another, fire and explosions among them.
- The driver leaves the wreck in his own way, in 18 events, and sometimes through the windscreen.
- Twelve [combos](architecture/crash-combos.md) and six small touches. The count gives 12.9 million million different results as a product of the catalogues, and 3.4 million stories without the damage and the small details. [How it was counted](architecture/crash-combos.md#how-many-different-crashes) says what those numbers are worth.

**What the maintainer has not confirmed.** The first two rules above, and the following defaults:

- The four tiers and their speeds, and that a touch below 6 km/h leaves no mark.
- Rare things come 1 time in 10, as he set for the lamppost, and the rarest stunts, endings and events of the driver at rates of their own.
- Wheels on grass or gravel pull the car, and sliding sideways into a kerb above about 29 km/h trips it. Both change ordinary driving a little.
- Gravity is a little low in flight, and the named stunts are steered until their turns are complete.
- A jammed wing frees itself or cuts the tyre within 9 s, and a burst radiator stops the engine after 3 to 6 s. This belongs to the crash and is not an engine failure.
- Damage from a hit upwards changes how the car drives.
- Signs give way from 6 km/h. Lamps come out from 80 km/h and young trees from 50. Grown trees and the flagpole never do.
- What is further than 80 m from the track is not solid, and neither are planters, the fountain, flower beds, awnings and Pamela.

The [collisions](architecture/collisions.md) page describes what is built.

## Guidance for implementers

The designing agent derived these points from the request. The maintainer can overrule any of them.

- Give each kind of object a catalogue of outcomes. Each entry has its conditions (impact speed range, point of impact and situation), a weight and an effect. Adding a variant then means adding an entry.
- Pair the outcomes for both sides of each crash, so the car and the object it hits each show the consequences.
- Vary at two levels: which outcome plays, and continuous parameters inside it such as the shake amplitude.
- Give the showpiece outcomes their own weight and a qualifying situation, as the 1 in 10 does.
- Treat a random choice that changes what happens to the car as part of the simulation. The [replay proposal](architecture/drive-replays.md), still awaiting review, asks for a versioned generator with recorded state. A saved drive could then replay the same crash. The engine failures already work this way.
- Bound every effect with pooled objects and capped counts, and measure its cost in a named environment. The maintainer has since asked not to let GPU measurement hold the work back for now, so a count of draw calls and live objects is enough until he says otherwise. Record film references and technique research in the [investigation journal](../.agents/investigations/README.md).
- Give every outcome a camera beat of its own, scaled by how violent the cause was, and keep it out of the simulation. Honor the reduced-motion setting.
- Tell the player what happened through the scene: sound, smoke, parts, the car's behavior and the camera. Never through new HUD text or elements. A flash is drawn in the 3D scene.
- Model debris as things with a name. The player should be able to say what just flew past.
- Judge every effect from the chase camera, which sits behind and above the car. What happens on the bonnet is hidden by the roof unless it rises, leaves the car's outline or ends up on the road behind.

## Open decisions

These are for the maintainer to settle. The [second part](#second-part-collisions) records the defaults for the impact speeds, the order of the objects and the effect of a crash on the run.

- What explodes, and when. The default: an explosion follows 7% of the square crashes above 120 km/h at once, and some of the fires. Buildings and street furniture never explode.
- Whether purely cosmetic variation must also replay identically. The combos and the small variations of an engine failure are chosen from its seed, so they already would. The direction of each spark and puff would not.
