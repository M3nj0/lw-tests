# Roll the car over

This is the second part of the flight that the maintainer asked for. A car now rolls over for a reason: a slide into a kerb, wheels that plough through soft ground, a blow on a door or a bad landing. The [collisions page](../../docs/architecture/collisions.md#rolling-over) has the thresholds. Fable designed it and Opus implemented it.

The box alone gave honest but dull results: the ground stopped most rolls after half a turn, with the car on one edge. The barrel roll, the end over end and the corkscrew are therefore guided. They build up their spin over the first 0.3 s, so that the car leaves the ground before it turns, and keep it until their turns are done. The first try started the full spin at once and drove a corner into the road.

A hard sideways slide on grass now rolls the car. A handbrake turn on grass does it from about 140 km/h and not at 100. This is the only change that somebody may meet without hitting anything.

To see it, press F2, open **Crashes** and press **Side trip on a kerb at 100**. The maintainer's review remained pending.
