# Show a crash from several angles

The maintainer wanted the camera to play with different angles during a destructive impact and to end at its original place. Fable designed the change and Opus implemented it.

The [director](../../src/game/crash-director.ts) now cuts between six [angles](../../src/game/crash-shots.ts) on the beats of a crash. The seed of the crash draws them, and only from places that see the car past walls, trees, hedges and hills. A long crash gets up to three shots. Then the camera travels back round the car to the chase, without a jump. The [crash finales](../../docs/architecture/crash-finales.md) page lists the angles and explains the line of sight.

In the lab, a button for each angle plays the last crash again and opens with it.

The [finales suite](../../tests/game-finales.test.mjs) plays 64 staged crashes near houses, trees and a low wall and checks that the car stays in plain sight. Frame sequences of walls, trees, lamps, rolls and flips were checked in a headless browser. A low camera moved to the side after a car had driven through it. The maintainer's review remained pending.
