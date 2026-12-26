# SHIFT-01. When should the player upshift for the best acceleration?

Confirmed. Calibration. Manual shifts on dry level asphalt. Opened 2026-12-26.

## Reason

The maintainer requested seven grades that reward the best racing shift.

## Explanation

Compare elapsed time to the same road speed with different shift points and two clutch hold times. The fastest clean change in each gear must earn Perfect. Account for the shorter time spent near the limiter in the lower gears.

## Evidence

On Windows and Node 26.7.0, run `node --test tests/game-shift-grade.test.mjs`. Start at 4,400 rpm with a healthy engine. Accelerate at full throttle, holding the clutch for 12 or 30 ticks at 120 Hz. Compare the interpolated time to the speed that would require 8,100 rpm in the old gear. Sample every 100 rpm from 5,000 to 7,400 and every 20 rpm after that until the 7,700 rpm limiter. Discard shifts that hit the cut. The fastest clean samples were the same for both holds.

| Shift | Fastest sampled rpm | Perfect begins at rpm | Ticks in window | Largest measured loss within Perfect |
| --- | ---: | ---: | ---: | ---: |
| 1 to 2 | 7,660 | 7,100 | 14 | 5.6 ms |
| 2 to 3 | 7,681 | 7,400 | 14 | 19.7 ms |
| 3 to 4 | 7,686 | 7,550 | 15 | 12.3 ms |
| 4 to 5 | 7,683 | 7,625 | 15 | 8.8 ms |

Losses round up to the nearest tenth of a millisecond. These are simulation results. Grip, damage and slopes can change how fast the engine reaches the limit. The downshift target uses the broad torque peak in the engine model.

The [Torino comparison](../../tests/game-car-physics.test.mjs) starts at 3,700 rpm, with the same two clutch hold times. The 6,500 rpm limiter and five longer ratios give the coupe a different window. The sweep checks that each quickest clean change earns Perfect and that every sampled Perfect change comes within 30 ms of that gear's best.

The Mini Cooper sweep uses the same clutch holds with an 8,000 rpm cut. Perfect opens at 7,380, 7,630, 7,790 and 7,870 rpm. Each window lasts 12 to 18 ticks. The quickest Perfect sample is within one tick of the best time in each gear, and all Perfect samples finish within 30 ms of the best.

## History

- 2026-12-26. Opened the timing comparison.
- 2026-12-26. Confirmed the last clean shifts give the fastest acceleration in the sweep.

- 2026-12-26. Repeated the comparison with the Torino and its longer first three gears.

- 2026-12-26. Checked all four upshifts in the Mini Cooper.

## Next step

Repeat the sweep if the engine, gearing, traction, clutch or limiter changes.
