# Race against the ghost of the AI driver

The maintainer asked for the trained driver as a ghost that he can follow with his own car, setting off with the third beep. Fable designed it and Opus implemented it.

**Ghost car** in the AI driver section of the development lab adds a second car to each race. [Race against its ghost](../../docs/architecture/ai-driver.md#race-against-its-ghost) describes it. It has its own simulation on the ticks of the player and only reads the obstacles. No game rule and no HUD file changed, and the production build does not contain it.

At first it was only the car at 45 % opacity. In screenshots that was hard to see on the dark asphalt, so it also glows pale blue. It fades out within 3 m of the player's car, because two cars on the same spot would flicker.

In a hidden Chrome on the running dev server it stood until the signal, finished in 61.061 s, and started afresh with the next race. The [ghost suite](../../tests/game-ghost.test.mjs) checks the rest. The frame rate on the maintainer's screen and their review remained open.
