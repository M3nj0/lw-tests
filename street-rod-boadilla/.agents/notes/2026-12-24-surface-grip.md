# Give each ground its own grip

The maintainer asked for ground that grips differently on pavement, grass and so on. Fable designed it and Opus implemented it.

The new [surface table](../../src/game/surfaces.ts) gives each ground its grip, drag, slip and answer. The polygons of the map corridors are painted into a raster once, so each wheel reads its surface from one byte. The [driving model](../../src/game/dynamics.ts) limits the push, the turn and the answer of the car by what lies under its wheels.

The design started from three times the rolling drag of asphalt on gravel and four times on grass. That hardly slowed the car, so they became four and seven. The dry verges beside the Pozuelo road count as grass, although the editor does not name them. The streets paved with blocks count as stone.

A car with two wheels on grass pulls towards the grass under braking, as the design asked. A real car would turn the other way, towards the side that brakes harder.

The [surface suite](../../tests/game-surfaces.test.mjs) covered it, and no test of the driving model changed. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes**, press **Go to grass** or **Go to gravel** and drive off the road. The readout names the ground under each wheel. The maintainer's review of the feel remained pending.
