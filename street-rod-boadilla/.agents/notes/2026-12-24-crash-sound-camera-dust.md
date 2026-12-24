# Give every blow its sound, camera and dust

The maintainer asked for crashes that differ by what the car hits and how fast. Fable designed it and Opus implemented it.

Each of the four tiers got a row with its sounds, its camera move and its amount of dust, chips and sparks. New voices knock on stone, thud when a piece lands and grate while the body rubs. The pieces that fly are granite chips, paving shards and clods, drawn by the existing debris pool. The two rare flights lift the camera.

In stills, a blow on the front showed nothing, because the car hid its dust. The dust now squirts out to both sides. It also got warmer and paler, since the first colour disappeared against the paving.

The [collision suite](../../tests/game-collision.test.mjs) covered the effects of each tier, the stone parts, the landings, the rare flights and the end of the grating. The new voices were rendered offline to compare their peaks with the older ones and to check that they die away. Nobody has listened to them yet. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes** and press the **front** row from left to right, then both **Rare** buttons. The maintainer's review of picture and sound remained pending.
