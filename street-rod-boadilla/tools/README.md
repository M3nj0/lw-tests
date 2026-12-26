# Project tools

Run the commands from the project directory after following the [development setup](../DEVELOPMENT.md).

## Race tracks

- [Train Sector best](../docs/architecture/ai-driver.md#train-sector-best) with [train-sectors.mjs](ai/train-sectors.mjs). The trainer searches one sector at a time and checks the full lap with the competition gates and road limits before writing a candidate for the Lab driver and ghost.
- Run `node tools/build-track-backdrop.mjs` to rebuild the [track selector artwork](../src/game/track-backdrop-data.json) and [Track 2 artwork](../src/game/track-2-backdrop-data.json) from local roads and buildings. The [generator](build-track-backdrop.mjs) uses the [map assets and attribution](../public/README.md).

## Offline neural network experiments

The [experiment guide](../docs/architecture/ai-driver.md#train-a-neural-network-offline) covers [training and resuming](ai/train.mjs), [watching progress](ai/watch.mjs) and [testing robustness](ai/robust.mjs) with an explicit `--model` path to a run's `best.json`. These commands use the network format and store runs under `.tmp/ai/runs/`. The Lab loads the separate [sector model](../src/game/ai/models/track-1-sectors.json).
