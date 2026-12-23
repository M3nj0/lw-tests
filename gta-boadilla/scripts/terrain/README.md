# Terrain and canopy assets

See [development and regeneration](DEVELOPMENT.md) for build commands. The map uses offline terrain and canopy tiles generated from Spain’s National Geographic Institute (IGN) services.

## Terrain

The region spans 11,200 m east–west and north–south in ETRS89 / UTM zone 30N (EPSG:25830). Local `x` is easting minus 425,000 m, and local `z` is 4,473,000 m minus northing. Each local axis runs from −6,400 to 4,800 m.

- [The painted overview](../../public/terrain/painted.webp) covers the region at 4032 × 4032 pixels, north up. The [generator](paint.mjs) uses 144 pixels per tile and the viewer's [landscape](../../src/landscape.ts) and [paving](../../src/paving.ts) functions. It adds terracotta building footprints for the distant view.
- `public/terrain/base.webp` is a north-up 4096 × 4096 aerial reference. The viewer uses the painted overview and keeps this reference and the individual aerial photos out of the rendering pipeline.
- `public/terrain/heights.bin` contains 1121 × 1121 signed 16-bit little-endian samples. The rows run north to south and the columns run west to east. The grid includes both ends of each axis at 10 m spacing. Each sample represents decimetres above sea level.
- `public/terrain/{i}_{j}.webp` covers a 400 m square from `(400i, 400j)` toward the southeast. The 407 tiles containing land use 768 × 768 pixels, 1024 × 1024 in urban areas and 1600 × 1600 in the historic centre. The [land selector](land.mjs) omits squares entirely under the sea. `public/terrain/index.json` lists the available `i_j` names.

The orthoimages come from the [PNOA Máxima Actualidad WMS](https://www.ign.es/wms-inspire/pnoa-ma), layer `OI.OrthoimageCoverage`. Its mosaic metadata reports imagery from July 2023 at 0.25 m ground resolution for the center and corners of the region. The [MDT WCS](https://servicios.idee.es/wcs-inspire/mdt) provides the `Elevacion25830_5` first-coverage PNOA-LiDAR ground model at 5 m spacing. The generator interpolates that model to 10 m grid points and rounds to decimetres. The elevations range from 570.5 to 751.0 m across the region and from 582.2 to 751.0 m within the municipal outline.

## Canopy

`public/trees/index.json` lists the available 400 m `i_j` names. Each `public/trees/{i}_{j}.bin` contains three signed 16-bit little-endian values per point. The first two encode the east and south offsets from the tile’s northwest corner in decimetres. The third encodes the canopy height above ground in decimetres.

The [MDS WCS](https://wcs-mds.idee.es/mds) supplies the `mdsn_v025` first-coverage PNOA-LiDAR vegetation model at approximately 2.5 m spacing. The [generator](generate_trees.py) selects local canopy peaks at least 3.25 m tall inside the [municipal boundary](../../public/geo/boundary.json). It keeps the tallest candidates within a 5.2 m radius.

[Planting](planting.mjs) supplies the fictional coastal vegetation and the tree rows along the [lower palace gardens](../../src/gardens.ts). The upper terrace stays clear. All trunks must clear buildings, paths, roads, rails, water, sports grounds, parking and paved areas, including features in adjacent tiles. Outside the palace grounds at least 10 of 25 samples in a two-metre square around a candidate must look like foliage in the 2023 image. This colour check can miss dry or shaded trees.

The export contains 119,013 survey peaks, 6,237 coastal plants and 372 lower garden trees across 378 tiles.

## Attribution

- Obra derivada de PNOA 2023 CC BY 4.0 scne.es.
- Obra derivada de MDT05-cob1 2008-2015 CC BY 4.0 scne.es.
- Obra derivada de MDSNV 2008-2015 CC BY 4.0 scne.es.

See the [IGN license](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf) and the [SCNE product table](https://sistemacartograficonacional.gob.es/tablaProductos.php).
