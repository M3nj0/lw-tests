# Blow the car into the air

The maintainer asked for a Hollywood explosion that lifts the car. Fable designed it and Opus implemented it.

The [failure model](../../src/game/failure.ts) gained `hollywood`, the first of the six rare outcomes. The [driving model](../../src/game/dynamics.ts) throws the car up, and the [failure effects](../../src/game/failure-effects.ts) play the explosion. [Fireballs](../../src/game/fireball.ts), [ground decals](../../src/game/ground-decals.ts), a [flash](../../src/game/flash.ts) and [flying car panels](../../src/game/props.ts) were built for later explosions to reuse. The flash is part of the 3D picture and added nothing to the HUD.

The design put flying panels into the debris pool. They became a module of their own, because they move real parts of the car and not pooled copies. The parts and smoke kept more of the car's speed than designed, so they stay in view.

Tests covered 150 blasts from standstill to 220 km/h, the order of the steps, every building block and the return of the car to its original state. [FX-01](../investigations/fx-01.md) records what the stills showed. All tests, the type check and the game production build passed.

The design review and the maintainer's visual review remained pending.
