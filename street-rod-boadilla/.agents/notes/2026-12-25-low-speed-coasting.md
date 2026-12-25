# Let a rolling car stop sooner

M3nj0 proposed in [pull request 4](https://github.com/ddonofrio/lw-tests/pull/4) that a car left to roll at low speed should slow down sooner. The maintainer chose to build that effect into the rolling resistance that the car already had.

The added resistance is the one of the proposal: 0.18 m/s² on asphalt at a standstill, fading out at 29 km/h, with the throttle and the brake released. As part of the rolling resistance it now also follows the weight on the wheels and the [surface](../../docs/architecture/surfaces.md#what-it-does-to-the-car) under them. It also acts in neutral with the throttle pressed, where revving the engine would otherwise make the car roll further.

From 30 km/h in neutral on a flat road the car stops after 35.5 s and 160 m, where it took 53.2 s and 211 m. In gear with the throttle pressed, under the brake and above 29 km/h nothing changed. The [dynamics suite](../../tests/game-dynamics.test.mjs) checks this.

The three trained AI drivers drove the 96 drives of suite 2 and their plain lap with the same results before and after. The maintainer's review of the feel remained open.
