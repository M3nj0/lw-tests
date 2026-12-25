# Align Time and LAP in a single row

The [race display](../../src/game/race-hud.ts) put the sector countdown and elapsed race time side by side. The [style](../../src/game/race-hud.css) kept the alert colour and the shrinking bar on the Time side. The [HUD tests](../../tests/game-race-hud.test.mjs) checked the label order. Chrome 159 showed a single row at 390, 640, 960 and 1280 pixels in the component preview.
