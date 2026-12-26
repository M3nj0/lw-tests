# Architecture

Vite serves the root HTML page and loads the [browser entry point](../../src/main.ts). The entry point mounts the [creation viewport module](../../src/editor/README.md) into the app container. The module owns its canvas, map scene, camera and input lifecycle. The production build writes static files to `dist/`.

The [asset index](../../public/README.md) describes the bundled map data and textures. The [creation viewport guide](../editor.md) lists the desktop controls.

The creation viewport streams the rendered map exports as images, an elevation grid and compressed glTF tiles. The original viewer produced the static artwork in an offline export. The editor loads those files through its own map module.

The [Nacedero corridor](../../public/README.md#nacedero-corridor) adds localized surfaces and street details over the streamed map. The editor samples its raised bridge surface for walking and street selection. The underlying terrain retains the stream channel.

A [track](../../src/track.ts) has a start, a finish and directed legs in the map's metre grid. A junction can split into multiple legs or join them again. A branched definition stores its ordered checkpoints as junction IDs. A linear definition stores checkpoints as increasing distances from the start. The [track selector](../../src/editor/track-view.ts) loads definitions from the [track catalog](../../public/tracks/index.json) and projects arrows along each leg half a metre above the road.

The [competition controller](../../src/game/race-control.ts) reads sector budgets from the track catalog. A race can use the checkpoints in the track or sample distances along a shared leg. Track 1 uses the road after the roundabout. The [course](../../src/game/course.ts) interpolates crossings inside each physics tick. The controller freezes the outcome before the client advances a wreck or starts the [return drive](../../src/game/home-drive.ts). The [road limits](../../src/game/track-limits.ts) track the current road locally so the nearby finish cannot attract a driver entering the roundabout.

The [game entry](../../game/index.html) uses its own [Vite configuration](../../vite.game.config.ts) and builds to `dist-game/`. The [loading layer](../../src/game/main.ts) obtains verified [map packs](../../game/map-packs.mjs) from the browser cache or the web server. The game passes a local asset reader to the shared [map renderer](../../src/editor/map.ts). It can then decode nearby tiles while the packed data stays available locally. The [creation viewport](../../src/editor/README.md) keeps its original streamed data path and separate build.

The [engine failures](engine-failures.md) page describes the seeded draw of outcomes when the engine breaks and the line between simulation and presentation. The [effects playbook](../effects-playbook.md) records how that feature was developed and what a crash effect can reuse from it.

The [crash finales](crash-finales.md) page describes the crashes that end the race of the car and how they are shown. [What the driver does](driver-events.md) follows him when he leaves it. [Combos of the crashes](crash-combos.md) lists the moments that come of several outcomes at once, and the small touches that go with any crash.

The [collisions](collisions.md) page describes how the car hits the obstacles of the map, what each contact records and what it does to both sides.

The [car damage](car-damage.md) page describes what blows do to the bodywork, the lamps, the windows, the loose parts and the wheels of the car.

The [ground surfaces](surfaces.md) page describes how the car finds what lies under each wheel and how that changes its grip.

The [characters](characters.md) page explains how the people in the game are built and how Pamela gives the start.

The [saved drives, replay and AI driving proposal](drive-replays.md) describes how human and programmatic drivers could share the same simulation and recording format.

The [AI driver guide](ai-driver.md) explains how to train Sector best on Track 1, check its full lap and watch it drive or race its ghost in the Lab. It also documents the separate offline neural network experiments.
