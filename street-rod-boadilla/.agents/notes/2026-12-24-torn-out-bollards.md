# Lean the bollards over and tear them out

The maintainer asked for bollards that can be torn out of the ground. Fable designed the outcomes and Opus implemented them.

A bollard hit at 20 to 40 km/h stayed crooked with cracked ground at its foot. From 40 km/h it left the ground, tumbled, rolled and stayed where it stopped, over a pit of broken paving. Two rare flights joined from 120 km/h, each about 1 time in 10: one lands on the road ahead of the car and one passes over the roof and lands behind it. The second was the implementer's choice, because it comes down between the car and the camera.

The [simulation](../../src/game/collision.ts) moves the loose bollards and not the pool of [props](../../src/game/props.ts), as the design suggested. A bollard on the ground is an obstacle again, so the car and the screen have to agree on where it is. The [crash effects](../../src/game/crash-effects.ts) only turn the model, and the [ground scars](../../src/game/ground-scars.ts) keep the pits and the cracks for the whole drive.

Stepped stills changed three numbers. The first bollards stayed hidden behind the car, so they fly higher and further to the side. The rare one landed 15 to 19 m ahead, where it covered about 10 pixels, and now lands 10 to 13 m ahead. A leaning bollard could draw a rare flight below 120 km/h, and no longer does.

The [collision suite](../../tests/game-collision.test.mjs) covered every outcome, the speed that each costs, how often the rare ones come up and where they land. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes** and press any button of the **hit**, **crash** or **wreck** columns, or one of the two **Rare** buttons. The maintainer's visual review remained pending.
