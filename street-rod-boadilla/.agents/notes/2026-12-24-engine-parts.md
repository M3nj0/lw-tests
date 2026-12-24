# Throw recognisable engine parts

After seeing the [opening bonnet](2026-12-24-bonnet-pop.md), the maintainer asked for pistons, connecting rods and the top parts of the engine, such as the carburettor and the air filter, in low poly instead of coloured polygons. Opus designed and implemented the correction.

The new [engine parts](../../src/game/engine-parts.ts) replaced the chunks of the [debris pool](../../src/game/debris.ts), which drew them all in one batch and laid them flat when they came to rest. The opening bonnet and the thrown rod of the [failure effects](../../src/game/failure-effects.ts) used them.

All 197 tests, the type check and the game production build passed. Stepped stills showed each part from close by, and in the air and on the road from the chase camera.

The maintainer's visual review remained pending.
