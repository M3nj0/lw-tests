# Add the AI driver that keeps to the road

The run `road-1` finished its 400 generations with [the road rule](2026-12-25-ai-driver-road-rule.md), started from the robust driver. Its best driver comes from generation 247. Fable designed the judgement and Opus measured and implemented it.

All three drivers drove suite 2 without the rule. The new one finishes 77 of 96 drives, the robust one 65 and the fast one 33. It drives 5.0 m of its plain lap beyond the edge of the road instead of 58.0 m, but takes 62.64 s instead of 59.82 s. [The three drivers](../../docs/architecture/ai-driver.md#the-three-drivers) holds the numbers.

It became the third choice in the lab, named *clean*. Fable had set the rule for the default beforehand: at most 1.0 m beyond the edge in the last 60 m, on the road at the finish, and 61.5 s or better. It is 2.58 m beyond the edge at the finish and too slow, so it misses all three and the robust driver stayed the default. The other two models did not change, nor did any game rule or HUD file.

One lap in the browser, on the running dev server, took 61.070 s without a contact. There it ran wide after the last bend and crossed the finish 4.8 m from its middle, of 5.5 m that count. The [adapter suite](../../tests/game-ai-driver.test.mjs) checks the choice, the default, the recovery and the metres beside the road.

The end of the lap remained open. The rule allows 0.3 s beside the road, and the finish comes before they are over. So did the maintainer's review.
