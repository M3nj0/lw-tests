# Throw the driver out

Fable designed the scene and Opus implemented it. One square blow in eight that bursts the windscreen now throws the driver out ahead of the car, and one roll in fourteen through a side window. He tumbles, slides, shakes his head and stays sitting or gets up. The car goes on without him. [What the driver does](../../docs/architecture/driver-events.md) has the rules.

The ticket names every square frontal hit. A house wall is left out, because he would only fly into it, and so is a lamppost that breaks off, because the car goes on at 120 km/h and would run him over.

The [driver suite](../../tests/game-driver.test.mjs) covers the draw, the empty car, the flight and the camera. Sequences of frames of both throws were looked at in a headless browser. The maintainer's review remained pending.
