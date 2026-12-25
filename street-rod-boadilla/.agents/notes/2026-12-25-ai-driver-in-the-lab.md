# Let the AI driver take the wheel from the lab

The maintainer asked how the training was going and whether there was a car that always wins. This change lets him watch the champion of `real-3` in the real game. Fable designed it and Opus implemented it.

The lab got an **AI driver** section with one box and the time of the last finish. While the box is ticked, an [adapter](../../src/game/dev/ai-driver.ts) replaces the input and the shift of the player on each tick, with the code of the trainer. The client gained one optional hook in its loop. No rule, HUD file or simulation file changed, and the model is loaded in development only. [Watch it in the game](../../docs/architecture/ai-driver.md#watch-it-in-the-game) describes it.

The [adapter suite](../../tests/game-ai-driver.test.mjs) compares it with the episode runner of the trainer over a whole lap. A production build contained neither the model nor the adapter. In Chrome, on the running dev server, the champion finished four of four whole laps in 58.515 s without a contact, once after a restart in the middle of a drive. Braking after the box was cleared stopped the car.

The check on 16 seeds turned out to prove less than it seemed. A seed only matters once something breaks or is hit, so a clean driver repeats the same lap on each of them. Different starts, pushes or small errors in what the driver sees would make a real test, and that remained open. So did the shift indicator, whose lever does not follow the gears of the AI driver, and the maintainer's review.
