# Make a square hit throw the tail up

A car that drives square into a wall now lifts its tail and drops it, and at wreck speed it may stand on its nose, fall on its roof, spin away or stay stuck in the wall. Fable designed it and Opus implemented it.

The blow only sets a rate of pitch, and the rigid box of the flights does the rest. Two things needed a hand. The front end of the box is flat, so a car upright on its nose was stable and stayed there, and the crumpling took so much spin that it fell back in slow motion. A push towards the ground fixes both. A nose stand also has an upper limit on its rate, because beyond it the car went past the upright and leaned on the wall.

The chase camera used to follow the way of a flying car. A rebound goes backwards, so it raced round to the front of the car. It now moves to the flank, where the height of the tail reads best.

[Square on](../../docs/architecture/collisions.md#square-on) has the numbers. To see it, press F2, open **Crashes** and use the 90° row, **Wall: embed** and **Free the car**. The maintainer's review remained pending.
