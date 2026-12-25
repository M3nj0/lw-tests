# Start the automatic driver on the signal

The [development driver](../../src/game/dev/ai-driver.ts) waited for the jacket when enabled. The player retained control before it came down. The updated [road tests](../../tests/ai-robust.test.mjs) checked the straight approach to the crossing. They used the robust model's real excursion before the roundabout to exercise the strict rule and its grace periods. The nine road tests and the focused AI signal check passed. The full competition test also exercised all four gates with the clean model.
