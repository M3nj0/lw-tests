# Slow motion on destructive crashes

The maintainer wanted the camera to take part in crashes and the action to slow down for a moment, only in the crashes after which the race would not go on. Fable designed the change and Opus implemented it.

The simulation now judges on the tick of the blow whether a crash ends the race of the car, in [wreck.ts](../../src/game/wreck.ts). The new [crash director](../../src/game/crash-director.ts) then slows the game to a fifth of its speed for 0.5 to 1.2 s, and once more at the top of a tumble. The [clock](../../src/game/clock.ts) stretches its ticks and changes none of them, so a drive replays the same with the director and without it. The sound sinks and darkens with it. Then the game returns to its normal speed behind the chase camera. The [crash finales](../../docs/architecture/crash-finales.md) page describes the rules.

In the lab, any hit at 150 km/h or more in **Crashes** shows it. A switch turns the director off and a slider sets the slowest speed.

The [finales suite](../../tests/game-finales.test.mjs) covers the verdict, identical ticks, the curve and the contacts that must stay calm. Frame sequences of a crash into a wall at 160 km/h were checked in a headless browser. The sound was not heard. The maintainer's review remained pending.
