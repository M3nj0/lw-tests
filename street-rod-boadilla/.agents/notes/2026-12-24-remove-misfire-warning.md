# Remove the misfire warning from the HUD

The maintainer looks after the HUD and ruled that nothing is added to it, except development tools. The [limping engine](2026-12-24-limp-mode.md) had kept the tachometer's warning triangle lit and announced "Engine misfire" to screen readers.

The [instruments](../../src/game/instruments.ts) went back to their state before the engine failures, with the over-rev and engine failure warnings only. The failure lab stayed, with the maintainer's approval. The rule joined the [project rules](../../AGENTS.md).

All 181 tests and the type check passed.
