# Test the AI driver off its line

The champion of `real-3` touched nothing on its lap, so its 16 validation seeds had been the same drive 16 times. Nobody knew how it would cope with another start or a push. It also left the road before the finish. Fable designed a test for both and Opus implemented it.

`npm run ai:robust` drives a model through 96 fixed drives on the simulation of the game: 32 standing starts and 32 rolling starts all over the route, and 32 laps in which the controls are taken away three times. [Off its line](../../docs/architecture/ai-driver.md#off-its-line) describes them. The rolling state could be set consistently, because a moving car needs nothing beyond its velocity, its gear and the matching revs.

The champion finished 35 of the 96: 14 standing, 14 rolling and 7 with scares. Some standing starts never got away. Of the 61 failures, 23 reached the end of the route and passed beside the finish, because the champion cuts the last bend and crosses the line only 0.9 m inside the finish. Its sight of the road there was checked and is complete, so the observation stayed as it was.

The [robustness suite](../../tests/ai-robust.test.mjs) covers the draw, each kind of drive, the score of a drive from the way and its repetition with one worker and with three. No physics, rule, screen or model file changed.

Training on such drives remained open.
