# Add twin exhausts with smoke and backfires

The maintainer asked for two exhaust pipes, with smoke and backfires when they suit the engine. The rally hatch gained two chrome tailpipes under the rear bumper, on the parked and the driving car. Fable designed the change and Opus implemented it.

[exhaust.ts](../../src/game/exhaust.ts) read the engine state on every simulation tick and chose the smoke and the backfires. [particles.ts](../../src/game/particles.ts) drew smoke, flames and sparks from one bounded pool in a single draw call. Later engine failures will share that pool. The [vehicle sound](../../src/game/sound.ts) gained a crack and a thump for each backfire. The simulation stayed unchanged.

The implementation departed from the design in these points after checking stills from the chase camera.

- The throttle puff, lugging smoke and soot used darker colours, because the designed shades came out lighter than the asphalt.
- Oil smoke started larger and more opaque so that it showed at speed.
- Particles tested their depth slightly closer to the camera, because the road cut the low flames in a straight line.
- Streaks stretched with the motion seen across the view. Their full speed would have drawn sparks two metres long behind a fast car.
- Lit smoke used the same diffuse scale as the map materials.
- Engaging a gear closed the throttle for a moment. That did not count as lifting off, so a shift gave only its own flame.
- The sun was read after the first map update, which is when the map aims it.

The [effects suite](../../tests/game-effects.test.mjs) covered the pool, the smoke levels, every backfire trigger, the flash limit and the particle budget. All 147 tests and the game production build passed. A stepped run in Chromium with software WebGL showed the pipes, idle haze, throttle puff, lugging smoke, oil smoke, limiter flames, lift-off flames, upshift flames and over-rev flames on Track 1. Returning to the menu emptied the pool.

[FX-01](../investigations/fx-01.md) recorded the research and measurements. Frame time on a GPU, the sound by ear, the design review and the maintainer's visual review remained pending.
