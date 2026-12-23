# Assets and attribution

[Project](../README.md) · [Regeneration](../scripts/README.md) · [Accuracy](../docs/accuracy.md)

Vite serves these files from the site root. The viewer starts with the overview, elevations, atlas and layer indices. It then requests individual 400 m tiles. Each layer has its own `index.json`. Add derived tiles through the corresponding generator and document new assets and licenses here.

| Folder | Supplied layer |
| --- | --- |
| [geo](geo/README.md) | Municipal outline, 347 tiles, map image and 448 named street destinations |
| [buildings](buildings/index.json) | 174 tiles of building volumes and residential plots |
| [terrain](terrain/index.json) | 407 land tiles, a [painted overview](terrain/painted.webp), offline IGN imagery and a 10 m elevation grid |
| [trees](trees/index.json) | 378 tiles with 125,622 tree positions and estimated heights, including the coast and palace gardens |
| [textures](textures) | Sky, sand, rock and asphalt images |

[mark.svg](mark.svg) is the site icon. [Third-party notices](THIRD_PARTY.txt) accompany Three.js, Lucide, Barlow Condensed and Manrope.

## Geographic data

- Municipal outline, roads, crossings, light rail and land cover © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [Madrid extract](https://download.geofabrik.de/europe/spain/madrid/) was dated 20 December 2026. Projected and clipped vector data is available in [geo](geo/README.md).
- Buildings, floor counts and parcels © Dirección General del Catastro, Ministerio de Hacienda. The [INSPIRE](https://www.catastro.hacienda.gob.es/webinspire/index.html) municipal archives for 28022 were dated 21 August 2026. The [building exporter](../scripts/buildings/README.md) combines parts and simplifies parcels for the viewer. See the [source license](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia.pdf).
- Obra derivada de PNOA 2023, MDT05-cob1, MDSNV y MDSNE 2008-2015 CC BY 4.0 scne.es, IGN y OA CNIG. See [IGN terms](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf) and the [terrain and canopy sources](../scripts/terrain/README.md). The generators retile aerial photos, sample elevations, estimate roof heights and select canopy peaks.

The [overview painter](../scripts/terrain/paint.mjs) combines the OpenStreetMap land cover and paths, cadastral footprints and the palace garden plan. The viewer loads this image and draws nearby ground from the vector data. The aerial photographs remain available for offline map preparation.

## Textures

[Poly Haven](https://polyhaven.com/license) provides CC0 assets. [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest was tone mapped for [sky.jpg](textures/sky.jpg). [Coast Sand Rocks 02](https://polyhaven.com/a/coast_sand_rocks_02), [Sand 01](https://polyhaven.com/a/sand_01) and [Asphalt 02](https://polyhaven.com/a/asphalt_02) provide surface detail.
