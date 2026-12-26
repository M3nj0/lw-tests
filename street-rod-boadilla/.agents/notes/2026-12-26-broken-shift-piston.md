# Show the piston for a failed gear change

The maintainer wanted the supplied piston alone at the gear lever when a shift blew the engine. [Dynamics](../../src/game/dynamics.ts) kept the failure cause through shutdown. [Race control](../../src/game/race-control.ts) issued the cue once the failure began, including after a [false alarm](../investigations/fx-01.md). The [HUD](../../src/game/race-hud.ts) displayed a still image after the scene rendered and cleared it independently of the explosion and report.

The [HUD tests](../../tests/game-race-hud.test.mjs) caught the previous two-second animation. The [race control tests](../../tests/game-race-control.test.mjs) covered immediate and delayed failures. The game and documentation suites passed 644 tests and the game build passed. An isolated Chrome check at 960 by 540, 390 by 844 and 1920 by 1080 measured twice the stamp height at the same centre within 0.1 CSS pixels. Full-scene frame timing remained unmeasured.
