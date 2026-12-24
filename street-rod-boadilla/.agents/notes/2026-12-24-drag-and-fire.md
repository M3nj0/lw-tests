# Drag the exhaust and set the engine on fire

The maintainer asked for 16 engine failures. Fable designed the last two of the ten normal ones and Opus implemented them.

The [failure model](../../src/game/failure.ts) gained `exhaustDrop`, which only joins another failure, and `engineFire`. The [failure effects](../../src/game/failure-effects.ts) gained both shows and a fire that later failures can reuse. The [hatch](../../src/rally-car.ts) could be blackened by soot, and its pipes could hang and drag. The [sound](../../src/game/sound.ts) gained scraping metal, a fluttering fire and a raspier engine without its exhaust.

The designed rates looked sparse from the chase camera, so there were more than twice as many flames and sparks. [FX-01](../investigations/fx-01.md) records what the stills showed. All tests, the type check and the game production build passed.

The design review and the maintainer's visual review remained pending.
