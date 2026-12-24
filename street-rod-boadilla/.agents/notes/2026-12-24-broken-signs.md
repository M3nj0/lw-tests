# Bend, fold and tear off the signs

The maintainer asked for signs that bend at low speed and snap or fly off at high speed without slowing the car much. Fable designed the change and Opus implemented it.

A sign quivers at a tap, leans up to 30 km/h, and folds or comes out above that. In 1 of 11 cases each, its plate shears off and sails ahead, or the pole hooks under the car and drags along. A torn-out pole needed its own motion, because a loose bollard only tumbles as a drum: [rods.ts](../../src/game/rods.ts) moves it as a stiff rod with two ends.

A car that leans on a sign with its engine for long enough folds it, so a sign never pens the car in.

The first dragged pole lay out of sight behind the chase camera, and now ends just behind the bumper. The lab turns the plate of a planted sign towards the car.

The [post suite](../../tests/game-posts.test.mjs) covered it. [Signs](../../docs/architecture/collisions.md#signs) lists the outcomes. To see it, press F2, open **Crashes**, choose the sign under **Hit a** and drive into it at any speed. The maintainer's review remained pending.
