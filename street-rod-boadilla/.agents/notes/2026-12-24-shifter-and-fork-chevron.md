# Simplify the shifter and remove the fork chevron

The [shifter](../../src/game/shift-indicator.ts) needed a precise pickup and could make the middle slot hard to enter. The left mouse button grabbed the lever immediately, mouse movement followed the H gate with bounded travel, and the centre detent caught lateral movement. Releasing past the midpoint of a vertical slot engaged its gear. The [driving view](../../src/game/client.ts) showed the gate, nodes and knob at half the former dimensions around the same centre. The fork chevron was removed from the driving HUD.

The [driving suite](../../tests/game-driving.test.mjs) covered the centre detent from both sides, the release threshold, travel stops, all gear transitions, the direction lock and cancellation.

On Node.js 26.7.0, all 122 tests passed and the game build completed with type checking. Chrome 159 checked first and fourth gear selection, the return to neutral, half-size centred layout at three viewport widths and the absence of the fork chevron in the production driving view.
