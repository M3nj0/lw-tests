# Boadilla map data

© OpenStreetMap contributors. The outline, streets, trees, and land-cover geometries are derived from Geofabrik's Madrid extract for 2026-12-20 and distributed under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Source extract](https://download.geofabrik.de/europe/spain/madrid/) and [OpenStreetMap attribution](https://www.openstreetmap.org/copyright).

- [boundary.json](boundary.json) holds the closed exterior ring of [municipal relation 345607](https://www.openstreetmap.org/relation/345607).
- [index.json](index.json) lists the available `{i}_{j}` tile IDs. Tiles have `roads`, `areas`, and optional `trees`, `crossings` and `rails` arrays. Crossings are marked points. Rail lines are surface track polylines.
- Roads carry a polyline `p`, an OpenStreetMap highway type `t`, a mapped or estimated width in meters `w`, and an optional name or route reference `n`. Areas carry an open exterior ring `p`, optional open hole rings `h`, and a land-cover type `t`. Trees are individual mapped points.
- [atlas.webp](atlas.webp) is the north-up map image used by the game. It covers `[-6400, 4800]` on each axis and includes [building footprints from the Spanish Cadastre](../../scripts/buildings/generate.py).
- [streets.json](streets.json) lists search destinations as `[name,x,z,bearing]`. Bearings are in degrees clockwise from north.

Coordinates are `[x,z]` in meters. From ETRS89 / UTM zone 30N (EPSG:25830), `x` is easting minus 425000 and `z` is 4473000 minus northing. Tile coordinates are `floor(x / 400)` and `floor(z / 400)`.

See the [tile generator](../../scripts/osm/README.md) to refresh the extract and rebuild this directory.
