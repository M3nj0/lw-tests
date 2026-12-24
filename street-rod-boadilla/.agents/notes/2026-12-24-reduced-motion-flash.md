# Keep the flash off under reduced motion

The big explosions still lit the picture for one frame when the system asked for reduced motion. The [flash](../../src/game/flash.ts) was hidden before the explosion ran, not after it. The [failure effects](../../src/game/failure-effects.ts) no longer start it at all in that case.

The old test called the steps in the opposite order to the game. A new one plays both explosions in the real order and fails without the fix. The failure suite and the type check passed.
