# Let a car on its nose fall over

After a hard square hit the car could stand on its nose for five seconds, or come to rest leaning on an edge. On flat ground this was rare. With a kerb under the car, about a quarter of the simulated wrecks at 160 and 175 km/h ended that way.

Two corrections worked against each other. One pushed the car back on its wheels while the other let it lean to its roof, and the turn that was left over set it upright again. `fallOver` in [`chassis.ts`](../../src/game/chassis.ts) replaces both. It takes the leftover turn away, lets the car fall the way it leans, and rolls it off an edge.

In 3,600 simulated wrecks with kerbs and slopes, no car stays steep for longer than two seconds, and all of them rest on their wheels, their roof or their side. A test keeps a sample of these cases.
