# Tune the rally hatch and redesign the driving HUD

ASTRA designed and implemented the vehicle dynamics, shifter and game runtime in parallel. The tuned hatch uses five gear ratios, an automatic clutch, a combustion limiter and damage from sustained cut or forced over-revs. The player retains control of steering and braking after an engine failure. The [game guide](../../docs/game.md) describes the behaviour.

The right-button gesture opens a physical H-pattern indicator that follows the mouse and marks the engaged and prospective gears. The tachometer reads the simulated engine speed. Web Audio synthesizes the engine, tyre slip and touchdown sounds. The chase camera pulls back with speed. Four wheel contacts drive the suspension and allow the car to leave the ground over a crest.

The fixed-step model reached 220 km/h in fifth on a flat fixture. A held first gear caused engine failure about 9.6 seconds after the first limiter cut. At the sampled crest on the real first leg, the hatch stayed grounded at 30 km/h and took flight and landed at 140 and 160 km/h. The Node timing replay tested slow and variable frame rates, and the Chrome checks exercised the shifter and audio graph. The [test index](../../tests/README.md) lists the suites.

Node.js 24 passed all 86 tests and built both the game and editor. Chrome 159 checked all 20 gestures in the isolated HUD and produced an engine audio signal in the production game. No web server was started for these checks.
