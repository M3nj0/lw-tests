# EDIT-01 · Creative navigation controls

**Status.** Confirmed · **Stage.** Complete · **Scope.** Desktop editor · **Opened.** 2026-12-23

## Reason

The maintainer requested first-person navigation, flight and acceleration based on Minecraft Creative controls.

## Explanation

Use the official Creative bindings for mouse look, walking, sprinting, jumping and flight. Start in flight above the palace so the map is visible on entry. Verify both movement modes and input release in the browser.

## Evidence

[Minecraft mouse and keyboard controls](https://www.minecraft.net/en-us/article/minecraft-controls) and [Minecraft Education keyboard guide](https://education.minecraft.net/content/dam/education-edition/software-downloads/MCEDU%20Movement%20Control%20Guide.pdf) describe the bindings.

The [navigation tests](../../tests/editor-navigation.test.mjs) passed. Chrome captured and released the pointer and verified mouse look, accelerated movement, ascent, descent and toggling flight. Chrome also rendered the map from the production preview under a subdirectory.

## History

- 2026-12-23. Opened after confirming the Creative bindings in the published guides.
- 2026-12-23. Confirmed after checking the [editor controls](../../docs/editor.md) in Chrome and running the navigation tests.

## Next step

Reopen if the viewport gains another input mode or changes its default bindings.
