# Throw the car up and let it fly

After the first review of the bollards the maintainer missed punch upwards: he took six or seven with him at speed and expected them to lift the car. He asked for a fast and simple engine for the chassis and its flight that looks natural, as in a film. Fable designed it and Opus implemented it.

The new [chassis module](../../src/game/chassis.ts) is a rigid box that takes over from the springs when the car leaves the ground, and gives it back when it lands on its wheels. A bollard that comes out from under an end throws that end up. The [collisions page](../../docs/architecture/collisions.md#off-its-wheels) has the numbers.

Three things came from watching sequences of frames. The first version gave the car back while its wheels were still leaving the ground, so a vault never left the springs. Sheet metal that bounced freely rolled the car ten times and threw it 8 m up, so every blow now swallows spin and the way back up is capped. The rear wheel of a vaulting car climbed the next bollard like a ramp, and that is capped too.

The checks of the rocking body in the [collision suite](../../tests/game-collision.test.mjs) now switch the upward throw off, because from 60 km/h a bollard no longer makes the nose dive. The rare flight over the roof lasts 0.4 s longer, to clear a car that rises. No test of the driving model changed. The [chassis suite](../../tests/game-chassis.test.mjs) is new.

To see it, press F2, open **Crashes** and press **Six bollards at 150**. The maintainer's review remained pending.
