# Hit things from the air

This is the third part of the flight. The contacts of a flying car now say where on the car they are, the floor and the roof included, and the dust, the sparks and the paint on the stone follow the real attitude. The [collisions page](../../docs/architecture/collisions.md#hitting-things-from-the-air) explains it. Fable designed it and Opus implemented it.

The road scratches the car as well. A slide on the roof rubs lines along the whole top, and a roll leaves a patch on every corner that comes down. The roof, the bonnet and the rear wing had too few triangles to show a scratch, so the driven car has them cut finer. They stay coarser than the flanks, to keep the car below 60,000 triangles.

The glass keeps no scratches, because broken glass is a ticket of its own.

The collider view of the lab now draws the box of the car as it lies. The maintainer's review remained pending.
