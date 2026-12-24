# Balance the engine failures and check their budget

With all 16 failures in place, this work checked the maintainer's rule on the whole set: any gear past twice the maximum revs brings rare failures, and nothing below that does. Fable designed the checks and Opus implemented them.

No weight, exclusion or formula had to change. The [failure effects](../../src/game/failure-effects.ts) learned to play several failures at once without throwing a part twice, adding up their fires or running out of particles. The [failure lab](../../src/game/dev/failure-lab.ts) gained a button for all six rare failures and a line of live counts. Nothing was added to the HUD.

The tests found one problem. A car that the big blast lifted in mid-slide could spin past 90° and confuse the direction of travel. The [driving model](../../src/game/dynamics.ts) now stops that spin.

Two points differ from the design. The big explosion alone draws six meshes more than a normal drive, where the design allowed four. The oil smoke of a worn engine is not thinned out, because it stops when the engine dies.

All tests, the type check and both production builds passed. [FX-01](../investigations/fx-01.md) holds the counts and the stills. The sound still had to be judged by ear, and the design review and the maintainer's visual review remained pending.
