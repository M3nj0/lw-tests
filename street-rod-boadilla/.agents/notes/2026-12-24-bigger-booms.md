# Give the biggest explosions a longer boom and a harder shake

The normal failures already used the whole range of the [explosion sound](2026-12-24-explosion-boom.md), so the rare ones could not sound bigger. Fable designed a longer range and Opus implemented it.

The [sound](../../src/game/sound.ts) and the [chase camera](../../src/game/chase.ts) gained strengths up to 2, with a deeper and longer boom, a second report and a shake that holds. Everything up to strength 1 stayed the same. The Hollywood blast moved to strength 2. The failure lab gained buttons to compare four strengths.

Offline renders, recorded in [FX-01](../investigations/fx-01.md), compared the levels. All tests, the type check and the game production build passed. The sound still had to be judged by ear.
