# Calibrate Track 1 to the new 1m17.527s lap

The maintainer confirmed the manual finish captured at 02:31:44 local time. Replaced the five [Track 1 credits](../../public/tracks/index.json) with successive differences between the four checkpoint marks and the finish at full precision. The [driving guide](../../docs/game.md) showed rounded credits. The existing carry-over rule stayed in place.

The [crossing](../../tests/game-race-control.test.mjs) and [score](../../tests/game-score.test.mjs) tests failed with the old credits. The updated catalogue accepted the recorded lap, rejected a one-millisecond delay at each individual crossing and awarded three spare seconds at 1:14.527. The focused suites passed 51 tests and the game build passed. Both local development and built map packs contained the new catalogue byte for byte. The calibration endpoint returned 204 after the capture.
