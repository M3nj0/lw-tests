# Set up competition and the circuit selector

The [client](../../src/game/client.ts) kept only Competir. Track 1 showed the complete roundabout in its preview. A disabled padlock reserved the second position. The [HUD](../../src/game/race-hud.ts) and [race clock](../../src/game/race-control.ts) gained their component checks ahead of wiring the driving phases. The [catalogue](../../public/tracks/index.json) defined four common gates and five separate time allowances. Their distances kept the roundabout open in either direction.

The focused menu test first detected the practice option. The course, selector, HUD and race clock tests passed after implementation, as did TypeScript. The browser check remained for the integrated race.
