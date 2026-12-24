# Launch harder from high revs

Revving the engine before selecting a gear barely helped a launch, because the clutch pulled the revs down almost at once. In [pull request 1](https://github.com/ddonofrio/lw-tests/pull/1), M3nj0 made the [drivetrain](../../src/game/dynamics.ts) transmit more torque with spare revs and drain them over about 0.18 seconds instead of 0.055.

The slower response also applied at low revs. The engine no longer flared from idle, and the pulses of a loaded tall gear shrank, so one course test and one dynamics test failed. A follow-up limited the slower response to revs more than 200 RPM above the launch speed.

In a scripted run on a flat straight, first gear from 7000 RPM reached 40 km/h in 0.97 seconds, against 1.07 before the contribution. Second gear took 1.48 seconds against 1.88. First gear from idle stayed at 1.13 seconds.

A new test in the [dynamics suite](../../tests/game-dynamics.test.mjs) compared starts from idle and 7000 RPM. The full test suite and type checking passed on Node.js 22.24.0. The launch was not tried by hand in a browser.
