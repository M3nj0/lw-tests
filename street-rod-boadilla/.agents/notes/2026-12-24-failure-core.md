# Draw engine failures from a seeded catalogue

A broken engine used to switch off, always in the same way. The maintainer asked for different outcomes, chosen by how hard the engine was abused. Fable designed the model and Opus implemented it.

The [failure model](../../src/game/failure.ts) measured the severity of the cause and drew outcomes with a generator that belongs to the drive. The first two outcomes landed: `puff`, a soft thump with balls of black smoke, and `backfireBlast`, a bang with long flames, sparks, smoke rings and glowing pipes. The [failure lab](../../src/game/dev/failure-lab.ts) let the maintainer trigger them from the development server. The [architecture page](../../docs/architecture/engine-failures.md) recorded the contract and the full catalogue.

The implementation departed from the design in these points.

- Smoke colours were darker, as with the exhausts, so that black smoke looked black under the map's light.
- Triggering an outcome from the lab on a dead engine repaired it first, so the same outcome could play again.
- The lab let key releases through to the game. A pedal held while clicking the lab could otherwise stick.
- The severity of a real 220 km/h shift into first came out just under 1, because the car slows a little before the clutch bites.

The maintainer then set a general rule for the extreme failures: any gear that forces more than twice the maximum revs causes one. The fifth-to-first shift at 220 km/h was only his example. A second commit applied the rule at 15,400 RPM, and the severity below that limit stayed under the extreme tier.

The [failure suite](../../tests/game-failure.test.mjs) covered severity, the generator, the draw and both shows. All 158 tests, the type check and the game production build passed. `grep -rl "srb-failure-lab" dist-game` printed nothing. A stepped run in Chromium with software WebGL showed both outcomes from the chase camera, triggered from the lab and by real abuse. It also covered an armed failure, a repair followed by a second failure, and a new drive with a new seed. Draw calls stayed at 873 during `backfireBlast`.

Frame time on a GPU, the sound by ear, the design review and the maintainer's visual review remained pending.
