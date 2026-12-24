# Make every pole and trunk solid

The maintainer asked when the trees and the signs on thin poles would become solid, and noticed that a few signs were missing. Fable designed the change and Opus implemented it.

An inventory of the map within 80 m of the track found 56 road lights in the exported objects, 25 lamps of the corridors, a flagpole, 20 signs, and 640 trees from the tree tiles and the corridors. Exported objects hold no signs at all. Three signs of the survey at the palace junction were never drawn, because their points lie just inside the traced edge of the asphalt and the code skipped such signs. They now stand 40 cm beside the road. Garden walls of the exported map and the railings of the footbridge were ghosts too and became solid.

The rules that remove exported lamps and trees where a corridor draws its own moved to [standing.ts](../../src/editor/standing.ts), so the picture and the obstacles cannot differ. In a browser, every one of the 696 instanced lamps and trees with an obstacle was found in the drawn instances and lifted out of them.

A rectangle cannot get past a trunk that stands 10 cm inside its corner: at first the car stopped dead there. The corner of the car now folds back.

The [post suite](../../tests/game-posts.test.mjs) covered it. [Signs, lamps and trees](../../docs/architecture/collisions.md#signs-lamps-and-trees) has the inventory. To see it, press F2, open **Crashes** and use **Go to a sign** and its neighbours. The maintainer's review remained pending.
