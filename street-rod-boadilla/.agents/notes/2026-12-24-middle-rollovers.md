# Find the middle for rollovers

After the [doubled thresholds](2026-12-24-harder-rollovers.md) the maintainer found that the car never rolled over. They asked for a little more than that, and suggested that a kerb hit sideways should help. The thresholds went to between the first and the doubled ones, and the kerb went closest to its first value. The [collisions page](../../docs/architecture/collisions.md#rolling-over) has them.

A blow under a corner now draws its rollover from the closing speed. Before, it depended on how the car happened to come down, and it rolled at 130 km/h but not at 150.

Speeds from which most of 20 seeds rolled over, in steps of 10 km/h: square into a kerb 60, at a shallower angle 100, sideways over grass 100, a bollard on a door 120, one under a corner 160, a row of them 160. The end over end and the corkscrew are back within the top speed. The lab slides into a kerb at 70 and 100.

All tests and the type check passed. The maintainer's review remained pending.
