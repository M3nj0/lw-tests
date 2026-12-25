# Show the frame rate

The maintainer asked for a discreet frame rate in white text over the top right corner of the game. It is always there, in the menus and in production too, with no switch. The [counter](../../src/game/frame-rate.ts) refreshes twice a second and leaves out the time that the game spends paused. It has its own [style](../../src/game/frame-rate.css), so the pinned markup and style of the HUD stay as they were.

The [frame rate suite](../../tests/game-frame-rate.test.mjs) checks the number. The production build showed it over the menu in a cloud Chromium.
