# Add small touches to the crashes

Fable asked for a handful of tiny seeded details that ride on any crash, and Opus chose and implemented six: a number plate that flutters down like a leaf, a wiper that does not stop, birds, an alarm, a wheel nut and a wall that keeps trickling. [Combos and touches of the crashes](../../docs/architecture/crash-combos.md#touches) lists what each one needs.

The birds first flew straight off, and nobody would have seen them from the chase camera. They circle the tree now. The nut and the grit are larger than life for the same reason.

The [crash touches suite](../../tests/game-crash-touches.test.mjs) covers the draw and the shows. Each was looked at as a sequence of frames in a headless browser. The maintainer's review remained pending.
