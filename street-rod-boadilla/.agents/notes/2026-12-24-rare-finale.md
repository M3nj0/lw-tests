# Add fire trails, the broadside and the tank blast

The maintainer asked for 16 ways for the engine to fail, six of them rare. These three complete the set. Fable designed them and Opus implemented them.

The [failure model](../../src/game/failure.ts) gained `fireTrails`, `broadside` and `tankBlast`. The [driving model](../../src/game/dynamics.ts) throws the car sideways and kicks its tail up, the [chase camera](../../src/game/chase.ts) holds the road in view during the slide, and the rear bumper of the [hatch](../../src/rally-car.ts) became a part of its own.

Most flames of the fire trails are born at the tyres instead of along the road, because the camera does not see the road further back. The lasting sounds of several failures now mix by the loudest, because the last show used to silence the others.

Tests covered 100 slides, 150 tank blasts, the camera, the order of the steps, the particle count and the return of the car to its original state. [FX-01](../investigations/fx-01.md) records what the stills showed. All tests, the type check and the game production build passed.

The design review and the maintainer's visual review remained pending.
