# Let the pavement rumble

After [calming the kerbs](2026-12-24-calm-kerbs.md) the maintainer still heard an odd noise that went on once the car was up. It came from the pavement, where each axle ticked at a joint between slabs every 3 m. The maintainer asked for a continuous rumble there, a little like the paving stones of a street, and considered the kerb itself fine.

The [surface effects](../../src/game/surface-effects.ts) now play the rumble of the paving stones on a pavement, at 60% of its level. The ticks and their [voice](../../src/game/sound.ts) are gone. The sound of the kerb did not change.

The [surface suite](../../tests/game-surfaces.test.mjs) covered the rumble and its level. All 360 tests and the type check passed. The maintainer's review in the game remained pending.
