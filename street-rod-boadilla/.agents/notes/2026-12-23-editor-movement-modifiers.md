# Swap the editor movement modifiers

The maintainer requested Shift for acceleration and Ctrl for descending. The [navigation controller](../../src/editor/navigation.ts) swapped the modifier keys in flight and on foot. The [editor guide](../../docs/editor.md) and [navigation tests](../../tests/editor-navigation.test.mjs) covered the new bindings.

All six tests passed after the modifier change, and `npm run build` passed. Chrome verified Shift acceleration and Ctrl descent with the editor pointer captured.
