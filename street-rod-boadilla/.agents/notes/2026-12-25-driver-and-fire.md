# Run from the fire

Fable designed the scenes and Opus implemented them. A driver whose car burns gets out in a hurry and runs. Now and then he walks away without a look back, goes back for his helmet, or looks at the flames for too long and is thrown by the blast. [What the driver does](../../docs/architecture/driver-events.md#fire) has the rules.

A tank that explodes with him still in the car throws him out too, black and smoking. The ticket asked for the blast to catch him as a rare event. Without this second case an explosion at the moment of the crash would leave him in the flames.

The [driver suite](../../tests/game-driver.test.mjs) covers the four ways a car can lie, the rare events, and that nobody is left inside. Sequences of frames of each event were looked at in a headless browser. The maintainer's review remained pending.
