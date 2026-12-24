# Remove the map credit from the game screen

The maintainer asked for no OpenStreetMap text on the game screen, with the map data attribution kept in the documentation. This superseded the [earlier label change](2026-12-24-map-credit-label.md), which had only reworded the permanent corner label.

The corner link was removed from the [game client](../../src/game/client.ts), along with its [style rule](../../src/game/client.css). The attribution stayed in the [map assets guide](../../public/README.md) and the [map attribution](../../game/map-attribution.md) file packaged with the game.

All 128 tests passed under Node.js 26.7.0. Type checking and the game production build passed. The development build was checked in a browser at 1024 × 768: the intro, menu, track selection and driving views showed no OpenStreetMap text.
