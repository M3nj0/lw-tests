# Let simultaneous bangs and camera moves finish properly

The design review of the first failures found four small faults.

- Two failures that started together shared one bang voice, and the last one silenced the other. A backfire with a head gasket was almost silent. The [sound](../../src/game/sound.ts) now keeps the loudest of each part. The big booms already did so.
- A camera move froze when the car crossed the finish line. The [chase camera](../../src/game/chase.ts) now lets it run out there.
- The end of a camera move depended slightly on the frame rate. It no longer does.
- [Loose parts](../../src/game/debris.ts) that lay still kept asking for the height of the road. They stop once they rest.

Tests cover each one. All tests, the type check and the game production build passed. The sound still had to be judged by ear.
