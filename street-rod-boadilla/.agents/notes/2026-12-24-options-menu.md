# Add temporary sound and gameplay options

Added an options screen to the driving mode menu so players can adjust general volume, music and sound effects. The gameplay section is present for later settings. Sliders update the live audio levels, and Escape or Back returns to the mode menu.

Validation: `node --test tests/game-race-music.test.mjs` and `npm run check` passed. Browser interaction remains to be reviewed in the game client.
