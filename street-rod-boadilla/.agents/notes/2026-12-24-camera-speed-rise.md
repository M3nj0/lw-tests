# Raise the chase camera with speed

The maintainer asked for the camera to rise a little by itself when the car goes fast, progressively, and to return to its place as the car slows, "como que quede atrás un poco y algo más arriba". Fable designed it and Opus implemented it.

The camera already climbed 0.5 m between rest and 220 km/h, but the pull back cancelled that on screen. The angle at which it looked down on the car fell from 15.7° at rest to 14.5° at 220 km/h.

The [chase camera](../../src/game/chase.ts) now takes its height from one smooth curve, `2.6 + 1.6 * MathUtils.smoothstep(speed, 0, 220)`. On flat ground at a settled speed that gives:

| km/h | Height before | Height after |
| --- | --- | --- |
| 0 | 2.60 m | 2.60 m |
| 50 | 2.73 m | 2.81 m |
| 100 | 2.85 m | 3.29 m |
| 150 | 2.95 m | 3.82 m |
| 220 | 3.10 m | 4.20 m |

The angle over the car now rises to 21.2° at 220 km/h. The distance, lens, look-ahead, damping and the director stayed as they were. Reduced motion keeps the rise and the fixed lens.

The [runtime suite](../../tests/game-runtime.test.mjs) checked the heights, the angle, the progressive climb, a dead stop from top speed and reduced motion. The changed test and the new one failed on the old line and passed on the new one. All 357 tests and the type check passed. Stills of the served game in Chromium with software WebGL showed the same view at rest and a higher one at 100 and 200 km/h.

The maintainer's visual review at speed remained pending, including the steepest part of the track. The new pose was not measured on slopes.
