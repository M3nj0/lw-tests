# The AI driver

The competition starts at the jacket signal, including when a lab driver is at the wheel. The clean driver can complete the four timed sectors and final approach under the player's track limits. The robust driver can trigger a recovery approaching the roundabout. Offline training still uses its own road rule and the full street geometry without competition gates. Results recorded before the [Palace crossing change](../../.agents/notes/2026-12-25-palace-finish.md) include a final turn onto the footway.

A small neural network learns to drive the rally hatch along track 1. It uses the simulation of the game itself: the same car, ground, surfaces and obstacles at 120 ticks a second. In development builds it can also [drive in the game](#watch-it-in-the-game). The production build contains none of it.

## Train one

```sh
npm run ai:train -- --run night-1
npm run ai:watch -- --run night-1
```

| Option of `ai:train` | Default | Meaning |
| --- | --- | --- |
| `--run` | required | Name of the folder below `.tmp/ai/runs/`. |
| `--population` | 256 | Drivers in a generation, 8 or more. |
| `--generations` | 500 | Where to stop, counted from the start of the run. |
| `--workers` | one for each core | Threads. Their number does not change the result. |
| `--seed` | 1 | Every random number of the run comes from it. |
| `--policy` | `gear-target` | How the network asks for a gear, or `shift-events`. See [the gears](#the-gears). |
| `--score` | `score-v2` | How dear it is to leave the road, or `score-v1`. See [the score](#the-score). |
| `--episodes` | `lap` | `robust` adds [other drives](#robust-episodes) to the plain lap. |
| `--mix` | `1,1,1` | With robust episodes, how many standing starts, rolling starts and scares each driver has. |
| `--lap-weight` | 1 | With robust episodes, how many times the score of the plain lap counts next to [the mean of the other drives](#robust-episodes). |
| `--stay-on-road` | off | Puts out every car that [leaves the road](#the-road-rule). |
| `--from` | none | A model file. The first drivers are four copies of it and mutations of it, instead of random ones. The run takes its policy and settings, but not the version of its score. |
| `--resume` | off | Go on with an existing run, with its population, seed, policy, score, episodes, weights, rules and settings. |

Ctrl+C stops after the current generation. A run that was interrupted at any moment and then resumed gives the same result as a whole one. `ai:watch` prints the last 20 generations, or as many as `--lines` says. An asterisk marks a new best driver.

Train again after a change of the driving model, the collisions or the map. The model file names the commit that it learned on.

## How it works

The code that a browser could run is in `src/game/ai/`. The commands and everything that needs node are in `tools/ai/`.

| File | What it does |
| --- | --- |
| [world.ts](../../src/game/ai/world.ts) | Builds what the client builds for the simulation, with the same builders in the same order. [node-world.mjs](../../tools/ai/node-world.mjs) reads the files from `public/`. |
| [session.ts](../../src/game/ai/session.ts) | One drive. Its `step` takes a frame of the [replay format](drive-replays.md#one-simulation-boundary) and does to the simulation what a tick of the client does. |
| [route.ts](../../src/game/ai/route.ts) | The centreline in metres for both branches of the roundabout, 2,287 and 2,317 m, with the width of the road. |
| [observation.ts](../../src/game/ai/observation.ts) | The 22 numbers that the driver sees, version `obs-v1`. |
| [policy.ts](../../src/game/ai/policy.ts) | The network, 22-16-12-5 with 637 weights, and how its outputs become a frame. |
| [config.ts](../../src/game/ai/config.ts) | Every other number: thresholds, score and rules. A copy goes into each model file. |
| [score.ts](../../src/game/ai/score.ts), [episode.ts](../../src/game/ai/episode.ts) | What a drive is worth, when it ends, and the loop around it. |
| [trial.ts](../../src/game/ai/trial.ts), [trials.mjs](../../tools/ai/trials.mjs) | Drives that begin somewhere else or lose the controls for a moment, and [the suite](#off-its-line) that draws them. |
| [lap.ts](../../src/game/ai/lap.ts), [model.ts](../../src/game/ai/model.ts) | The two files that a run leaves. |
| [trainer.mjs](../../tools/ai/trainer.mjs), [evolution.mjs](../../tools/ai/evolution.mjs), [pool.mjs](../../tools/ai/pool.mjs) | The run, the breeding and the threads. |

The driver sees its speed ahead and sideways, its turn rate, the revs, the gear, the engine damage, whether it touches the ground, its distance from the centreline, the angle to the road, the bends up to 150 m ahead and the room on both sides up to 30 m ahead. It does not see obstacles. It decides 30 times a second and holds the frame in between. It shifts one gear at a time, at most every 0.35 s, and never selects reverse or presses the clutch.

### The gears

| Policy | Outputs for the gearbox | Meaning |
| --- | --- | --- |
| `gear-target` | 1 | The gear it wants, `round(3 + 2g)` for an output g of -1 to 1. |
| `shift-events` | 3 | A vote each for shifting down, holding the gear and shifting up. The network is 22-16-12-7 with 663 weights. |

With `gear-target` the wanted gear changes only when g is more than 0.1 beyond the boundary between two gears, so that it does not flutter there. While the wanted gear differs from the current one, the driver shifts one step towards it whenever the 0.35 s have passed. From neutral it goes to first.

The policy is part of the config in the model file and in the state of a run. A file whose network has the outputs of the other policy is refused. A file that names no policy is from before there was a choice, and counts as `shift-events`.

The clock is the one of a drive without a start signal: it starts at the start crossing. The game starts it with the signal at 3 s.

## The score

```
progress = metres along the route at the furthest point
centre   = mean over the travelled metres of min(m, |offset| / half width)²      m = 3, or 1 with score-v1
score    = progress × (1 − 0.35 × centre)
finished:  score += 1000 + 40 × (150 − seconds)
```

| Version | m | A metre at the edge | 1.5 half widths off the centre | 3 half widths or more |
| --- | --- | --- | --- | --- |
| `score-v1` | 1 | 0.35 points | 0.35 | 0.35 |
| `score-v2` | 3 | 0.35 points | 0.79 | 3.15 |

With `score-v1` a car that had left the road lost nothing more by going further out, so [cutting the last bend](#the-end-of-the-lap) was cheap. New runs use `score-v2`. The version is part of the config in the model file and in the state of a run. A file that names none is from before there was a choice, and counts as `score-v1`. Scores of the two versions do not compare. `ai:robust` scores a model with its own version and names it, so compare two models by their finishes, times and metres off the road.

Crashes cost what they cost in the game and nothing else. With `score-v1` a finish within 150 s beats every car that does not finish. On the same line that holds up to 175 s. A finish later than that is worth less than stopping just before it. With `score-v2` the same holds for a car that stays on the road. If `centre` is above 2.86, which takes an average of 1.7 half widths off the centreline, further progress lowers the score.

| Ending | When |
| --- | --- |
| `finished` | It crosses the finish within the last 10 m of the route. |
| `shortcut` | It crosses the finish without the whole route. It gets no bonus. |
| `engine` | The engine has failed. |
| `wreck` | The crash has stopped the engine, the wreck lies still, or the driver has left the car. |
| `stalled` | Less than 3 m in the last 4 s, after the first 5 s. |
| `backwards` | 15 m back from its furthest point. |
| `offRoad` | More than 8 m beyond the edge of the road for 2 s. |
| `leftRoad` | Only with `--stay-on-road`: more than 0.6 m beyond the edge of the road for more than 0.3 s, or at all in the last 80 m of the route. |
| `timeout` | 180 s. |

`shortcut` is needed because track 1 has no checkpoints and its finish lies 28 m from the exit of the roundabout, about 400 m after the start.

### The road rule

Charging more for the metres beside the road did not stop the driver from cutting the last bend. With `--stay-on-road` a car that does it is out and keeps the score that it has. The rule is `out.stayOnRoad` in the config of the state and of the model. A run that starts `--from` such a model has it too.

The centre of the car counts. It must be more than 0.6 m beyond the edge for more than 0.3 s in a row. The rule does not count in the first second after a standing or rolling start, nor from the start of a scare until 2.5 s after its end, so that the car can come back.

In the last 80 m of the route there are no 0.3 s: the car is out on the first tick that it is more than 0.6 m beyond the edge. The lap would otherwise end before they are over, and nothing can be judged after the finish. A finish crossed out there does not count either. The pause after a scare still applies. This is `strictMetres` of the rule. A run or a model from before 2026-12-25 with the rule but without that number keeps the 0.3 s to the end. A run that starts `--from` such a model keeps them too, unless it gets `--stay-on-road` itself.

The edge is the one on the side of the car, and a centre on asphalt or stone is never beside the road. The half width of the score is the mean of both sides, which is too coarse for this. On 2026-12-25 a scratch script looked for places more than 0.6 m beyond that mean, up to 5 m from it, and found asphalt or stone at 1,076 of the 2,301 m of the first branch. On a lopsided road the mean also reaches over the pavement of the narrow side.

On the plain lap the rule would fire here, checked against a drawing of the surfaces. All of it is pavement or ground without data beside it:

| Model | Metres of the route | Time beside the road | Furthest beyond the edge |
| --- | --- | --- | --- |
| `track-1-robust.json` | 302 to 323, the bend before the roundabout | 0.70 s | 2.70 m |
| | 368 to 381, the way into the roundabout | 0.42 s | 1.33 m |
| | 2,275 to 2,297, the last bend | 0.44 s | 4.44 m |
| `track-1.json` | 2,273 to 2,295, the last bend | 0.45 s | 4.40 m |

So with the rule the robust model is out at 311 m and the other one at 2,290 m. The last street is only 2.5 m wide. A slow driver made by hand still finishes under the rule, in the [trainer suite](../../tests/ai-trainer.test.mjs).

`ai:robust` prints how many metres of the plain lap a model drives that far beside the road, by the same measure: 39.3 m for `track-1-robust.json` and none for `track-1-clean.json`, which learned with the rule. It judges a model with the rules that it learned with, so a model with this rule finishes fewer drives than the same one without it. For `track-1-clean.json` on suite 2 it prints 30, 26 and 10 finishes, and without the rule there are 31, 30 and 13.

Without the strict last 80 m the rule did not cure the end of the lap. The first clean driver, from the run `road-1`, learned that way. It was still up to 2.58 m beyond the edge there, but it crossed the finish before the 0.3 s were over. The present `track-1-clean.json` learned with them and stays on the road up to the line.

## A generation

All drivers of a generation drive with the same seed, and each generation has another one. The best four go on unchanged. The best fifth are the parents of the rest. Half of the children mix the weights of two parents, and all of them mutate. The size of the mutation belongs to the driver and mutates too. The best driver then drives with 16 other seeds, and it becomes the best of the run only if the mean of those beats the earlier ones.

### Robust episodes

With `--episodes robust` every driver of a generation drives the plain lap and three more drives, one of [each kind](#off-its-line). `--mix 1,1,3` makes that one standing start, one rolling start and three scares, and the state and the model name the mix. They are drawn anew for each generation and are the same for all its drivers. A driver is worth the score of its lap plus the mean score of the others. Those are on the scale of a whole route, so a second on the lap counts as much as before. `--lap-weight 2` counts the score of the lap twice, so its time matters more against the other drives. The state and the model name the weight, and a run from before there was a choice has 1. The mean of the others keeps its weight of 1.

The best driver of the generation then drives the plain lap and all 96 drives of suite 1, and is worth the same weighted sum. It becomes the best of the run only if that beats the earlier ones. With a weight of 1 its scores are about twice those of a run on laps. Scores of runs with other episodes or weights do not compare. Because suite 1 chooses the best of the run, judge that driver with another suite, such as `npm run ai:robust -- --model <file> --suite 2`.

The mutations of a `--from` model start at sizes between 0.01 and 0.15, spread evenly by their ratio. The observation is still `obs-v1`, so any model of that version can be a start.

## What a run leaves

| File | Content |
| --- | --- |
| `progress.jsonl` | A line for each generation: scores, furthest metre, finishers, best time, endings, the champion on the other seeds, ticks per second and core, seconds. After robust episodes the finishers and the endings are those of the plain lap, `others` counts the finished drives of each other kind, and the champion has its lap time and its finishes of each kind in the suite. |
| `best.json` | The model: `schema`, `observation`, `layers`, `config`, `weights` and `training`. In `training` the score and the time are the means of the 16 other seeds, and the time is null if one of them did not finish. After robust episodes it names the mix and the weight of the lap, and holds the weighted score of the lap and the suite, the time of the lap and the seeds of all 97 drives. |
| `best-lap.json` | The reference lap of the same driver on the seed of its generation. |
| `population.bin`, `state.json` | What `--resume` needs. |

The reference lap has two parts. `recording` holds the frames as spans in the [portable format](drive-replays.md#portable-recording). It is a subset of that proposal: `initial` holds the seed, `identity` the commit and the runtime, and `checks` the plain place, heading, speed, revs and gear every 600 ticks and at the end. Digests and the complete initial state are still missing. The other part is for comparing a player later. `metres` has a row for each metre with the seconds of the drive, speed in m/s, gear, revs, metres off the centreline, throttle, brake and handbrake. `shifts` lists every change of gear with its metre, the gears, and the revs and the speed just before it.

## The champions

`src/game/ai/models/` keeps the drivers that are worth keeping. [track-1.json](../../src/game/ai/models/track-1.json) is the `best.json` of the run `real-3`, which used `gear-target`. It comes from generation 557 and finished on all 16 seeds, in 59.7 s on average. The seed only decides what crashes and engine failures do, and this driver touches nothing, so those 16 drives are the same drive. They say nothing about how it copes with a different start or a push. [track-1-lap.json](../../src/game/ai/models/track-1-lap.json) is the `best-lap.json` of the same run.

[track-1-robust.json](../../src/game/ai/models/track-1-robust.json) is the `best.json` of the run `robust-1`: 256 drivers and 400 generations of [robust episodes](#robust-episodes), started from `track-1.json`. It comes from generation 399. Its plain lap takes 59.82 s, 0.14 s more, and it finishes far more often when something [goes differently](#off-its-line). It has no tracked reference lap.

[track-1-clean.json](../../src/game/ai/models/track-1-clean.json) is the `best.json` of the run `road-3`: 256 drivers and 350 generations of robust episodes with [the road rule](#the-road-rule), its strict last 80 m, `score-v2` and a lap weight of 2, started from `track-1-robust.json` with seed 8. It comes from generation 338. Its centre never leaves the road on the plain lap, which takes 66.09 s. It has no tracked reference lap either. [The three drivers](#the-three-drivers) compares them.

It replaced the driver of the run `road-1`, which is in the git history. [The runs for the clean driver](#the-runs-for-the-clean-driver) says what that cost.

To replace a model, copy the `best.json` of a better run over it, and for `track-1.json` its `best-lap.json` too. Then name the run and its numbers here. Only development code may load them, through a dynamic import behind `import.meta.env.DEV`, so that the production build leaves them out.

## Off its line

```sh
npm run ai:robust
npm run ai:robust -- --model .tmp/ai/runs/night-1/best.json
```

The command drives a model through the plain lap and 96 other drives, 32 of each kind. Without `--model` it takes `track-1.json`. The same `--suite` number, 1 by default, always gives the same drives. Another number gives other ones.

| Kind | What is different |
| --- | --- |
| `standing` | The car stands in neutral somewhere on the route, up to 60 % of the half width off the centreline and up to 15° off its direction. |
| `rolling` | The same, already moving at 40 to 160 km/h in the lowest gear below 6,500 rpm. |
| `scare` | A normal start. Once in each third of the lap the controls are held for 0.4 to 0.9 s: full steer with throttle, full steer with brake, or the handbrake with or without steer. |

The starts lie evenly over the route up to 200 m before its end, on both branches in turn. Every drive has its own crash seed. The draw does not ask whether a bend can still be taken at the speed of a rolling start.

A car is put down like the lab does it: `createDrive`, and then `createSuspension` and `createFlight` at the new place. A rolling one also gets its velocity along its heading and the revs that its gear has at that speed. The start signal of the game, at second 0, starts the clock, because such a car never crosses the start.

The score of a drive from the way counts from its start. Its metres and its seconds are divided by the share of the route that was left, and then go through [the same formula](#the-score). So every drive is on the scale of a whole route.

### The three drivers

All tracked models, on 2026-12-25 with suite 2, which chose none of them, and without the road rule for any of them:

| | `track-1-robust.json` | `track-1-clean.json` | `track-1.json` |
| --- | --- | --- | --- |
| Name in the lab | *robust*, the default | *clean* | *fast* |
| Plain lap | 59.82 s | 66.09 s | 59.68 s |
| `standing` finished | 31 of 32 | 31 of 32 | 15 of 32 |
| `rolling` finished | 27 of 32 | 30 of 32 | 14 of 32 |
| `scare` finished | 7 of 32 | 13 of 32 | 4 of 32 |
| Together | 65 of 96 | 74 of 96 | 33 of 96 |
| Metres beyond the edge on the plain lap | 58.0 | 0.0 | 28.2 |
| Of those, more than 0.6 m beyond it | 39.3 | 0.0 | 21.7 |
| Furthest beyond the edge in the last 80 m | 4.44 m | never | 4.40 m |
| From the middle of the finish line | 2.0 m | 1.2 m | 4.6 m |
| At the finish | 0.72 m beyond the edge | 0.10 m inside it | 3.11 m beyond the edge |

The drives that `track-1-robust.json` did not finish ended with 1 stalled of `standing`, 2 stalled, 2 offRoad and 1 engine of `rolling`, and 12 stalled, 10 offRoad and 3 wreck of `scare`. Those of `track-1-clean.json` ended with 1 stalled, 1 offRoad and 1 engine, and 10 offRoad, 6 stalled and 3 wreck.

The stretches beyond the edge on the plain lap, in metres of the route, with the furthest distance in each. The edge is that of [the road rule](#the-road-rule):

| Model | Stretches |
| --- | --- |
| `track-1-robust.json` | 301 to 325 (2.70 m), 363 to 382 (1.33 m), 1,954 to 1,963 (0.48 m), 2,273 to 2,297 (4.44 m), 2,299 to the finish (0.72 m) |
| `track-1-clean.json` | none |
| `track-1.json` | 305 to 318 (0.81 m), 2,270 to 2,295 (4.40 m), 2,297 to the finish (3.11 m) |

The clean driver was to become the default if it crossed the finish on the road and took 61.5 s or less. It does the first but is 4.6 s too slow, so the robust one stayed the default.

#### The runs for the clean driver

Three runs looked for a driver that keeps to the road. Their best drivers, judged in the same way:

| | `road-1` | `road-2` | `road-3` |
| --- | --- | --- | --- |
| Started from | `track-1-robust.json` | the driver of `road-1` | `track-1-robust.json` |
| Strict last 80 m, lap weight | no, 1 | yes, 2 | yes, 2 |
| Plain lap | 62.64 s | 67.49 s | 66.09 s |
| `standing`, `rolling`, `scare` finished | 31, 31, 15 | 31, 29, 12 | 31, 30, 13 |
| Together | 77 of 96 | 72 of 96 | 74 of 96 |
| Metres beyond the edge on the plain lap | 5.0 | 0.4 | 0.0 |
| At the finish | 2.58 m beyond the edge | 0.36 m inside it | 0.10 m inside it |

The driver of `road-3` was kept, because it beats that of `road-2` in finishes and time and both cross the finish on the road. Against `road-1` it buys the clean finish with 3.45 s and three finishes of 96. Counting the lap twice did not make up for the strict end.

The robust one copes with other starts, but still loses most laps in which the controls are taken away three times. With suite 1, which chose it, it finishes 17 of those 32. That number flatters it.

### How many scares can be survived

This bounds what training on scares can reach. On 2026-12-25 a scratch script took the 32 scare laps of suite 2, of which `track-1-robust.json` finishes 7. In each of the other 25 it gave the wheel to 512 other drivers in turn: the last generation of `robust-1` and 256 mutations of the model. A car counted as lost when none of them got it 100 m further or to the finish.

| Question | Laps |
| --- | --- |
| Lost 1 s after the last scare that it met | 19 of 32: 2 drives had already ended, 17 were beyond the 512 drivers |
| Lost at the moment that scare ended | 12 of 32 |
| Finished from the start by at least one of the 512 drivers | 31 of 32 |

So by reacting better after the scare alone, the robust driver could save at most 13 of its 25 lost laps, as far as these drivers show, and a saved car can still fail later. The rest has to be won before the scare, by coming to it with another speed or line. The 31 is not what one driver can do, because each lap had 512 tries. Both lost counts are upper limits, because a better driver might save a car that these could not.

The distance from the road does not tell a lost car: some that were 9 to 13 m beyond the edge 1 s after a scare still finished.

The model `track-1.json`, on 2026-12-25 with suite 1:

| Kind | Finished | Median time | Endings of the rest | Mean metres off the road in the last 60 m |
| --- | --- | --- | --- | --- |
| `standing` | 14 of 32 | 32.0 s | 18 stalled | 0.88 |
| `rolling` | 14 of 32 | 28.2 s | 15 stalled, 3 wreck | 0.81 |
| `scare` | 7 of 32 | 65.5 s | 16 offRoad, 4 stalled, 4 wreck, 1 engine | 1.26 |

The mean score is 3,218. The median time of the starts depends on where they lie, so it only compares models on the same suite. The mean metres count the cars that got that far. The plain lap takes 59.677 s and runs up to 4.40 m off the road in the last 60 m.

Of the 61 drives that failed, 23 came to the end of the route and passed beside the finish. [The end of the lap](#the-end-of-the-lap) says why.

### The end of the lap

The route turns 83° to the right about 15 m before the finish. The finish counts up to 5.5 m to each side of its middle. The model `track-1.json` cuts the inside of that bend over the pavement at 110 km/h and crosses the line 4.6 m from the middle. With a slightly different approach it passes beyond the 5.5 m, misses the finish and stalls.

It does not lack any sight of the road. It sees the bend from 150 m on, and past the end of the route `headingAt`, `leftAt` and `rightAt` go on with their last values, which is a straight road. The score makes the cut worth it: at the edge of the road and beyond, a metre costs 0.35 points, so the last 40 m cost 10.5 points, as much as 0.26 s. That was `score-v1`, which `track-1.json` and `track-1-robust.json` learned with. On the plain lap nothing ever punished the small margin. [Robust episodes](#robust-episodes) do, because a missed finish costs thousands of points.

They moved the place where the car crosses the line, not the cut itself. The robust model crosses 2.0 m from the middle, which leaves it 3.5 m to spare instead of 0.9 m. It still runs up to 4.44 m off the road in the last 60 m.

The clean model takes the bend on the road and much more slowly, at about 50 km/h. It crosses 1.2 m from the middle, which leaves it 4.3 m to spare. The driver of `road-1` took it at about 80 km/h, ran wide to the left and crossed 4.0 m from the middle.

## Watch it in the game

1. Run `npm run game:dev` and open the game.
2. Press **F2**, open the **AI driver** section and tick **Let the AI drive**. This works in the menu and during a drive.
3. Start a drive as usual.

**Driver** picks the model: *robust, recovers*, which is the default, *clean, mostly on the road*, or *fast, one line*. The picked one takes over from the next tick, also during a drive.

The section also shows the time of the last finish of the picked driver. While the box is ticked, the keyboard and the shifter do nothing to the car. Without the tick the player has the controls again from the next tick on. A new drive starts with a fresh policy, and a car that the lab has moved finds its place on the route again.

[ai-driver.ts](../../src/game/dev/ai-driver.ts) stands between the clock and the `tick` of the client. It replaces the input and the shift of the player with those of the model, through the code that the trainer uses, and changes nothing else. The client passes it every tick only in development. The [adapter suite](../../tests/game-ai-driver.test.mjs) checks that it gives the same frames as `runEpisode` for a whole lap.

The lever of the shift indicator belongs to the player and does not follow the gears of the AI driver. It goes to the gear of the car when the box changes.

On 2026-12-25 the fast driver finished four of four whole laps in Chrome, each in 58.515 s and without a contact. The game starts its clock with the signal at 3 s, about 1.5 s after this driver has crossed the start. With that clock the headless lap takes 58.181 s. The remaining 0.33 s fit the [bridge](#differences-from-the-browser), where the two grounds differ, but that was not isolated.

Later that day each driver drove one lap in the browser pane of the desktop app. The pane was hidden, so a timer called the frames instead of the screen. The robust one took 58.060 s and the fast one 58.515 s again. Neither damaged the car. Both cut the last bend over the pavement and crossed the finish with wheels off the road, and afterwards the readout of the lab showed a scrape of a young tree at 0 km/h. On the fast lap it appeared only after the finish. On the robust one its moment was not recorded. The headless laps end at the finish and have no contact.

The clean driver of that time, from `road-1`, then drove one lap there in the same way, in 61.070 s, where its headless lap takes 60.932 s with the clock of the game. It had no contact up to the finish. It took the last bend on the road apart from up to 0.6 m on its inside, then ran wide over the grass and the pavement on the left. It crossed the finish 3.3 m beyond the edge and 4.8 m from the middle, so only 0.7 m from missing it.

The present clean driver, from `road-3`, drove one lap there too, in 64.967 s and without a contact. Its centre was never beyond the edge of the road, and it crossed the finish on the road, 0.7 m from the middle. The headless lap takes 64.179 s with the same clock. The browser lap falls behind bit by bit, by 0.15 s at 400 m and 0.7 s at 1,900 m. It also ended with an engine damage of 0.06, where the headless one has none. The cause was not isolated.

### Race against its ghost

Tick **Ghost car** in the same section to race against the driver instead of watching it. It does not need **Let the AI drive**, and it is off again after a reload, like the rest of the lab. From the next start on, a second car stands on the spot of the player's. It sets off with the third beep, whatever the player does. **Driver** picks who drives it, from the next tick on.

The ghost is pale blue and seen through, without a driver or a shadow. It fades out where it is within 3 m of the player's car, because both start on the same spot. It has no collision with the player, and leaves no marks, debris, smoke or sound.

[ghost.ts](../../src/game/dev/ghost.ts) gives it a drive of its own, on the ticks of the player, so that it pauses and slows down with the game. It drives on when the player has finished, and stays where it crosses the line. It reads the obstacles of the game but cannot change them. What a drive knocks over is noted in that drive, so everything still stands for the player.

Its clock starts with the signal. The headless laps take 61.154 s for the robust driver, 67.179 s for the clean one and 61.181 s for the fast one. These are longer than the plain laps, which count from the start crossing. On 2026-12-25 the robust ghost took 61.061 s in Chrome. The [ghost suite](../../tests/game-ghost.test.mjs) checks the wait, the lap and that the player's drive is the same with and without it.

## Differences from the browser

The [world suite](../../tests/ai-world.test.mjs) pins the number of obstacles of each kind. On 2026-12-25 all 6,275 obstacles matched those that the running client had built, in number, order, kind, place and size. The ground was identical at 196 points of the route off the bridge, and the surface at every point.

On the bridge the client measures the drawn asphalt, while the headless world adds a constant 7.5 cm. Over a grid of the deck and its approaches the two differ by 4 mm at the median, 3.3 cm at the 95th percentile and 5.6 cm at most. A recorded lap can therefore part from the browser from the bridge on, until both use [the same surface](drive-replays.md#make-the-same-ground-available).

`world.ts` repeats the calls of `loadMap` and of the client, because neither can run without a page. When one of them gets a new kind of obstacle, add it there too. The finished collision work changed what crashes do, but not the obstacles that the client adds when the game loads, so `world.ts` and its counts stayed as they were. That was checked in the source and by the counts, without comparing with a browser again.

## The first runs

All runs in this section used `shift-events`.

Three short runs of 128 drivers and 40 generations proved the trainer on 2026-12-25, with node 22.24 on 4 cores. Each took about a minute and a half, at 107,000 to 133,000 ticks a second and core, about 1,000 times real time.

| Seed | Furthest metre at generation 0, 5, 10, 20 | First finish | Best time | Best driver on 24 fresh seeds |
| --- | --- | --- | --- | --- |
| 1 | 65, 414, 2301, 2301 | generation 10 | 101.4 s | finishes 11 |
| 2 | 316, 415, 1087, 2301 | generation 21 | 90.9 s | finishes 20 |
| 3 | 62, 403, 882, 2301 | generation 22 | 106.8 s | finishes 16 |

These drivers are no final result. They hold fifth gear for nine tenths of the way, never pull the handbrake and strike a wall or a young tree on every lap. These runs tested each champion on three other seeds only. That was too few: the best driver of the first run finished on all three and on less than half of 24 others. The trainer now uses 16.

The first long run had 256 drivers and 600 generations with seed 1. Its champion finishes on all 16 seeds, in 72.2 s on average. It shifts up to fifth in the first 5 m, never changes gear again and never pulls the handbrake. With `shift-events` the network has to time every single shift, which is hard to evolve. That is why `gear-target` exists and is the default.
