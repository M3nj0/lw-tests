# Train an AI driver without a browser

The maintainer asked for a tiny model that drives the current car on track 1 and uses its gears and brakes, trained by letting many cars start together and dropping the ones that fail. It earns points for progress and for an early finish, and loses them away from the middle of the road. Fable designed it and Opus implemented it. Real training was to wait until every collision phase was closed, so this change built the tools and proved them with short runs.

The world of the game was built in node with the builders of the client. An evolutionary trainer with worker threads drove the simulation itself, with a score, rules that end a hopeless drive, resumable runs, a model file and a reference lap for the later comparison with the player. [The AI driver](../../docs/architecture/ai-driver.md) describes all of it. No rule, screen or existing source file of the game changed.

Track 1 has no checkpoints. A car made by hand could turn off after the roundabout and cross the finish after 46 s and about 400 m. The score therefore counts a finish only after the whole route. The game itself still accepts that shortcut.

The [world](../../tests/ai-world.test.mjs), [driver](../../tests/ai-driver.test.mjs), [score](../../tests/ai-score.test.mjs) and [trainer](../../tests/ai-trainer.test.mjs) suites cover it. The obstacles and the ground were compared with those of the running client in headless Chromium. All 6,275 obstacles matched, and the ground differed on the bridge only, by up to 5.6 cm. Three runs of 128 drivers and 40 generations went from less than 320 m to the finish, the best in 90.9 s.

Once the collision work was finished, its changes to the client were compared with the headless world. They had added no obstacle at load time, so the world and its 6,275 obstacles stayed the same. The champion now drives 16 other seeds instead of three, and the trainer suite also accepts the folder separators of Windows.

The first real training had 256 drivers and 600 generations. Its champion finished on 16 of 16 seeds in 72.2 s, but it shifted up to fifth in the first 5 m and stayed there. The maintainer wanted a driver that uses the gears. The three votes for shifting down, holding and shifting up made the network time every single shift, so a second policy, `gear-target`, let one output name the wanted gear instead. It became the default for new runs. The first policy stayed available as `shift-events`, and its model files still load. The score did not change. The driver and trainer suites cover the choice of gear, its margin, the single steps, both kinds of model file and the resume of an older run.

The run `real-3` used `gear-target`. Its champion finished on 16 of 16 seeds in 59.7 s on average. Its model and its reference lap went into [src/game/ai/models](../../docs/architecture/ai-driver.md#the-champions), because the runs themselves are not tracked.

One surface for the bridge in both worlds, the playback of a lap in the game and the comparison with the player remained open. So did the maintainer's review.
