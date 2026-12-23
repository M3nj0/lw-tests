# Use Q and E for flight altitude

The maintainer requested dedicated climb and descent keys. The [navigation controller](../../src/editor/navigation.ts) assigned Q to climb and E to descend. The [control guide](../../docs/editor.md) and [navigation tests](../../tests/editor-navigation.test.mjs) covered the new bindings. Space continued to jump on foot and toggle flight on a double tap.

All eight tests and the build passed. Chrome verified climb and descent with the editor pointer captured.
