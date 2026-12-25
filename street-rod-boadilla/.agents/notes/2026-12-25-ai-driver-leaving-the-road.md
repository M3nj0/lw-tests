# Charge the AI driver for leaving the road

[The robust driver](2026-12-25-ai-driver-that-recovers.md) still cut the last bend over the pavement, up to 4.4 m beyond the edge, and still lost 25 of 32 laps with three scares. Fable designed two changes to the training and Opus implemented them.

The score charged a metre beyond the edge of the road no more than one on it. With the new `score-v2` the cost goes on growing with the square of the distance, up to three half widths off the centreline. Everything else in [the formula](../../docs/architecture/ai-driver.md#the-score) stayed. New runs use it. The state of a run and the model file name the version, and those from before count as `score-v1`, so old runs go on as they were.

`--mix` sets how many standing starts, rolling starts and scares each driver of a generation has in [robust episodes](../../docs/architecture/ai-driver.md#robust-episodes). Without it there is one of each, as before.

Before training, [a measurement](../../docs/architecture/ai-driver.md#how-many-scares-can-be-survived) asked how many scares can be survived at all. In 19 of the 32 laps the robust driver was lost 1 s after its last scare, as far as 512 other drivers could tell. But at least one of those drivers finished 31 of the 32 from the start. What decides is mostly how the car comes to the scare.

The [score suite](../../tests/ai-score.test.mjs) checks both versions beyond the edge, the [driver suite](../../tests/ai-driver.test.mjs) the version in a model file, and the [trainer suite](../../tests/ai-trainer.test.mjs) the mix and a run from before the choice.

The tracked models did not change. The run `robust-2`, with the new score and one standing start, one rolling start and three scares, and the decision about its best driver remained open.
