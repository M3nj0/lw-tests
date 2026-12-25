# Add the AI driver that recovers

The run `robust-1` finished its 400 generations of [robust episodes](2026-12-25-ai-driver-robust-episodes.md). Fable had set the rule for keeping its best driver beforehand: at least 60 of 96 finishes on suite 2, which the training never saw, and a plain lap of 63.0 s or better. It finished 65 and took 59.82 s. The fast driver of `real-3` finishes 33 and takes 59.68 s. Opus measured both and implemented the change.

Both models stay. The **AI driver** section of the lab got a choice between them, with the robust one as the default. [The champions](../../docs/architecture/ai-driver.md#the-champions) and [the suite](../../docs/architecture/ai-driver.md#off-its-line) hold the numbers. The [adapter suite](../../tests/game-ai-driver.test.mjs) checks the choice and holds the recovery from standing starts in place. No rule and no HUD file changed.

One lap of each in the browser, on the running dev server, took 58.060 s with the robust driver and 58.515 s with the fast one. Both still cut the last bend over the pavement, were not wholly on the road at the finish and showed a scrape of a young tree afterwards, without damage. On the fast lap it came after the finish; on the robust one its moment was not recorded.

The robust driver is not one that always wins: 25 of the 32 laps with three scares still fail. More training on scares, a score that makes the last cut cost more, and the maintainer's review remained open.
