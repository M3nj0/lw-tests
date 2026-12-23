# Preview track 1 with roundabout alternatives

The maintainer marked [track-1-v1-draft](../../editor/selections/street-track-1-v1-draft.json) and requested a track selector and directional arrows. The [published track](../../public/tracks/track-1-v1-draft.json) kept the 158 selected sections, starting at the Avenida de España crossing by the Nacedero parking area. Two existing footway segments joined the last selected street to the marked pedestrian finish by the palace. The routes through the Mártires roundabout split from one junction and rejoined at the same exit.

The [track model](../../src/track.ts) added directed legs and retained linear track support. The [track selector](../../src/editor/track-view.ts) loaded the active entry and switched previews without changing the map controls. The [arrows](../../src/track-arrows.ts) followed each leg half a metre above the road surface.

`npm.cmd test` passed 40 tests and `npm.cmd run build` produced the production bundle. Desktop Chrome showed the default track in the development editor and production preview. It switched between the track and an empty preview, and rendered both roundabout alternatives in the development editor.
