# Make every explosion boom and shake

The maintainer asked for a more spectacular sound in every explosion, always with a camera shake. Opus designed and implemented the correction.

The [sound](../../src/game/sound.ts) gained a layered boom that ducks the engine and the tyres. The [failure effects](../../src/game/failure-effects.ts) sent every explosion through one function that plays it and shakes the [chase camera](../../src/game/chase.ts), at full strength even in a mild failure. The shake became faster and stronger and also turned the lens. The soft puff and the leaking gasket stayed as they were.

A test checked that every failure except those two booms and shakes. [FX-01](../investigations/fx-01.md) records the measured levels and the movement on screen. All tests, the type check and the game production build passed.

The maintainer still had to judge the sound by ear.
