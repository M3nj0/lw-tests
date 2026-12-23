# Add manual driving, an H-pattern shifter and analog gauges

The position and heading come from the driver's throttle, brake and steering inputs. Track geometry supplies the timing crossings, checkpoints and roundabout cue. The car can drive beyond the road edge.

The right mouse button traces a shift from the current gear and commits on release. The driving HUD shows adjacent analog speed and RPM gauges. The tachometer derives its reading from road speed and the engaged gear. The [driving guide](../../docs/game.md) documents the controls.

The Node.js 24 suite exercised all 20 distinct gear transitions, free steering and timing gates. The production game build passed. An isolated Chrome 159 session loaded the production entry, checked both moving dials and shifted from first to second and second to third using the mouse. A separate Chrome check verified all 20 transitions on the input module with pointer events.
