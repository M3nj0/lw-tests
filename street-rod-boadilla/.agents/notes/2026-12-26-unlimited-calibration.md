# Allow one unlimited manual calibration lap

The maintainer requested a fresh lap free of the previous checkpoint deadlines. The [local timing middleware](../../game/calibration.mjs) advertised the explicit unlimited setting only while armed. The [game](../../src/game/client.ts) checked at track selection, kept the elapsed clock and exact splits running, and skipped the standings for the practice run. The empty flag still enforced normal deadlines. A successful capture consumed either flag as before.

The [clock](../../tests/game-race-control.test.mjs), [HUD](../../tests/game-race-hud.test.mjs), [capture](../../tests/game-lap-capture.test.mjs) and [middleware](../../tests/game-calibration.test.mjs) suites passed 39 tests, including a 650.25 second run. Nine further HUD and documentation tests and the game build passed. The local server returned the unlimited header. The new manual splits were still pending.
