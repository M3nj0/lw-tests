# Maintain the explorer guide

Follow the [project process](../DEVELOPMENT.md). Write for someone opening the map for the first time. Quote Spanish interface labels in bold.

- Update [Explore the island](explore.md) with any change to a control, default, destination, search or error message. Try each example on the running app.
- Update [What the model represents](accuracy.md) when scale, coverage, precision or the treatment of the coast changes. Keep source dates and credits in the [asset index](../public/README.md).
- Add new pages to the [guide](README.md) and run `node --test tests/docs.test.mjs`. Capture screenshots in the running viewer and refresh them when the depicted screen changes.
