# Add the smoke screen, the geyser and the thrown rod

The maintainer asked for more plausible failures to complete the ten normal ones. Fable designed three about fluids leaving the engine and Opus implemented them.

The [failure catalogue](../../src/game/failure.ts) gained outcomes that end the engine after a delay, and the [driving model](../../src/game/dynamics.ts) faded the torque of a dying engine and loosened the tail on oily tyres. The [ground ribbon](../../src/game/ground-ribbon.ts) laid the oil on the road, and the [failure effects](../../src/game/failure-effects.ts) and the [sound](../../src/game/sound.ts) played the three shows.

The smoke and the steam departed from the design. They kept 70% to 90% of the car's speed, started larger or came more often at speed, and the smoke of a thrown rod thinned out. The designed values hardly showed at 140 km/h or hid the oil. The oil trail was painted in steps between frames, so that it stayed whole above 215 km/h. Going back to the start or repairing the engine also silenced the steam.

The suites covered the dying engine, the single failure per drive, the oiled tyres, the ribbon, the three shows and their particle budget. All 196 tests, the type check and the game production build passed, and the build left the failure lab out. Stepped stills showed the three outcomes at 140 km/h, and the smoke screen also at rest and at 50 km/h.

The sound by ear, the design review and the maintainer's visual review remained pending.
