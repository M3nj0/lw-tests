# Pop the bonnet and throw engine parts

The maintainer asked for a failure where the bonnet opens and parts, steam and oil fly through the air. Fable designed it and Opus implemented it.

The [hatch](../../src/rally-car.ts) gained a hinged bonnet, an engine bay and an engine block within the same outline. A bounded [debris pool](../../src/game/debris.ts) moved the loose parts. The [failure effects](../../src/game/failure-effects.ts) played the `bonnetPop` outcome, and the [sound](../../src/game/sound.ts) added a clang, a steam hiss and the ticks of landing parts.

The steam departed from the design. It kept 85% to 90% of the car's speed instead of 30% to 50%, and it rose faster and thickened with speed. The designed steam hid the rear of the moving car and then broke up into dots.

The suites covered the outline, the bonnet, the bounces, missing ground, the pool, the show and the return of every car part after each outcome. All 187 tests, the type check and the game production build passed, and the build left the failure lab out. Stills of the parked car before and after the change showed no difference in its shape.

The sound by ear, the design review and the maintainer's visual review remained pending.
