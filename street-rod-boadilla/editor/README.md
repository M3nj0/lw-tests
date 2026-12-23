# Saved editor selections

The [creation viewport](../docs/editor.md) saves each named street selection as one JSON file in `editor/selections/`. Open the editor using `npm run dev` or `npm run preview` to save files into the local project. The directory is created with the first save.

Look up a saved selection by its `name`. Each record contains `kind`, `streetNames` and `sections`. Each section gives its source tile, road and segment indexes, road type, width in metres and the coordinates of both endpoints. Coordinates are `[x, z]` in the same metre grid as the [map assets](../public/README.md). The endpoints let a reader inspect the selection independently of the current render.

[selections-server.mjs](selections-server.mjs) validates the submitted data and publishes one complete file per selection. Existing names are preserved when another save uses the same name.

To mark a [track](../docs/architecture/README.md), select the route in the current selection tool and save it with its own name. Indicate the start and finish and describe any alternatives at junctions. [Track conversion](../src/track.ts) can orient a linear selection by click order. Tracks with alternatives record the direction of each leg explicitly in the [track catalog](../public/tracks/index.json).
