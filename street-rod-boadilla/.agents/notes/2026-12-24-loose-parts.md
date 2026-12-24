# Shake the parts loose

The maintainer asked for a car that loses pieces, some of them left hanging. Fable designed the change and Opus implemented it.

Twelve parts can come loose, hang by one end while the car drives on, and fall off. They lie on the road until the next run. The simulation decides which and when, from the seed of the contact. The look, the swing and the sparks are presentation only.

The doors are cut out of the merged shell when it is built, so there is no new draw call until a part flies away. The first cut ran before the panels were refined and cost 10,000 triangles. Cutting afterwards costs 2,800 and leaves the car just under its limit of 60,000.

The [damage suite](../../tests/game-damage.test.mjs) covers it, and the [car damage](../../docs/architecture/car-damage.md) page describes it. To see it, press F2, open **Crashes** and hit a street lamp with any side at `crash` or `wreck`. The maintainer's review and the sound by ear remained pending.
