# MAP-04 — Track 1 finish and return

Open · Geometry check · Track 1 · 2026-12-25

## Reason

The maintainer requested the Palace pedestrian crossing as the finish and a drive back to the original parking space.

## Explanation

Compare the saved selection and the painted crossing with the published route. Check that the return follows the road, crosses the start and ends in the same bay.

## Evidence

The [original preview](../notes/2026-12-23-editor-track-preview.md) extended the selected route with two footway segments. The original published endpoint was at (731.07, −259.72).

The saved selection has 157 street sections and a separate half-metre footway marker. The two connecting footway segments and that marker turned the driver off the street. The last street ends at (741.20, -249.98). Twenty paint polygons in the [surface data](../../public/map-details/corridors/nacedero-surfaces.json) lie within 6 m of it. The [track test](../../tests/track.test.mjs) checks the selected streets and paint on both sides of the line.

## History

2026-12-25 — Opened the geometry check.

## Next step

Sample the parking manoeuvre against the mapped road and obstacles.
