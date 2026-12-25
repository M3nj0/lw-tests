# Fix what the crash review found

Fable asked for a last pass over all the collision work. Opus played the endings, the driver's events, the six kinds of post at three speeds, the stunts and the walls from the lab, looked at them frame by frame, and fixed what was broken or read badly:

- A trunk or a lamp-post struck between 0.3 and 0.73 m off the middle stopped the car after turning it some 25 degrees. It now spins the car 70 to 100 degrees.
- Signs only leaned up to 30 km/h. They now lean from 6 to 20 km/h, and from 20 km/h they fold or fly off.
- Leaves looked like square chips. They are now pointed, larger, and tumble as they fall.
- Parts that flew off went through walls. They now bounce back from them.
- A lost wheel or a bare rim left nothing on the road. The car now ploughs a pale scar behind it.
- A burnt car kept clean wheels and exhaust pipes. They now char with the body.
- The sparks of a long frontal scrape were hidden behind the car. They are now larger and fly out to both sides.

The [post suite](../../tests/game-posts.test.mjs) now measures a leaning sign at 18 km/h instead of 22, and also checks the spin around a trunk. The [damage suite](../../tests/game-damage.test.mjs) checks the bounce of a part from a wall. The [crash count](2026-12-25-count-the-crashes.md) was run again after the changes. The maintainer's review remained pending.
