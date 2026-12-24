# Effects playbook: how the engine failures were built

Read this before designing crash or explosion effects. It records how the engine failures were developed, as the example to repeat for lampposts, walls and other impacts. It keeps only what transfers. The [vision](vision.md) says what the maintainer wants, and the [engine failures](architecture/engine-failures.md) page describes the finished system.

## What was built

The car got [twin exhausts](../src/game/exhaust.ts) with smoke and backfires. When the engine breaks, the game draws from [16 outcomes](architecture/engine-failures.md#catalogue), 10 normal and 6 rare, by how violent the cause was. [11 combos](architecture/engine-failures.md#combos) play when outcomes of one failure react to each other, and [6 small touches](architecture/engine-failures.md#small-touches) vary any failure. A [development lab](architecture/engine-failures.md#failure-lab) triggers each of them. The [game guide](game.md#when-the-engine-blows) describes them for the player, and [FX-01](../.agents/investigations/fx-01.md) holds the research and the evidence from the screen.

## The pattern

| Step | What it is | Where |
| --- | --- | --- |
| 1. Catalogue | Every outcome is a row: a fixed bit, normal or rare, a weight for each tier, what it excludes and whether it ends the engine. A new variant is a new row. | `catalogue` in [failure.ts](../src/game/failure.ts) |
| 2. Severity | One number from 0 to 1, computed from the cause. Here: limiter or forced shift, the revs forced on the engine and the road speed. Any gear forced past twice the maximum revs, 15,400 RPM, is extreme. For a crash it would be the impact speed and the point of impact. | `failureSeverity`, `failureTier` |
| 3. Seeded draw | Weighted picks from a named generator whose state is a field of the drive. The outcomes are a bit mask on the drive. One generator output, `failureSeed`, gives every continuous detail as a hash, `failureParam(seed, index, slot)`. | `drawFailure`, and `blowEngine` in [dynamics.ts](../src/game/dynamics.ts) |
| 4. More rare ones with severity | Never a rare outcome below the extreme line. Above it `rareCount` rises from 1 to all 6. | `rareCount` |
| 5. Staging in time | `failureMoment` says when the blow of each outcome lands. With all six: the slide, the bonnet and the fire lines at 0 s, the engine at 0.15 s, the blast at 0.45 s, the tank at 1.2 to 2.5 s. They read as one scene. | `failureMoment` |
| 6. Physics in the tick | Anything that changes where the car goes is a pure function of the mask, the seed and the age of the failure, applied on the 120 Hz tick. It reads no clock and no `Math.random`. | [dynamics.ts](../src/game/dynamics.ts), [suspension.ts](../src/game/suspension.ts) |
| 7. Shows | One show per outcome, with `start` and `frame`. It reads the drive and never writes it. It may use `Math.random`. | [failure-shows.ts](../src/game/failure-shows.ts), [failure-effects.ts](../src/game/failure-effects.ts) |
| 8. Combos | A row with the outcomes it needs, a chance and the shows it replaces. The roll is a hash of the failure seed. It takes no number from the generator, so a combo never changes which outcomes are drawn. | [combos.ts](../src/game/combos.ts), [combo-shows.ts](../src/game/combo-shows.ts) |
| 9. Small variations | Up to two touches per failure, hashed from the seed and left out where an outcome already shows the same. Presentation only. | [extras.ts](../src/game/extras.ts), [extra-shows.ts](../src/game/extra-shows.ts) |
| 10. Restore | `effects.reset()` empties every pool, silences the lasting sounds and calls `car.restore()`, which puts every part back and cleans the soot. The client calls it on the way to the menu and at every new drive. | [vehicle.ts](../src/game/vehicle.ts), [client.ts](../src/game/client.ts) |

Rules that held the pattern together:

- **Bits are fixed for good.** Outcomes, combos and touches each get the next free bit. Changing the generator, a weight, an exclusion or the draw order changes what a recorded drive does.
- **One owner per thing.** The first show that wants the bonnet takes it. Fires in one place burn like the strongest. The strongest camera move wins on each channel.
- **The lowest tier stays small.** Check every addition against the mildest cause.

## Building blocks to reuse

Each exists from the start of the game. A failure creates no geometry, material or texture.

| Block | File | What it gives |
| --- | --- | --- |
| Particles | [particles.ts](../src/game/particles.ts) | One pool of 2,048 billboards in one draw call: smoke, sparks and glows. Bursts go through `particles`. Anything that keeps emitting goes through `stream`, which thins out above 1,100 live particles. |
| Named parts | [engine-parts.ts](../src/game/engine-parts.ts) | Low-poly pistons, rods, a carburettor and more, about 1.5 times life size so that they read. Crashes have their own [stone parts](../src/game/stone-parts.ts) in the same pool. |
| Debris pool | [debris.ts](../src/game/debris.ts) | One batch of 96 loose parts that fall, bounce, rest and shrink away. |
| Flying props | [props.ts](../src/game/props.ts) | Up to 4 pieces of the car itself in flight. `detach` hands a piece over, and a guided prop lands a set distance behind the car, in the picture. |
| Fireballs | [fireball.ts](../src/game/fireball.ts) | 3 spheres torn by moving noise, from white-hot to soot. |
| Flash | [flash.ts](../src/game/flash.ts) | Light over the whole picture, drawn in the scene and not in the HUD. At most 35%, once a second. |
| Ground decals | [ground-decals.ts](../src/game/ground-decals.ts) | 8 marks on the road: a ring of dust, a glow, a scorch. |
| Ground ribbons | [ground-ribbon.ts](../src/game/ground-ribbon.ts) | Strips that follow the road: oil, and fire that burns out to a scorched line. |
| Skid marks | [skid-marks.ts](../src/game/skid-marks.ts) | Rubber and squeal from every wheel's `skid`. A locked or sliding wheel gets them without more work. |
| Show helpers | [failure-shows.ts](../src/game/failure-shows.ts) | `burn` for any lasting fire, `torch` for a burning piece in flight, `sparks`, `launch`, `fling`. |
| Camera director | [chase.ts](../src/game/chase.ts) | `direct(beat)`: a shake and seven channels, `push`, `rise`, `slide`, `yaw`, `roll`, `look` and `fov`, each with attack, hold and release. Offsets go on top of the chase pose. |
| `explode` | [failure-shows.ts](../src/game/failure-shows.ts) | The boom, a shake that does not shrink with severity, and the outcome's own camera move. Strengths 0 to 2. Every explosion goes through it. |
| Boom and bangs | [sound.ts](../src/game/sound.ts) | A four-layer boom that ducks the engine. A smaller one within 1.2 s of a bigger one adds only its crack. Bangs that start together keep the loudest of each part. |
| Lasting sounds | [failure-effects.ts](../src/game/failure-effects.ts) | Steam, scrape and fire: the loudest request of each frame wins. A show asks in every frame and sends 0 when it stops. |
| Reduced motion | `context.reduced` | No camera offset, no flash, no glow. Smoke and flames stay. |

## The development lab

The [lab](../src/game/dev/failure-lab.ts) blows any set of outcomes at a chosen severity, draws a real failure for five reference situations, forces each combo and each touch, arms outcomes for the next real failure, places the car at 220 km/h in fifth and repairs the engine. Its readout names what played and counts live particles, loose parts and draw calls.

- **It stays out of production.** The client imports `src/game/dev/` only behind `import.meta.env.DEV`. After `npm run game:build`, `grep -rl "srb-failure-lab" dist-game` prints nothing. It is the one place where development text may go on screen.
- **Everything must be forceable.** A rare outcome cannot be reviewed by driving until it shows up. The lab and the tests force through the same fields of the drive: `failurePlan`, `comboPlan` and `extraPlan`.
- **The maintainer reviews from it.** Write every acceptance criterion as lab steps, and say in each delivery which button shows the change.

## The process that worked

1. **Roles.** The strongest model designs and reviews, and a general model implements, as in the [division of roles](../DEVELOPMENT.md#design-implementation-and-review).
2. **Research first.** What film crews do, what real engines do and which real-time techniques fit, recorded in FX-01. The normal outcomes are the real failures, and the rare ones are the film versions.
3. **An overview and short tickets.** The overview holds what the tickets share. Each ticket is one visible piece: what the maintainer sees, the exact change with starting numbers, the failing test to write first, acceptance steps from the lab and the risks. They were working files outside the repository. What lasts from them is in the architecture page, in FX-01 and in the [development log](../.agents/notes/README.md).
4. **The first ticket early.** The exhausts and the particle pool went out before the rest was written, so implementation started while the design went on.
5. **One commit per visible piece** on the maintainer's local `main`, without a push, with a note that says what to look at and how to trigger it. See [working with the maintainer](../DEVELOPMENT.md#working-with-the-maintainer).
6. **Reviews in batches.** An independent agent reviewed each group of deliveries against its tickets: three reviews for the 16 outcomes, and a fourth for the combos. The third also checked the whole feature against the maintainer's own words, line by line.

What the reviews caught:

| Finding | Fix |
| --- | --- |
| Two bangs in one frame: the last one silenced the others, so a backfire with a head gasket was almost silent. | Keep the loudest of each part. |
| A dying engine ignored a gear forced past 15,400 RPM, against the maintainer's rule. The ticket had asked for that. | A forced over-rev blows it once more. |
| Under reduced motion the flash still showed for one frame. The test passed because it called the steps in the opposite order to the game. | Guard the call, and test in the real order. |
| Limping cost 53% and 84% of the pull, not the 50% and 80% he asked for. | Exact values. |
| Shakes of 0.12 and 0.3 moved the picture by 1 pixel. | A new shake law, below. |
| A camera move froze at the finish line. | It runs out. |
| The architecture page still explained the extreme tier through his example, and the maximum revs had three copies. | State the rule, and share one constant. |
| Three combo and touch shows stopped asking for a lasting sound without sending 0, so the hiss or scrape stayed on until the menu. | Send 0, and test what is still on 45 s later. |
| A combo shot the exhaust off in limiter failures, which have to stay small. | A lowest severity for each combo. |
| The HUD test that a ticket asked for was never written. | The [HUD suite](../tests/game-hud.test.mjs). |

Scripted checks that paid off:

| Check | What it proved |
| --- | --- |
| The same drive with the presentation attached, at 30, 60 and 144 frames a second, and detached | Shows never write the drive: 111 of 111 runs equal. |
| Draw sweeps over every gear and every km/h, and 840,000 draws below the line | "Extreme" and "past the line" never disagree. No rare outcome below it. |
| Restore after 158 sets of outcomes, stopped at 1, 3.5 and 20 s | The car equals a fresh one and every pool is empty: 0 of 474 left anything behind. |
| HUD files compared byte for byte with the baseline | Nothing was added to the game screen. |
| Stability of every set of rare outcomes at 60, 140 and 220 km/h | The car always ends on its wheels with finite values. |
| Counted particles, parts and draw calls | All six rare outcomes at once keep 1,204 of 2,048 particles and 42 of 96 parts alive. |
| Audio rendered offline | The boom stands 10 to 12 dB over the engine. Nobody had heard it. |

## Lessons

- **Judge everything from the chase camera.** It sits 6 to 9 m behind the car and about 3 m up. The closed bonnet is invisible. An effect must rise above about 1.3 m, leave the car's outline sideways or end up on the road behind the car.
- **Design numbers are wrong until they are seen.** The implementer calibrated each one on stepped stills:

  | Design | On screen | What worked |
  | --- | --- | --- |
  | Dark smoke of shade 0.2 | Lighter than the asphalt | 0.02 to 0.03 |
  | Smoke keeps 20 to 30% of the car's speed | It passed the camera before it spread | 60 to 90% |
  | Parts land 5 to 6 m behind the car | Below the picture | 3.4 to 3.6 m |
  | Folded wheels 0.22 m out | Hidden by the body | 0.7 m |
  | 60 flames a second | Separate blobs | 150 |
  | Shake offset from the square of the trauma | Under 4 cm | `0.5 * trauma^1.5` m, and `0.7 + 0.3 * strength` for every explosion |

- **The implementer calibrates and declares.** Every departure from a ticket goes in the report with its reason. The reviewer accepts or rejects each one. Undeclared ones were the findings that cost most time.
- **Tickets must be short and early.** The combo tickets arrived after the code. The implementer had built all eleven from a proposal of 1,400 words, and four tickets of 9,400 words went unused.
- **Ask when his words can be read two ways.** "The six most extreme" was built as one to three of the six, with all six one time in eight. A decision card with three options settled it late: more with speed, all six at 220 km/h.
- **Turn each ruling into a rule or a test the same day.** A warning added to the HUD had to be removed. The HUD rule then went into [AGENTS.md](../AGENTS.md) and into a suite.
- **Say what the cloud cannot verify.** Frame time on a real GPU, sound by ear and the feel of the game on the real map. Reports listed them as pending, and the maintainer judged them from the lab.

## The maintainer's rulings

These stand for crashes too.

- Do exactly what he asks. When he is away, decide and report every departure.
- The HUD is his. Add no text and no element to the game screen.
- What flies must be recognisable low-poly parts, never coloured polygons.
- Every explosion has a spectacular sound and shakes the camera.
- Play with the camera on impacts: shake it, move it in, rotate it or move it to one side.
- Maximise the combinations, so that it feels like many more and the player says "did you see what happened this time?"
- Rare things belong to extreme situations, set by a general rule and not only by his example.
- Deliver visible pieces as they are ready, and tell him when there is something to see.
- Leave GPU measurement for now, but waste nothing.
- Map attribution stays in the documentation and off the game screen.

## For crashes

**Transfers unchanged:** the ten steps, every building block, the lab, the process and the rulings.

**New and undecided:**

- Collision detection. Done since: see [collisions](architecture/collisions.md).
- Damage on both sides. The vision asks for a mark on what is hit, so each kind of object needs its own catalogue next to the car's.
- The severity inputs: the ranges of impact speed and the points of impact.
- The [open decisions](vision.md#open-decisions) of the vision.
- Recorded drives. The [replay proposal](architecture/drive-replays.md) still awaits review, so no generator has needed a new ID yet.

**Order to start in:**

1. Read the vision and this page. Ask the maintainer the open decisions that block the first object, with a decision card each.
2. Open a new record in the [investigation journal](../.agents/investigations/README.md) for the research.
3. Write the overview and the first ticket: collisions, and a lab that can force an impact at a chosen speed and point.
4. Build one object from start to finish, the lamppost of the vision, one outcome per commit.
5. Review in batches, then add the combos and the variations last.
