# Keep the AI driver that holds the road to the line

The runs `road-2` and `road-3` finished their 350 generations with [the strict last 80 m](2026-12-25-ai-driver-road-to-the-line.md). Fable designed the judgement and Opus measured and implemented it.

On suite 2, without the rule for any driver, `road-3` finishes 74 of 96 drives and takes 66.09 s for the plain lap, and `road-2` 72 and 67.49 s. Both cross the finish on the road. So the driver of `road-3` replaced the one of `road-1` as *clean*. It never leaves the road on the plain lap, where the old one drove 5.0 m beyond the edge and finished 2.58 m out on the grass. It is 3.45 s slower than the old one and finishes three drives fewer. [The runs for the clean driver](../../docs/architecture/ai-driver.md#the-runs-for-the-clean-driver) compares them.

Fable had set the rule beforehand: on the road at the finish, no more metres beside it than before and at least 70 finishes to replace the clean driver, and a lap of 61.5 s or better to become the default. It is too slow for that, so the robust driver stayed the default. The robust and the fast model did not change, nor did any game rule or HUD file.

One lap in the browser, on the running dev server, took 64.967 s without a contact or a metre beside the road. That is 0.79 s more than the headless lap, and why remained open. So did a driver that is both fast and on the road, and the maintainer's review.
