# Give a limping engine exactly half and a fifth of its power

The maintainer asked for a 50% and an 80% penalty on top speed and power. The top speeds were right, but the design review measured 47% and 16.4% of the healthy pull, because the wear of the engine came on top of the lost cylinders.

The [driving model](../../src/game/dynamics.ts) now counts only the damage added after the cylinders were lost. A limp forced from the lab on two cylinders no longer gives one back. A new test measures the pull. All tests and the type check passed.
