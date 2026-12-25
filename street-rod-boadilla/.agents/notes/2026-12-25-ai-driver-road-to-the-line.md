# Hold the AI driver to the road up to the line

[The clean driver](2026-12-25-ai-driver-that-keeps-to-the-road.md) kept to the road except at the finish, where it ran 2.58 m onto the grass. The rule allowed 0.3 s beside the road, and the lap ended first. It was also almost 3 s slower than the robust one. Fable designed both changes and Opus implemented them.

With `--stay-on-road` the last 80 m of the route now allow no time at all: a car more than 0.6 m beyond the edge is out at once, and a finish crossed there does not count. The pause after a scare still applies. Under this rule the clean driver is out at 2,296 m. [The road rule](../../docs/architecture/ai-driver.md#the-road-rule) describes it.

The new `--lap-weight` multiplies the score of the plain lap in [robust episodes](../../docs/architecture/ai-driver.md#robust-episodes), so that its time counts more against the other drives. It is 1 by default.

The state and the model record both. Runs and models from before keep their behavior, and the tracked models did not change. These are rules of the training only, not of the game.

The [score suite](../../tests/ai-score.test.mjs) checks the last metres and the finish, and the [trainer suite](../../tests/ai-trainer.test.mjs) the weight, its record, and that older runs go on as they were. The [robustness suite](../../tests/ai-robust.test.mjs) checks the pause after a scare up to the finish.

The runs `road-2`, from the clean driver, and `road-3`, from the robust one, both with these rules and a lap weight of 2, remained open.
