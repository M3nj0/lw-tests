# Give a wreck its last word

The maintainer wanted thousands of finales. Fable designed a catalogue of endings for the wreck and Opus implemented it. This change brought the catalogue and its eight quiet endings: a wheel that spins on, a hubcap that rolls away, ticking metal, a stuck horn, flickering lamps, a door that drops open, a last part that falls off and a puddle.

A wreck that lies still draws one, and others may follow it. The [catalogue](../../src/game/endings.ts) is data, the [simulation](../../src/game/wreck.ts) draws from the seed of the crash, and [wreck-effects.ts](../../src/game/wreck-effects.ts) shows the result. The wheels of a car on its roof or its side now run down unless the driver revs the engine. The table is in [crash finales](../../docs/architecture/crash-finales.md#endings).

In the lab, **Wreck the car here** lays the car down in any of the four ways, and each ending has a button.

The [finales suite](../../tests/game-finales.test.mjs) checks that each ending suits the way the car lies, repeats for a seed and can be seen or heard. Frame sequences were checked in a headless browser. The view test also learned that firs and cypresses have leaves down to the ground, after one of them hid a wreck. The horn was not heard. The maintainer's review remained pending.
