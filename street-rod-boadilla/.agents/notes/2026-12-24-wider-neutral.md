# Widen the neutral range on the shifter

The [shifter](../../src/game/shift-indicator.ts) engaged gears too easily. In [pull request 1](https://github.com/ddonofrio/lw-tests/pull/1), M3nj0 lengthened the vertical throw from 20 to 24 CSS pixels on each side of the crossbar and widened neutral from 10 to 14 pixels. A gear engaged past 14 pixels. A change between the two ends of a slot needed more than 38 pixels, up from 30. Horizontal travel and the centre magnet stayed the same.

Six tests in the [driving suite](../../tests/game-driving.test.mjs) still measured the previous throw and failed. Their strokes and expected knob positions were rescaled to the new one, and the release test checked 13, 14 and 15 pixels. The [driving guide](../../docs/game.md) described the new engagement point.

The full test suite and type checking passed on Node.js 22.24.0. The new throw was not tried by hand in a browser.
