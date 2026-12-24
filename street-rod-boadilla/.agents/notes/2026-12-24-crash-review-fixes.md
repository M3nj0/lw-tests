# Fix what the review of the first crashes found

The review of the solid bollards left three points. Fable listed them and Opus fixed them.

- A bollard torn out between 40 and 60 km/h had the camera of a mere hit. The show now follows the outcome too, so whatever comes out of the ground gets the show of a crash. Its tier, its marks and its physics stay those of a hit.
- A scrape on the nose hardly showed from behind the car. Its sparks and dust now leave sideways, past both flanks, and the body dips with the blow.
- A bollard in flight had no shadow and passed through the others. It now drags a [soft spot](../../src/game/fall-shadows.ts) along the ground, and [`block`](../../src/game/collision.ts) stops it at what stands or lies in its way.

A bollard that still stands does not lean when a flying one hits it.

The [collision suite](../../tests/game-collision.test.mjs) covered the stops, the shared blow, the shadow, the sparks and the show. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes** and press **front** in the columns **scrape** and **crash**. The maintainer's review remained pending.
