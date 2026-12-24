# Saved drives, replay and AI driving

**ASTRA design proposal · 2026-12-23 · Awaiting review**

Save a drive as its starting state and the commands the simulation consumed. Play it back through the same driving model. Let an external driver choose the next commands one step at a time, then open its recording in the game.

## What gets saved

Start at the handoff from pull-out to driving. State `S[0]` is the staged car in neutral, four metres before the start. Include keys held during pull-out in the first applied frame. The orbit, menus and automatic departure belong to presentation. Leaving during departure produces no drive.

| Saved status | Exclusive end boundary `N` |
| --- | --- |
| `finished` | Immediately after the first tick that sets `finishedAt`. |
| `stopped` | The driver explicitly ends the drive, including Escape to menu or an agent stop. |
| `unfinished` | A copy saved during play, an interrupted recording or the last recoverable prefix. |

Save a copy at a tick boundary without interrupting play. A stationary car, failed engine, missed gate or departure from the road leaves the drive active. Keep steering and braking available. Never snap to the route or reset off-road.

**Replay** consumes exactly ticks `[0,N)` and displays the resulting state. Disable live driving input. Playback pause, speed, seek and exit affect the viewer only. **Resume** can come later. Fork a verified stopped or unfinished drive at `S[N]`, preserve its prefix and parent ID, clear pending device input and let the new driver supply the next frame. Keep the original immutable.

## One simulation boundary

Extract the driving part of [client.tick](../../src/game/client.ts) into a synchronous, renderer-independent session. Only one source owns a session at a time. Browser controls, a replay decoder and an AI adapter all supply this v1 frame.

| Field | Meaning |
| --- | --- |
| `steer` | `-1` left, `0` straight, `1` right. Opposing keys cancel. |
| `throttle`, `brake`, `handbrake`, `clutch` | Boolean held levels. True clutch means pedal down. Preserve simultaneous inputs and let the drivetrain resolve them. |
| `shift` | Optional one-shot selector release to `-1` (R), `0` (N) or `1…5`. Omission keeps the current gear. |

1. Keep wall time in the live [clock](../../src/game/clock.ts). At each tick start consume eligible events in order, taking the last held state and last queued shift independently. Normalize omitted held flags to false. Snapshot the resulting frame immediately before applying it. Discard frames for callbacks after finish.
2. The [shifter](../../src/game/shift-indicator.ts) maps press, movement and release to clutch levels and a gear request. Cancellation or lost capture releases the clutch with the current gear. Preserve a queued release even if the selector reopens in the same tick. A shift represents the gesture's outcome, so a whole prior tick of clutch hold is unnecessary. Keep the UI lock preview. Validate programmatic input against the same domains and use the same [direction lock and engagement](../../src/game/dynamics.ts) for every source.
3. For tick `t`, call `requestShift` once if `shift !== undefined`, then [stepDrive](../../src/game/course.ts) once with `tickSeconds = 1/120`. Commit the consumed frame and `S[t+1]` together. Retain requests rejected at this boundary, so replay can check the rejection. Never write the requested gear directly to the car.
4. Derive fork choice, ordered checkpoints, forward crossings and fractional start and finish times from the model. Compare recorded results with recomputed ones. The [finish screen](../game.md) shows `finishedAt - startedAt` in both modes.

On blur, hidden tab, lost context or a clock stall beyond its 500 ms limit, freeze the tick count. Clear pending events, selector and held controls. Restart the live clock with fresh input. Optional pause markers reference the next tick and cost zero simulation time. Never encode a wall-time gap as coasting. Keep camera interpolation, marks, gauges, audio and scenery animation downstream of committed state. Give any future simulation randomness its own versioned generator and recorded state, independent of presentation and model sampling. [Engine failures](engine-failures.md) already use one.

## Make the same ground available

The [map loader](../../src/game/map-assets.ts) returns an asset reader. Expose the [manifest version](../../src/game/map-manifest.ts) alongside it. Today the client constructs [driving ground](../../src/game/ground.ts) with renderer ray hits before `map.whenReady(650)`. Omitting the callback uses a constant 0.075 m lift. Those paths can differ over the bridge.

Build one immutable physics surface for both hosts. Share the [grid interpolation](../../src/editor/terrain.ts), [deck correction](../../src/editor/corridor-profile.ts), tile coverage and existing hole handling. Bake the current resolved bridge lift grid once from the reference geometry as a versioned Float32 asset. Compare it with the current browser sampler before switching. Include the grid, elevations, coverage, survey and sampler version in a surface digest. Preserve [wheel recovery](../../src/game/suspension.ts) over missing terrain.

Await validated track, physics assets and surface identity before creating the drive or accepting commands. Fail preparation on missing required data. Keep visual tile readiness separate. Loading order, camera position and a cache miss must never change wheel heights.

## Portable recording

Use one UTF-8 JSON document for browser export, import and agent tools. A short excerpt shows a driver holding the clutch for 12 ticks, selecting first and accelerating for 48 ticks, then stopping the recording.

```json
{
  "schema": 1, "hz": 120, "track": "track-1-v1-draft", "mode": "practice",
  "frames": [
    {"ticks":12,"steer":0,"throttle":false,"brake":false,"handbrake":false,"clutch":true},
    {"ticks":48,"steer":0,"throttle":true,"brake":false,"handbrake":false,"clutch":false,"shift":1}
  ],
  "end": {"tick":60,"status":"stopped"}
}
```

Each span repeats the held levels. Apply its shift on the first tick only. Start a new span on every shift, even when the levels match. The full file also requires these fields.

- `identity` contains the simulation build digest covering rules, tuning and dependencies, runtime identifier, map manifest version, track content digest and surface digest.
- `initial` contains the complete numeric and boolean drive state, including all wheels, suspension, drivetrain, damage, clocks, progression and fork choice. Encode absent times as null. Rebind the ground function from verified assets. Include generator ID, seed and state if used, otherwise null.
- `checks` holds state digests at tick zero, every 600 ticks and at the end. Include the final gate index and crossing times in `end`. Digest a fixed field order with lossless binary64 values, canonical zero and explicit absent values. Reject non-finite state. Optional seek snapshots use the same state format at a checked tick. Restore a verified snapshot and run forward, falling back to tick zero. Validate imported snapshots by replaying the prefix before trusting them.

Target exact state and time equality on the same simulation build, data and runtime. Different JS engines can differ numerically. For a runtime change, permit a diagnostic replay and report the first failing check. For a different simulation, track or surface, keep the file inspectable and require matching resources for playback. A visual-only build or pack change is compatible when all simulation digests match. Reject unsupported schemas explicitly. Never silently migrate physics or correct drift with snapshots.

## AI session

Offer a local Node runner over JSON lines. A controller can wait for an external model without running the world. The runner needs the same physics assets and no DOM, audio, WebGL or real-time clock.

- `reset(track, mode, seed)` prepares the session and returns observation zero. `observe()` reads without advancing.
- `step(expectedTick, frame, ticks)` validates the whole request before advancing 1–120 ticks, using the same span semantics. Start with 12 ticks per decision (10 Hz), allowing single-tick control. Return the actual count, new observation, shift outcome, crossings and terminal status. Stop early at finish. Reject stale or duplicate requests without mutation. While waiting, advance zero ticks.
- Return versioned observations with tick, elapsed simulation seconds, map position in metres, heading in radians, signed speed in m/s, yaw rate, RPM, gear, clutch engagement, damage, wheel contact, current fork hint, next gate and nearby route samples for both exits. Expose read-only data. Keep steering, braking and route choice with the driver.
- `stop()` closes an active drive. `export()` returns the same recording as the browser. Replaying a model drive requires only the recorded actions and matching resources. Repeating model inference can yield different actions.

## Storage and recovery

Use IndexedDB separately from the map cache. Commit chunks of 600 ticks and the contiguous end boundary in one transaction. Flush the tail on save, stop and finish. Recover only the last intact prefix as unfinished after interruption. Bound pending writes and report the last durable tick on failure. Let driving continue and offer export of the retained prefix.

Proposed v1 limits are one hour per recording (432,000 ticks), 64 MiB per file and 256 MiB total local recordings, subject to browser quota. Stop recording at the first limit and preserve existing saves until explicitly deleted. Check file size before parsing, validate schema, domains, finite numbers, positive integer span counts, total duration, snapshot sizes and ordered boundaries before stepping. Resolve only known local assets. Treat checksums as consistency checks.

## Delivery and acceptance

1. **Extract the session and surface.** Compare reference wheel heights on the bridge, approaches, off-road and at coverage holes. Require matching samples and unchanged model tests before replacing the browser path.
2. **Record and replay.** For both branches and modes, compare every tick and crossing time on a pinned runtime across single steps, batched steps and 30/60/144 Hz presentation schedules. Cover sub-tick shifts, N, blocked R, cancellation, pause, handbrake, engine failure and off-road driving.
3. **Persist and exchange.** Round-trip finished, stopped and interrupted drives. Interrupt a chunk write, exhaust quota, corrupt a span and change the surface digest. Verify prefix recovery or explicit rejection, with existing saves intact.
4. **Expose the agent runner.** Replay exported human and scripted drives through the same session. Require identical checks for identical inputs on the pinned runtime, zero ticks during model waits and no changes on stale actions. Measure browser and Node agreement separately before claiming compatibility. Defer seek and resume until restored prefixes match replay from zero.
