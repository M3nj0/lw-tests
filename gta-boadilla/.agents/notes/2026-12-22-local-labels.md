# Show local place names beside the minimap

The [viewer](../../index.html) removed the town heading and postcode from the interface and used a short map title for the browser tab. The [location display](../../src/interface.ts) kept specific area, street and landmark names and hid the label in the island overview. The [browser checks](../../tests/explore.e2e.mjs) covered the palace, beach and full island on desktop and the overview on a narrow touch screen.
