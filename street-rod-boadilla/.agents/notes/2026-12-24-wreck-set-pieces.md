# Give the wreck its big moments

Fable designed five rare set pieces for a wreck and Opus implemented them: a tree that comes down across the car wrapped round it, a wall that buries the nose, a spin on the roof, a car that rocks on its nose and goes over, and wheels that fold out from under a car that seemed to have survived. The [finales guide](../../docs/architecture/crash-finales.md#set-pieces) describes them.

The [simulation](../../src/game/wreck.ts) moves the car through each one, and [set-pieces.ts](../../src/game/set-pieces.ts) shows what falls. A tree that fell straight on the car hid it from the chase camera with its crown, so it falls across it from one side. The crown still came down on the film camera, on its way back to the chase, and filled the picture for a second. The director now counts the crown where it will lie, from the crack on. The energy test of the flights caught a first roof spin that came from nowhere. Now the slide pays for it.

In the lab, each has a button under **Wreck the car here**, and those that need a tree or a wall set one up.

The [finales suite](../../tests/game-finales.test.mjs) covers all five and how rare they are. Frame sequences were checked in a headless browser. A pole that comes down was not seen on screen, because the lab only sets up trees. The sound was not heard. The maintainer's review remained pending.
