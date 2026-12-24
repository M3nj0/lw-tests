# Trim the rollovers

With the [middle thresholds](2026-12-24-middle-rollovers.md) the maintainer found that the car rolled over too much, and asked for a point between them and the [doubled ones](2026-12-24-harder-rollovers.md). Every threshold went about halfway. The [collisions page](../../docs/architecture/collisions.md#rolling-over) has them.

Speeds from which most of 20 seeds rolled over, in steps of 10 km/h: square into a kerb 70, at a shallower angle 120, sideways over grass 120, a bollard on a door 140, one under a corner 190, a row of them 190. The softer suspension that was merged meanwhile left the speeds of the previous thresholds as they were.

All tests and the type check passed. The maintainer's review remained pending.
