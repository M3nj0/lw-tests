# OpenStreetMap tiles

This module turns the Madrid OpenStreetMap extract into [Boadilla's municipal outline and game tiles](../../public/geo/README.md). See the [development guide](DEVELOPMENT.md) for regeneration, conventions, and tests.

- [generate.py](generate.py) reprojects, classifies and clips the map geometry, including marked crossings and surface light rail.
- [atlas.py](atlas.py) renders the map and indexes named streets for search.
- [test_atlas.py](test_atlas.py) checks map alignment, area fills, and street destinations.
- [test_generate.py](test_generate.py) exercises the command against a local OpenStreetMap fixture.

© OpenStreetMap contributors. The map data comes from the [Geofabrik Madrid extract](https://download.geofabrik.de/europe/spain/madrid/) and is distributed under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright).
