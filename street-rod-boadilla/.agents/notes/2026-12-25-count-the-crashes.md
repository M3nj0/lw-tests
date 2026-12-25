# Count the crashes and close the collision work

Fable asked for the number of different crashes, counted as the engine failures were. Opus wrote a [script](../../tests/crash-count.mjs) that walks the catalogues: 12,850,267,906,051 results without the zone of the car and 26,164,853,719,377 with it. The [page](../../docs/architecture/crash-combos.md#how-many-different-crashes) gives the breakdown, says what counts as different and why the big number should not be read as what a player will notice.

The first version of the count let the driver go on after he had sat down for good, and let a car that had blown up go through every ending. Playing 400 real crashes against it showed both mistakes, and also an [error in the game](2026-12-25-every-fire-burns-out.md).

The [effects playbook](../../docs/effects-playbook.md#for-crashes) now says how the crashes were built, the [vision](../../docs/vision.md#second-part-collisions) what is real and what the maintainer has not confirmed, and the collisions page has a [lab tour](../../docs/architecture/collisions.md#lab-tour).

The [crash count suite](../../tests/game-crash-count.test.mjs) checks the script against real draws and real drives. The maintainer's review remained pending.
