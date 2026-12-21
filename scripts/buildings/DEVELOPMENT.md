# Develop the building layer

Follow the [project development guide](../../DEVELOPMENT.md). Run these commands from the repository root with Node.js 24 and `uv`.

## Regenerate

```sh
uv run scripts/buildings/generate.py --download-heights
```

The generator downloads the municipal INSPIRE building and parcel ZIP archives and the building-height GeoTIFF for the map extent. The output goes to `public/buildings`. Use local downloads when repeating a build or pinning a specific source snapshot.

```sh
uv run scripts/buildings/generate.py --archive /path/to/28022.zip --parcels /path/to/parcels.zip --heights /path/to/building-heights.tif
```

If the local certificate store cannot verify the source server, obtain the archives from [INSPIRE](https://www.catastro.hacienda.gob.es/webinspire/index.html) with a trusted browser and supply the local paths. Use `--output` to direct a trial export to another directory. The generator emits the current tile index, and the application only loads tiles included in that index. Update the [source credits](README.md#data-attribution) if the input snapshot changes. When footprints change, regenerate the [canopy](../terrain/DEVELOPMENT.md) to refresh vegetation exclusions, then rebuild the [OSM atlas](../osm/README.md).

## Tile and rendering conventions

- `index.json` lists the tile names as strings. Each `i_j.json` is an array of buildings. Each building has its source `id`, a `[x, z]` center and a `parts` array. The optional `kind` distinguishes the palace and industrial sites. The optional `garden` holds a simplified, inset parcel ring for eligible low-rise homes.
- Each part has its `floors`, optional LiDAR `height` in metres above terrain, and `rings`. The first ring is the exterior. Later rings are holes. Rings are open and use metres in shifted EPSG:25830, with `x = easting - 425000` and `z = 4473000 - northing`.
- The generator omits below-ground parts and unions adjacent parts of each building that have the same floor count. Each building belongs to the single 400 m tile containing its area-weighted center, even if its parts extend beyond that tile.
- The height is the 70th percentile of positive, plausible in-footprint LiDAR cells when enough are available. The renderer uses the supplied terrain sampler to place walls, with storey-based heights as fallback.
- The near and far renderers share the same world coordinates and roof silhouette. The near material adds façade finishes in the shader. The tile owner disposes each mesh’s geometry and tile-specific roof materials on eviction. The renderer owns the shared materials.

## Tests

```sh
node --test tests/buildings.test.mjs
PYTHONDONTWRITEBYTECODE=1 uv run --with shapely==2.1.2 --with rasterio==1.5.0 python -m unittest discover -s scripts/buildings
npm test
```

The Python fixture builds an artificial GML archive, then checks the tile center, courtyard, above-ground storeys and adjacent-part merge. The JavaScript tests raycast the Three.js meshes and verify terrain height, open courtyards, shared materials and the close and distant roof shapes.
