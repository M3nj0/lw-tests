# Shake, bend and fell the lampposts

The lamppost was the maintainer's own example of what a crash should be. Fable designed the change and Opus implemented it.

Below 80 km/h a lamp holds, shakes and leans, and its lantern flickers, sheds sparks or dies. Above that it comes out of the ground and falls as a stiff rod, or, 1 time in 10, it stands and drops its lantern on the car. The 80 km/h are a starting value, which the maintainer has yet to judge.

A post that holds and a post that gives needed two masses, because the car cannot move the first and has to push the second away. A corner on a lamp at first left the car broadside and almost at rest, as at a trunk. Now it folds back further and the car goes on.

The [post suite](../../tests/game-posts.test.mjs) covered it. [Lamps](../../docs/architecture/collisions.md#lamps) lists the outcomes. To see it, press F2, open **Crashes**, choose a lamppost under **Hit a** and drive into it, or press **drop** among its rare outcomes. The maintainer's review remained pending.
