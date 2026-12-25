# Train the AI driver for the unexpected

[The suite off its line](2026-12-25-ai-driver-off-its-line.md) had shown that the champion finished only 35 of 96 drives that began or went differently from its lap. Fable designed a training for that and Opus implemented it.

The plan first asked why the champion leaves the road before the finish, and whether its sight ran out there. It did not: the bend 15 m before the finish is in view from 150 m on, and past the end the route already went on straight for the driver. The champion cuts the bend because that costs 10.5 points, as much as 0.26 s. So the observation kept its version, every model still loads, and the score did not change. A test now holds the road past the finish in place. What changes the outcome is that a car on a slightly different approach misses the finish, which the plain lap never showed.

`--episodes robust` adds one drive of each kind to the plain lap of every driver, and judges the best one of each generation on the lap and the whole suite. `--from` starts a run from a model and mutations of it. [Robust episodes](../../docs/architecture/ai-driver.md#robust-episodes) describes both. Runs without these options work as before.

The [trainer suite](../../tests/ai-trainer.test.mjs) checks the first generation from a model, the fresh drives, what a driver is worth, and that an interrupted run ends like a whole one. The [robustness suite](../../tests/ai-robust.test.mjs) checks the road past the finish.

The tracked champion stayed as it was. A first long run, its result on another suite and the choice of a new champion remained open.
