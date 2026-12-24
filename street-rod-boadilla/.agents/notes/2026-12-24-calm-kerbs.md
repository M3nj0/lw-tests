# Calm the kerbs

The maintainer drove over the [kerb steps](2026-12-24-kerb-steps.md) and rejected how they felt. The track crosses kerbs, so running over one must not shake the car or the camera like an impact. The picture should only twist slightly for a moment, and the noise had to be much drier and lower. The maintainer then settled it: no shake at all, the least tilt, and dull, low little noises. The tilt had to return to zero when the car comes off the kerb.

- **Body.** The [suspension](../../src/game/suspension.ts) had thrown the body up by 30 cm at 100 km/h. It now limits the damper of a wheel on a kerb and gives the body no extra kick. The body rises by 3 to 5 cm, and the car stays on the ground at every speed tested. The push of the edge was adjusted to keep the loss of speed and the turn close to what they were.
- **Camera.** The [surface effects](../../src/game/surface-effects.ts) had added a shake. They now tilt the picture by 0.2 to 0.4 degrees, up on the side that climbs, for as long as a wheel is on the kerb.
- **Sound.** The kerb had used the thud and the knock of a collision. It now has its own [voice](../../src/game/sound.ts), a low tap. Rendered offline in Chrome, it fell by 20 dB within 36 ms instead of 287 ms, with about a quarter of the peak.

A Fable agent reviewed the change. It found that the tilt could cut the camera move of a crash short, so the tilt now gives way to any larger move.

The [surface suite](../../tests/game-surfaces.test.mjs) covered the body, the tilt, its side and its return to level. All 359 tests and the type check passed. The maintainer's review in the game remained pending.
