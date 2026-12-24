# Shorten mouse travel and add magnetic gear selection

The previous [shifter](../../src/game/shift-indicator.ts) scaled mouse travel with the displayed board. A second-to-third stroke of 18 CSS pixels right and 36 up ended in neutral in the 400 by 200 test fixture. The old gate discarded sideways movement during a diagonal departure from second.

ASTRA set the mouse throw to 32 CSS pixels per column and 20 pixels from neutral to either stop. The centre magnet caught the lever 10 pixels inward from either outside column and held it until the driver moved 26 pixels beyond the centre. The lever carried diagonal movement through the crossbar, snapped to the selected slot while held and engaged the gear on left-button release. [Driving guide](../../docs/game.md)

The [driving suite](../../tests/game-driving.test.mjs) covered a curved second-to-third stroke, the same diagonal delivered at different sample rates, short moves to fifth, every gear pair, the reverse lock and cancellation. The driving, course and dynamics suites passed all 52 tests under Node.js 24.24.0. TypeScript checking passed.

A stationary Chrome 159 fixture checked 33 mouse traces at 800 × 600, 1280 × 720 and 1920 × 1080. The previews matched the released gears and the board closed after each release. The game production build passed.
