# Round checkpoint credits and the countdown up to whole seconds

The maintainer requested whole seconds after the new calibration. Rounded each sector up separately in the [catalogue](../../public/tracks/index.json) to give 24, 13, 16, 13 and 13 seconds. The [HUD](../../src/game/race-hud.ts) rounded Time up without modifying the running LAP clock or the precise balance between gates.

The new [deadline](../../tests/game-race-control.test.mjs), [HUD](../../tests/game-race-hud.test.mjs) and [banked time](../../tests/game-score.test.mjs) checks failed against fractional credits and tenths. All 63 focused tests and the game build passed after the change. The development and built map packs both contained the five whole-second credits.
