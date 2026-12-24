# Vision

Read this before designing or implementing anything in the game. It records what the maintainer wants the project to become. [Working with the maintainer](../DEVELOPMENT.md#working-with-the-maintainer) covers how changes are delivered and reviewed.

## What the project is for

The project is a before-and-after showcase of what Fable can do on video game work. The method is to research existing techniques online, then push the results to the limit while balancing performance and visual impact.

Fable designs the work, writes the tickets and reviews. Opus develops and implements. This keeps Fable's context for the finer details. See the [division of roles](../DEVELOPMENT.md#design-implementation-and-review).

## Milestone: crashes and explosions

**Status:** the game has no collision detection yet, and the car drives through every object. This milestone is recorded ahead of the work. Crash work starts when the maintainer asks for it.

The maintainer asked for the following.

- The game must be remembered for its crashes and explosions. They must be spectacular, memorable and surprising.
- The only way to achieve this is a considerable stock of effects and animations that appear at random, giving the feeling that something new will always happen.
- The most spectacular ones must occur at a different frequency from the everyday ones, normally tied to spectacular situations.
- Every crash or explosion always harms both sides: the one that hits and the one that is hit. A crash into a building must leave a mark on it at the very least.
- Look for the scenes in Hollywood, because film-makers do this well.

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

The structure, the outcomes and the 1 in 10 come from the maintainer. The speeds are undecided.

## Guidance for implementers

The designing agent derived these points from the request. The maintainer can overrule any of them.

- Give each kind of object a catalogue of outcomes. Each entry has its conditions (impact speed range, point of impact and situation), a weight and an effect. Adding a variant then means adding an entry.
- Pair the outcomes for both sides of each crash, so the car and the object it hits each show the consequences.
- Vary at two levels: which outcome plays, and continuous parameters inside it such as the shake amplitude.
- Give the showpiece outcomes their own weight and a qualifying situation, as the 1 in 10 does.
- Treat a random choice that changes what happens to the car as part of the simulation. The [replay proposal](architecture/drive-replays.md), still awaiting review, asks for a versioned generator with recorded state. A saved drive could then replay the same crash.
- Bound every effect with pooled objects and capped counts, and measure its cost in a named environment. Record film references and technique research in the [investigation journal](../.agents/investigations/README.md).

## Open decisions

These are for the maintainer to settle when crash work starts.

- The impact speeds for every range.
- What explodes, and when.
- Which objects come after the lamppost.
- How a crash affects the run, including after the driver is thrown out.
- Whether purely cosmetic variation must also replay identically.
