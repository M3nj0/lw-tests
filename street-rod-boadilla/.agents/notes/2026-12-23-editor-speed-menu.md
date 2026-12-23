# Add the editor menu and movement speed slider

The maintainer requested an Escape menu with a movement speed slider from 0 to 10, starting at 4. The [editor menu](../../src/editor/menu.ts) paused movement while open and exposed the speed setting. The [navigation controller](../../src/editor/navigation.ts) used level 2 as the reference for the previous movement speed. The [editor guide](../../docs/editor.md) documented the controls and session behavior.

All ten tests and the production build passed. Chrome verified Escape, paused movement, pointer recapture and the speed levels 0, 4 and 10.
