# Add selection mode and wheel movement

The maintainer requested an editor selection toggle and click-to-remove behavior. The [Esc controls](../../src/editor/menu.ts) started with selection mode off, and the [street selector](../../src/editor/street-selection.ts) removed a highlighted section when clicked again. The [navigation controller](../../src/editor/navigation.ts) moved the camera along the viewing direction with the wheel.
