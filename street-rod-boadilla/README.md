# Street Rod Boadilla

A browser-based car game set in Boadilla del Monte. The game client and the [creation viewport](docs/editor.md) have separate web entry points.

[Project rules](AGENTS.md) · [Development](DEVELOPMENT.md)

## Run locally

Use Node.js 24, npm and a desktop browser with WebGL 2.

```sh
npm ci
```

| Application | Development | Build | Local preview |
| --- | --- | --- | --- |
| Game | `npm run game:dev` on port 5174 | `npm run game:build` to `dist-game/` | `npm run game:preview` on port 4174 |
| Creation viewport | `npm run dev`, normally port 5173 | `npm run build` to `dist/` | `npm run preview`, normally port 4173 |

Open the address printed by the command. The first game visit downloads the map. Later visits reuse verified packs that the browser has retained. Installation creates the ignored `.tmp/` scratch directory.

In the game, pick a mode and track, then drive with WASD or the arrow keys. Hold the left mouse button, move onto the shifter knob and carry it into the gear you want. Release to engage the gear. See the [game guide](docs/game.md) and [serving guide](docs/game-serving.md). In the creation viewport, click the map to capture the mouse. The [editor guide](docs/editor.md) lists the editing and flight controls.

## Project map

- [Source](src/README.md) explains the browser entry point.
- [Saved selections](editor/README.md) explains where the editor writes named streets and how to read their geometry.
- [Map assets and attribution](public/README.md) lists the world layers and their sources.
- [Documentation](docs/README.md) holds current guides and architecture decisions.
- [Tests](tests/README.md) documents the test suite.
- [Project records](.agents/README.md) links to the change log and investigations.
- [Pull request template](.github/PULL_REQUEST_TEMPLATE.md) records review and validation evidence.
