# Add the creation viewport

The maintainer requested an unobstructed map view for creating Street Rod Boadilla and movement based on Minecraft Creative. The [editor module](../../src/editor/README.md) added a full-screen map, first-person mouse look, walking and flight. Its renderer read the existing map assets directly and rendered the landscape and local detail. The [editor guide](../../docs/editor.md) recorded the controls and the camera's starting position.

The [control investigation](../investigations/edit-01.md) recorded the published bindings. The [navigation suite](../../tests/editor-navigation.test.mjs) covered the movement model.

All five tests passed with `npm test`, and `npm run build` passed. Chrome rendered the map in development and in the production preview under a subdirectory. Browser checks exercised pointer lock, keyboard input and flight.
