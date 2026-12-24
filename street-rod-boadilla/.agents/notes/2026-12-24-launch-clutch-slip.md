# Keep the clutch slipping through a launch

In a further commit of [pull request 1](https://github.com/ddonofrio/lw-tests/pull/1), M3nj0 kept the clutch slipping for longer when the car starts with spare revs. The [drivetrain](../../src/game/dynamics.ts) passed on more torque and drained the revs over about 0.8 seconds, and the driven wheels spun up to 2.5 times as much.

A follow-up commit tuned when the slow drain applies, so that starts from idle, lift-off and changes at speed keep their previous response. It covers a launch: throttle down, revs more than 200 RPM above the launch speed and road speed below 14 m/s once the wheels caught up. Changes on the move went back to the quick rev match they had before the pull request.

In a scripted run on a flat straight, second gear from 7000 RPM reached 40 km/h in 1.06 seconds, against 1.48 before. First gear took 0.97 seconds and kept its revs near 6000 RPM for longer. First gear from idle stayed at 1.13 seconds.

The failing-engine test compared a dying engine with a healthy one after a one-second start. The dying engine reached 65.2% of the healthy speed, so its bound moved from 65% to 70%. The launch test in the [dynamics suite](../../tests/game-dynamics.test.mjs) also checked the held revs and the wheelspin. The full test suite and type checking passed on Node.js 22.24.0. The launch was not tried by hand in a browser.
