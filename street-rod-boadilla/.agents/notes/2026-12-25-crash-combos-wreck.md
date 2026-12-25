# Combine the car, the wreck and its driver

Fable designed seven more combos of the crashes and Opus implemented them: a part that comes back down on the roof, a lantern that makes a Christmas tree of the wreck, a roof that peels off, an explosion that throws everything around it, a kick that is the last straw, a hedge that catches the driver, and a wall that buries the car twice. [Combos of the crashes](../../docs/architecture/crash-combos.md) lists all twelve.

The lantern missed the roof at first, because a hard blow throws the car back while the lantern falls. It waits for the wreck to stand still now. The roof of the car became a piece of its own, so it can leave.

The [crash combos suite](../../tests/game-crash-combos.test.mjs) covers what each one needs and does. Each was looked at as a sequence of frames in a headless browser. The maintainer's review remained pending.
