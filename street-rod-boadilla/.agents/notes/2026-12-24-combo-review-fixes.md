# Fix what the combo review found

Fable reviewed the combos and the small touches and asked for two changes.

- The torch, a fire that comes back and the loose sparks left a hiss or a scrape on until the menu. They now switch it off. A test plays every combo and touch for 45 s and checks what still sounds.
- The exhaust cannon could play in a limiter failure, which has to stay small. It now needs a severity of 0.35.

The trail of the piston shot also ran up to 40 m ahead of the piston at 220 km/h, because it ignored the drag of loose parts. Both now follow the same path, and a test compares them.

The review counted 29,192 different failures. The [architecture page](../../docs/architecture/engine-failures.md#how-many-different-failures) has the table. Left as they are: combos that share an outcome can play over each other in under 0.2% of serious failures, and an engine that comes back down would jump onto the roof on slopes of 2% or more, which the current track does not have.

All tests, the type check and the game build passed. Nobody has judged the sound by ear.
