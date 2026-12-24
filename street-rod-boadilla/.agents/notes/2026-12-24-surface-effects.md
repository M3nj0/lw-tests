# Show and hear each ground

The maintainer asked for ground that is felt and seen. Fable designed it and Opus implemented it.

The new [surface effects](../../src/game/surface-effects.ts) throw stones, dust, blades and sods from the wheels that roll on loose ground, and lay tracks that stay for the run. The palace avenue rumbles, the paving ticks once for each axle, gravel crunches and grass swishes. The chase camera got a fine vibration that lasts as long as the ground gives it.

On the first stills the thrown stones were 5 cm wide and nobody could see them. They are now 9 to 17 cm, larger than life like the other parts, and there are 60% more of them.

The [surface suite](../../tests/game-surfaces.test.mjs) covered what each surface throws and keeps, the particle budget and the reset. The new voices were rendered offline to compare their level with the engine. Nobody has listened to them yet. All tests, the type check and the game production build passed.

To see it, press F2, open **Crashes**, go to **grass** or **gravel**, drive off the road and pull the handbrake there. The maintainer's review of picture and sound remained pending.
