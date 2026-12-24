# Source

[main.ts](main.ts) is the browser entry point loaded by [index.html](../index.html). It mounts the [creation viewport](editor/README.md).

The [game entry](../game/index.html) loads the [game bootstrap](game/main.ts), which downloads the map and mounts the [driving client](game/client.ts).

The [driving model](game/dynamics.ts) handles the engine, five-speed gearbox and tyre forces. [Suspension](game/suspension.ts) samples the ground at each wheel. The [driving clock](game/clock.ts) advances fixed simulation steps. The [shifter](game/shift-indicator.ts) maps short mouse strokes in CSS pixels to a magnetic H gate and engages the indicated gear on release. The [instruments](game/instruments.ts), [chase camera](game/chase.ts), [tyre marks](game/skid-marks.ts), [exhaust](game/exhaust.ts) and [vehicle sound](game/sound.ts) present the simulated state. A broken engine draws its outcome from the seeded [failure catalogue](game/failure.ts), and the [failure effects](game/failure-effects.ts) play it with one [show](game/failure-shows.ts) each. Outcomes that go well together can set off a [combo](game/combos.ts) with a [show of its own](game/combo-shows.ts), and every failure gets a few small [touches](game/extras.ts). The development server adds a [failure lab](game/dev/failure-lab.ts) to trigger each one. Smoke, flames and sparks share one bounded [particle pool](game/particles.ts). Loose [engine parts](game/engine-parts.ts) come from a [debris pool](game/debris.ts), and spilled oil is a [ground ribbon](game/ground-ribbon.ts). [Race music](game/race-music.ts) plays the supplied cover from track selection.

The [characters](characters/) folder builds low-poly people from rings, joints and poses, starting with [Pamela](characters/pamela.ts). The [starter](game/starter.ts) places her on the start crossing, and the [character guide](../docs/architecture/characters.md) explains how to make another one.

[rally-car.ts](rally-car.ts) builds the rally hatch with its nose along local −Z. Call `roll(metres)` with signed travel and `setSteering(radians)` with front wheel yaw (positive left). The caller positions the returned group.
