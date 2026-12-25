# Draw a transparent rotating course outline

The [race map](../../src/game/race-hud.ts) drew the whole track on top of the driving view with a contrasting stroke. The player marker stayed fixed. The opaque dial, rings and grid were removed at the maintainer's request. The [HUD tests](../../tests/game-race-hud.test.mjs) checked the map structure, course rotation and marker. Chrome 159 showed the outline and temporary turn arrow over a captured street background at 960 x 540.
