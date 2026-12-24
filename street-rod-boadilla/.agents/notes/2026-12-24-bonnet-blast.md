# Launch the bonnet, splay the wheels and eject the engine

The maintainer asked for an explosion under the bonnet that throws it into the air and pushes the wheels out sideways. Fable designed it, with a second outcome that ejects the engine, and Opus implemented both.

The [failure model](../../src/game/failure.ts) gained `bonnetBlast` and `engineEject`. The [suspension](../../src/game/suspension.ts) and the [driving model](../../src/game/dynamics.ts) handle a car with folded front wheels, and the [failure effects](../../src/game/failure-effects.ts) play the explosions.

Four values differ from the design after looking at stills. The wheels move 0.7 m outward instead of 0.22 m, because the car hid them. The bonnet and the engine land closer to the car, in view. The nose drags at 3.5 m/s² instead of 2.5, which gave less than the intended deceleration. The ejected engine also gets a fireball. [FX-01](../investigations/fx-01.md) records the stills.

Tests covered the nose drop, the hop, drag, steering, marks, the recoil, the parts thrown and the return of the car to its original state. All tests, the type check and the game production build passed.

The design review and the maintainer's visual review remained pending.
