# Burn and blow up the wreck

The maintainer wants explosions to be what the game is remembered for. Fable designed the fires and explosions of a wreck and Opus implemented them. They belong to the catalogue of the crashes and use only the generic blocks, never the shows of an engine failure.

Six endings joined the catalogue: a fire under the bonnet, a trail of fuel that burns back to the tank, a crash that explodes at once, a second explosion when the fire seems over, a car that burns while it rolls out, and the burnt-out shell. The [finales guide](../../docs/architecture/crash-finales.md#fire-and-explosions) describes them. The simulation throws the car up and takes its doors, lids, windows and wheels off, so a drive replays with the same explosion. The [director](../../src/game/crash-director.ts) knows the fuse and is there before it goes.

In the lab, **Wreck the car here** has a button for each, and **at the next crash** saves one for a real impact.

The [finales suite](../../tests/game-finales.test.mjs) covers the driving, the fuse, the explosion, its rarity, the shell and the soot. Frame sequences were checked in a headless browser on the roof, the side, the wheels, in a wall and against a tree. The sound was not heard. The maintainer's review remained pending.
