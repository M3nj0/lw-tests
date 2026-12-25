# Animate the clutch and accelerator controls

The [pedal display](../../src/game/pedal-hints.ts) paired an accelerator with W and a clutch with the left mouse button. The [animation](../../src/game/pedal-hints.css) pressed each pair together and respected reduced motion. The first new key and the end of pullout both had to occur before the hints went away.

The [hint test](../../tests/game-pedal-hints.test.mjs) covered both orders and a fresh run. Chrome 159 showed both pairs during departure. The key pressed before the grid dismissed the hints when the car reached its position.
