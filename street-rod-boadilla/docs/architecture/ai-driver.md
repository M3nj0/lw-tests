# The AI driver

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
| `--episodes` | `lap` | `robust` adds [other drives](#robust-episodes) to the plain lap. |
| `--from` | none | A model file. The first drivers are four copies of it and mutations of it, instead of random ones. The run takes its policy and settings. |
| `--resume` | off | Go on with an existing run, with its population, seed, policy, episodes and settings. |

Ctrl+C stops after the current generation. A run that was interrupted at any moment and then resumed gives the same result as a whole one. `ai:watch` prints the last 20 generations, or as many as `--lines` says. An asterisk marks a new best driver.

Train again after a change of the driving model, the collisions or the map. The model file names the commit that it learned on.

## How it works

The code that a browser could run is in `src/game/ai/`. The commands and everything that needs node are in `tools/ai/`.

| File | What it does |
| --- | --- |
| [world.ts](../../src/game/ai/world.ts) | Builds what the client builds for the simulation, with the same builders in the same order. [node-world.mjs](../../tools/ai/node-world.mjs) reads the files from `public/`. |
| [session.ts](../../src/game/ai/session.ts) | One drive. Its `step` takes a frame of the [replay format](drive-replays.md#one-simulation-boundary) and does to the simulation what a tick of the client does. |
| [route.ts](../../src/game/ai/route.ts) | The centreline in metres for both branches of the roundabout, 2,301 and 2,331 m, with the width of the road. |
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
centre   = mean over the travelled metres of min(1, |offset| / half width)²
score    = progress × (1 − 0.35 × centre)
finished:  score += 1000 + 40 × (150 − seconds)
```

Crashes cost what they cost in the game and nothing else. A finish within 150 s beats every car that does not finish. On the same line that holds up to 175 s. A finish later than that is worth less than stopping just before it.

| Ending | When |
| --- | --- |
| `finished` | It crosses the finish within the last 10 m of the route. |
| `shortcut` | It crosses the finish without the whole route. It gets no bonus. |
| `engine` | The engine has failed. |
| `wreck` | The crash has stopped the engine, the wreck lies still, or the driver has left the car. |
| `stalled` | Less than 3 m in the last 4 s, after the first 5 s. |
| `backwards` | 15 m back from its furthest point. |
| `offRoad` | More than 8 m beyond the edge of the road for 2 s. |
| `timeout` | 180 s. |

`shortcut` is needed because track 1 has no checkpoints and its finish lies 28 m from the exit of the roundabout, about 400 m after the start.

## A generation

All drivers of a generation drive with the same seed, and each generation has another one. The best four go on unchanged. The best fifth are the parents of the rest. Half of the children mix the weights of two parents, and all of them mutate. The size of the mutation belongs to the driver and mutates too. The best driver then drives with 16 other seeds, and it becomes the best of the run only if the mean of those beats the earlier ones.

### Robust episodes

With `--episodes robust` every driver of a generation drives the plain lap and three more drives, one of [each kind](#off-its-line). They are drawn anew for each generation and are the same for all its drivers. A driver is worth the score of its lap plus the mean score of the other three. Those are on the scale of a whole route, so a second on the lap counts as much as before.

The best driver of the generation then drives the plain lap and all 96 drives of suite 1, and is worth the same sum. It becomes the best of the run only if that beats the earlier ones. Its scores are about twice those of a run on laps, so the two do not compare. Because suite 1 chooses the best of the run, judge that driver with another suite, such as `npm run ai:robust -- --model <file> --suite 2`.

The mutations of a `--from` model start at sizes between 0.01 and 0.15, spread evenly by their ratio. The observation is still `obs-v1`, so any model of that version can be a start.

## What a run leaves

| File | Content |
| --- | --- |
| `progress.jsonl` | A line for each generation: scores, furthest metre, finishers, best time, endings, the champion on the other seeds, ticks per second and core, seconds. After robust episodes the finishers and the endings are those of the plain lap, `others` counts the finishers of the three other drives, and the champion has its lap time and its finishes of each kind in the suite. |
| `best.json` | The model: `schema`, `observation`, `layers`, `config`, `weights` and `training`. In `training` the score and the time are the means of the 16 other seeds, and the time is null if one of them did not finish. After robust episodes it says so, and holds the score of the lap and the suite, the time of the lap and the seeds of all 97 drives. |
| `best-lap.json` | The reference lap of the same driver on the seed of its generation. |
| `population.bin`, `state.json` | What `--resume` needs. |

The reference lap has two parts. `recording` holds the frames as spans in the [portable format](drive-replays.md#portable-recording). It is a subset of that proposal: `initial` holds the seed, `identity` the commit and the runtime, and `checks` the plain place, heading, speed, revs and gear every 600 ticks and at the end. Digests and the complete initial state are still missing. The other part is for comparing a player later. `metres` has a row for each metre with the seconds of the drive, speed in m/s, gear, revs, metres off the centreline, throttle, brake and handbrake. `shifts` lists every change of gear with its metre, the gears, and the revs and the speed just before it.

## The champions

`src/game/ai/models/` keeps the drivers that are worth keeping. [track-1.json](../../src/game/ai/models/track-1.json) is the `best.json` of the run `real-3`, which used `gear-target`. It comes from generation 557 and finished on all 16 seeds, in 59.7 s on average. The seed only decides what crashes and engine failures do, and this driver touches nothing, so those 16 drives are the same drive. They say nothing about how it copes with a different start or a push. [track-1-lap.json](../../src/game/ai/models/track-1-lap.json) is the `best-lap.json` of the same run.

[track-1-robust.json](../../src/game/ai/models/track-1-robust.json) is the `best.json` of the run `robust-1`: 256 drivers and 400 generations of [robust episodes](#robust-episodes), started from `track-1.json`. It comes from generation 399. Its plain lap takes 59.82 s, 0.14 s more, and it finishes far more often when something [goes differently](#off-its-line). It has no tracked reference lap.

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

Both tracked models, on 2026-12-25 with suite 2, which chose neither of them:

| Kind | `track-1.json` finished | `track-1-robust.json` finished | Endings of the rest of `track-1-robust.json` |
| --- | --- | --- | --- |
| `standing` | 15 of 32 | 31 of 32 | 1 stalled |
| `rolling` | 14 of 32 | 27 of 32 | 2 stalled, 2 offRoad, 1 engine |
| `scare` | 4 of 32 | 7 of 32 | 12 stalled, 10 offRoad, 3 wreck |
| Together | 33 of 96 | 65 of 96 | |

The robust one copes with other starts, but still loses most laps in which the controls are taken away three times. With suite 1, which chose it, it finishes 17 of those 32. That number flatters it.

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

It does not lack any sight of the road. It sees the bend from 150 m on, and past the end of the route `headingAt`, `leftAt` and `rightAt` go on with their last values, which is a straight road. The score makes the cut worth it: at the edge of the road and beyond, a metre costs 0.35 points, so the last 40 m cost 10.5 points, as much as 0.26 s. On the plain lap nothing ever punished the small margin. [Robust episodes](#robust-episodes) do, because a missed finish costs thousands of points.

They moved the place where the car crosses the line, not the cut itself. The robust model crosses 2.0 m from the middle, which leaves it 3.5 m to spare instead of 0.9 m. It still runs up to 4.44 m off the road in the last 60 m.

## Watch it in the game

1. Run `npm run game:dev` and open the game.
2. Press **F2**, open the **AI driver** section and tick **Let the AI drive**. This works in the menu and during a drive.
3. Start a drive as usual.

**Driver** picks the model: *robust, recovers*, which is the default, or *fast, one line*. The other one takes over from the next tick, also during a drive.

The section also shows the time of the last finish of the picked driver. While the box is ticked, the keyboard and the shifter do nothing to the car. Without the tick the player has the controls again from the next tick on. A new drive starts with a fresh policy, and a car that the lab has moved finds its place on the route again.

[ai-driver.ts](../../src/game/dev/ai-driver.ts) stands between the clock and the `tick` of the client. It replaces the input and the shift of the player with those of the model, through the code that the trainer uses, and changes nothing else. The client passes it every tick only in development. The [adapter suite](../../tests/game-ai-driver.test.mjs) checks that it gives the same frames as `runEpisode` for a whole lap.

The lever of the shift indicator belongs to the player and does not follow the gears of the AI driver. It goes to the gear of the car when the box changes.

On 2026-12-25 the fast driver finished four of four whole laps in Chrome, each in 58.515 s and without a contact. The game starts its clock with the signal at 3 s, about 1.5 s after this driver has crossed the start. With that clock the headless lap takes 58.181 s. The remaining 0.33 s fit the [bridge](#differences-from-the-browser), where the two grounds differ, but that was not isolated.

Later that day each driver drove one lap in the browser pane of the desktop app. The pane was hidden, so a timer called the frames instead of the screen. The robust one took 58.060 s and the fast one 58.515 s again. Neither damaged the car. Both cut the last bend over the pavement and crossed the finish with wheels off the road, and afterwards the readout of the lab showed a scrape of a young tree at 0 km/h. On the fast lap it appeared only after the finish. On the robust one its moment was not recorded. The headless laps end at the finish and have no contact.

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
