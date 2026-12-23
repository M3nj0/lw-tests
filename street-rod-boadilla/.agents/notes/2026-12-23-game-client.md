# Launch the standalone game client

Two ASTRA agents designed the loader and the driving experience separately. Two SOL agents implemented the designs, and the designers reviewed their corresponding changes. The implementations were integrated into the shared working directory with separate Vite entry points and build outputs for the game and editor.

The [game serving guide](../../docs/game-serving.md) documents loading the full map from content-addressed packs and using browser storage on repeat visits. The [loading investigation](../investigations/load-01.md) records the browser behavior, package measurements and verification. The supplied loading art was copied byte-for-byte.

The [driving guide](../../docs/game.md) covers the introductory orbit, mode and track selection, chase camera, steering and right-button shift gestures. Deterministic tests completed both Track 1 branches and measured elapsed time between the crossing and the finish. Chrome verified the practice menu, track selection, pull-out, chase view and gear shifts. The clock follows active simulation time. A heavily throttled renderer can slow the race relative to wall time.
