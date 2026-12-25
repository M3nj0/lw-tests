# Put out the AI driver that leaves the road

[Charging more](2026-12-25-ai-driver-leaving-the-road.md) for the metres beside the road did not keep the driver on it. The best driver of `robust-2` still cut the last bend, up to 4.6 m beyond the edge. Fable designed an elimination and Opus implemented it.

With `--stay-on-road` a car is out when its centre is more than 0.6 m beyond the edge for more than 0.3 s in a row. It keeps its score. [The road rule](../../docs/architecture/ai-driver.md#the-road-rule) describes the pauses after a start and a scare. Without the option nothing changes, and it is a rule of the training only, not of the game.

The design asked for the half width of the score. A check before training showed that it is the mean of two sides that often differ, and that asphalt or stone lies beyond it on almost half of the route. The rule therefore takes the edge on the side of the car, and never fires on asphalt or stone. The score and the observation stayed as they were.

With that measure the robust driver leaves the road three times on its plain lap, not only in the last bend: also at 302 m and at 368 m, before the roundabout. `ai:robust` now prints those metres.

The [score suite](../../tests/ai-score.test.mjs) checks the measure and the times, the [robustness suite](../../tests/ai-robust.test.mjs) the pauses and the report, and the [trainer suite](../../tests/ai-trainer.test.mjs) that a run records the rule, resumes with it and hands it on.

The tracked models did not change. The run `road-1` with this rule and the decision about its best driver remained open.
