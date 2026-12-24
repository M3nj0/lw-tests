# Make the bollards solid

The maintainer asked for a collision engine that tells what the car hits, where, at what height and how fast. Fable designed it and Opus implemented it.

The new [collision module](../../src/game/collision.ts) kept the obstacles in a grid, swept the outline of the car along each tick and stored every contact on the drive. Granite bollards were its first kind. The [map](../../src/editor/map.ts) handed the game the place and the model of each bollard, and the editor kept drawing them as before. The [lab](../../src/game/dev/failure-lab.ts) got a **Crashes** section with a button for each zone and tier. The [architecture page](../../docs/architecture/collisions.md) described the result, and [FX-02](../investigations/fx-02.md) held the research.

The [collision suite](../../tests/game-collision.test.mjs) covered skipped contacts, zones, heights, tiers, resting, repeatable crashes and the grid. All tests, the type check and the game production build passed. Stepped stills from the chase camera showed the car stopped at a planted bollard with its colliders drawn.

To see it, press F2, open **Crashes** and press **Go to the bollards**, or press any button of the table. The maintainer's review of the feel remained pending.
