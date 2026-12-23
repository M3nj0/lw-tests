# Improve tyre scrub and leave rubber traces

ASTRA replaced the fixed-pitch tyre voice with road scrub and two moving rubber resonances driven by loaded tyre slip. Chrome 159 offline audio showed the strongest narrow frequency bin falling from 62.4% to 1.3% of the measured band at 24 m/s under full slip, with comparable RMS level.

Slipping wheels leave shaded strips on the driving surface. The strips fade over the last three seconds of an eight-second lifetime and reuse one bounded mesh. The tyres stop adding rubber when contact is lost. Parking clears the traces. The [tyre suite](../../tests/game-tyres.test.mjs) covers slip, ground contact, geometry and fade.

The Chrome 159 WebGL fixture rendered the tracks through a slide and checked the fade and resource disposal. The full Node.js 24 suite passed 123 tests. The game and editor production builds passed.
