# Direct the chase camera during engine failures

The maintainer asked for the camera to shake, move in, rotate or shift on every impact to dramatise the scene. Fable designed it and Opus implemented it.

The [chase camera](../../src/game/chase.ts) gained a director with a shake and seven channels that ease in, hold and release on top of the solved pose. The [failure effects](../../src/game/failure-effects.ts) sent one beat for each of the three existing outcomes, scaled by severity. Reduced motion kept the previous camera.

The design expected a released move to end after five release times. The exponential release needs about ten to fall below its cut-off, so the tests waited for twelve.

The runtime suite compared a directed camera with an undirected one for each channel, the limits, competing beats, the shake, the ground, reduced motion and the start. All 175 tests, the type check and the game production build passed, and the build left the failure lab out. [FX-01](../investigations/fx-01.md) records what each move looked like in stills.

The design review and the maintainer's visual review remained pending.
