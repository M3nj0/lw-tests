# Settle the first design review of the engine failures

An independent Fable agent approved the exhausts, the failure model and the rule for extreme failures, with small corrections. Opus applied them.

The maintainer had asked that engaging any gear at more than twice its maximum revs, and not only his example, trigger an extreme failure. The [architecture page](../../docs/architecture/engine-failures.md) still explained that tier through the example. It now stated the rule. The [driving model](../../src/game/dynamics.ts) and the [failure model](../../src/game/failure.ts) shared one constant for the maximum revs, so that the rule follows the limiter. The faint wisp after the puff became dense enough to see, and a comment described how flashes of light test their depth.

The severity table gained a case at the cap of the serious tier. All tests, the type check and the game production build passed.
