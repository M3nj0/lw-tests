# Knock one thing over with another

Fable designed the combos of the crashes and Opus implemented them. A combo is a named moment that needs two or more outcomes at once. The first five are among the obstacles: a bollard that bowls over a row, a lamppost that starts a line of dominoes, a car that goes from wall to wall, a lost wheel that overtakes the car and takes a sign with it, and a hubcap that topples what the crash had bent. [Combos of the crashes](../../docs/architecture/crash-combos.md) lists them.

In the first version the row of bollards stood in the way of the car and its dust hid them. The ball keeps to a steadier speed now, and its dust is thinner.

The [crash combos suite](../../tests/game-crash-combos.test.mjs) covers what each one needs and does. Each was looked at as a sequence of frames in a headless browser. The maintainer's review remained pending.
