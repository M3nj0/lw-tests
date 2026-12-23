# Viewer checks

[Development](DEVELOPMENT.md) · [Project](../README.md)

- [Map](map.test.mjs) and [island](island.test.mjs) check real tile coverage, metric geometry and the shoreline.
- [Buildings](buildings.test.mjs), [terrain](terrain.test.mjs) and [details](details.test.mjs) exercise mesh construction, placement, colours and road markings.
- [Landscape](landscape.test.mjs) and [paving](paving.test.mjs) check ground coverage, polygon holes, garden paths and the drawing order at intersections.
- The [palace garden tests](gardens.test.mjs) check the lower plots, tree-lined walks and open lawns on both terrain tiles.
- [Navigation](navigation.test.mjs) moves the camera with keys, mouse, wheel and fingers.
- [Documentation](docs.test.mjs) checks relative file links and the README hierarchy.
- [Browser journeys](explore.e2e.mjs) check local labels, source credits, navigation, loading recovery and travel without downloading aerial photographs.

Add a behaviour to the relevant test file, or start a new one for an independent module. Each [generator](../scripts/README.md) has its own Python fixtures.
