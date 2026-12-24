# Lock the driven wheels when the engine seizes

The maintainer asked for a failure where the car digs in as if braking hard and leaves marks on the road, and where pressing the clutch stops the braking. Fable designed it and Opus implemented it.

The [driving model](../../src/game/dynamics.ts) locked the front wheels while a failed engine stayed in gear with the clutch closed, and cut the steering to 35%. The existing tyre marks and squeal followed without changes. The [failure effects](../../src/game/failure-effects.ts) added the clunk, the sparks, the camera move and the tyre smoke, and the [sound](../../src/game/sound.ts) added a grinding voice.

The smoke departed from the design. Its rate followed the speed, up to 110 puffs per second and wheel instead of a fixed 30, with larger and fainter puffs. The fixed rate left separate dots at 140 km/h.

The suites covered the lock, the clutch, neutral, the steering, the stop, the marks, the show and the sound level. All 181 tests, the type check and the game production build passed, and the build left the failure lab out. Stepped stills showed the lines and the smoke behind the car, and no marks or smoke while the clutch was open.

The sound by ear, the design review and the maintainer's visual review remained pending.
