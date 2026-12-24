# Raise the chase camera further at speed

After seeing the [first rise](2026-12-24-camera-speed-rise.md), the maintainer asked for a little more: "haz que la cámara se levante algo más aún". Fable chose the amount and Opus implemented it.

The [chase camera](../../src/game/chase.ts) now climbs 2.4 m between rest and 220 km/h, up from 1.6 m, on the same smooth curve. The rest pose, distance, lens, look-ahead and damping stayed as they were.

| km/h | Height before | Height after |
| --- | --- | --- |
| 0 | 2.60 m | 2.60 m |
| 50 | 2.81 m | 2.92 m |
| 100 | 3.29 m | 3.64 m |
| 150 | 3.82 m | 4.43 m |
| 220 | 4.20 m | 5.00 m |

The angle over the car reaches 25.7° at 220 km/h on flat ground. After a dead stop from that speed the camera sinks at up to 7.3 m/s, so judge crash camera moves from a stop at speed. An amount of about 2.8 is the ceiling: beyond it the strongest camera moves push the wheels to the edge of the frame.

The [runtime suite](../../tests/game-runtime.test.mjs) checks the new heights, angles and sink speed, and its two updated tests failed on the old amount. The maintainer's visual review remained pending.
