# Viewer checks

[Development](DEVELOPMENT.md) · [Project](../README.md)

- [Map](map.test.mjs) and [island](island.test.mjs) check real tile coverage, metric geometry and the shoreline.
- [Buildings](buildings.test.mjs) and [details](details.test.mjs) exercise mesh construction, placement and road markings.
- [Navigation](navigation.test.mjs) moves the camera with keys, mouse, wheel and fingers.
- [Documentation](docs.test.mjs) checks relative file links and the README hierarchy.
- [Browser journeys](explore.e2e.mjs) check local labels, navigation and loading recovery through the visitor interface.

Add a behaviour to the relevant test file, or start a new one for an independent module. Each [generator](../scripts/README.md) has its own Python fixtures.
