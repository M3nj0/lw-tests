# Turn the kerbs into steps

The maintainer asked for a ground that matters. Fable designed it and Opus implemented it.

The map now hands over every kerb that it draws, and the [terrain map](../../src/game/surfaces.ts) keeps them in a grid that only the wheels ask. A kerb lifts each wheel in a curve, and the existing suspension does the rest: the car pitches, rolls and lands. Its edge holds the car back and turns it when one side climbs first.

At speed the first version felt softer than at 50 km/h, because a wheel crossed the kerb in two ticks and the damper has a limit. Part of a fast step now goes straight into the body.

The saved centre line of track 1 crosses the tip of the splitter kerb at the first roundabout, 94 m after the start. The drawn kerb stands there too, and the open lane passes beside it, so nothing was changed.

The [surface suite](../../tests/game-surfaces.test.mjs) covered it. No test of the driving model changed. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes**, press **Face a kerb** or **Kerb at 15°** and drive on. The maintainer's review remained pending.
