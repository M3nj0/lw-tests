# Rock the body with every blow, and let a tap leave no mark

The maintainer asked for small bumps that do no harm, and for the car to shake in a way that looks natural. Fable designed it and Opus implemented it.

A contact now throws the body about on its springs through [`shake`](../../src/game/suspension.ts). The nose dives into what it hits, the tail lifts, and a blow on a flank lifts that side. The dampers let go for a moment, so the body swings back before it rests.

The first version looked right on level ground and wrong on the map. Over the crest before the palace a wreck pitched the car by 18° and held its tail in the air for 0.6 s. Nothing but its weight holds a lifted end. The body now stops leaning further at about 10° from the slope of the ground.

A contact below 6 km/h is a new tier, `tap`: a soft knock, a breath of dust, a small rock and no mark on either side. A brush that slides faster than 15 km/h still scratches, however softly it presses.

The [collision suite](../../tests/game-collision.test.mjs) covered it. Its list of tiers gained the tap, and the checks for marks now start at the scrape. No test of the driving model changed.

To see it, press F2, open **Crashes** and compare the columns **tap**, **hit** and **wreck** for the front and the right side. The maintainer's review remained pending.
