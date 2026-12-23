# Grab the gear lever and start in neutral

ASTRA replaced canvas-wide mouse gestures with direct interaction with the lever. The knob stays visible while driving. A right-button grab opens the gate, keeps the currently selected gear and disengages the clutch. Releasing in a valid slot commits the selected gear, including neutral. Canceling returns the lever to the current gear and closes the clutch.

Each playable drive starts in neutral. Neutral and an open clutch let the engine rev while the car remains free to coast, steer and brake. The limiter grace period protects short bursts. Sustained limiter exposure can damage and disable the engine even while the hatch is stationary. See the [driving guide](../../docs/game.md).

On Node.js 24, all 93 tests passed and the game and editor built successfully. Chrome 159 checked all 36 start and end combinations in the shifter fixture. In the production game it verified the neutral start, rejected a right-button drag on the road, shifted between neutral and first and reproduced engine failure with the clutch open while stationary.
