# Map assets and attribution

The [track catalogue](tracks/index.json) stores the initial countdown followed by the seconds added at each checkpoint. Each course uses the rounded-up differences between successive crossings in its own manual calibration lap, starting from the signal. The difficulty comes from the catalogue. Each card shows the distance of the shortest playable route.

Each entry also defines its garage. The forward vector points from the bays toward the road. Each bay gives the vehicle model, its display name and its centre in map coordinates. Both tracks space the Torino, Rally Hatch and Mini Cooper across the diagonal markings beside the start to leave room for the wide Torino.

Both selection cards use the same OpenStreetMap geography and Catastro building footprints as the local map. Run `node tools/build-track-backdrop.mjs` from the project root after changing those tiles or the course extent to refresh both backdrops.

[Track 2](tracks/track-2.json) follows the [112 saved street sections](../editor/selections/street-track-2.json). The [road surfaces](map-details/corridors/san-sebastian-surfaces.json) and [frontage](map-details/corridors/san-sebastian-frontage.json) connect Pedro González and Radio Peninsular through San Sebastián. The local street geography guides the road edges. Junction widths, crossings and kerbs are approximations for driving.

Vite serves these files from the app's public base. The map includes a municipal boundary, an elevation grid, a painted overview and tiled layers with 400 m cells.

| Layer | Contents |
| --- | --- |
| [Geography](geo/index.json) | Municipal outline, roads, crossings, surface rail and land cover |
| [Buildings](buildings/index.json) | Building volumes and residential plots. The game loads the tiles along its tracks to make the exported buildings solid |
| [Terrain](terrain/index.json) | Indexed ground tiles, elevation grid and painted overview |
| [Trees](trees/index.json) | Tree locations and estimated canopy heights |
| [Textures](textures) | Sky, sand, rock and asphalt images |
| [Rendered map assets](map-details/index.json) | Detailed terrain images, compressed glTF objects, shaped elevations, lighting and scenery textures |

[Place anchors](geo/places.json) preserve the source map's neighborhood names and the palace label. Their coordinates approximate named areas for the editor readout. Street selection and the street readout use road segments from the geography tiles. The [street index](geo/streets.json) provides destinations for the address search.

The [atlas image](geo/atlas.webp) is the original north-up map used by the creation minimap. It spans −6,400 to 4,800 metres on both axes.

The map files were imported from [`gta-boadilla` at `003baa8`](https://github.com/ddonofrio/lw-tests/tree/003baa8/gta-boadilla). The source project's [regeneration guide](https://github.com/ddonofrio/lw-tests/tree/003baa8/gta-boadilla/scripts) describes the generators, source downloads and offline inputs. Use it to regenerate and review the derived data and update the matching layer index when refreshing the map.

The rendered assets were exported from the same revision. The 407 terrain images and the overview preserve the original surface painting and bake its road, meadow, rock and beach finishes. The 321 glTF tiles preserve building and landmark geometry, road markings, planting beds, street furniture and coastal props. Repeating façade and roof textures represent the original building finishes. The exported sky and water are baked images. Tree positions use the original binary tiles with the exported canopy atlas. Elevations use little-endian signed centimetres at 10 m spacing in row-major order.

## Geographic data

- Municipal outline, roads, crossings, rail and land cover © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [Geofabrik Madrid extract](https://download.geofabrik.de/europe/spain/madrid/) was dated 20 December 2026. Projected vectors are included in [geo](geo).
- Buildings, floor counts and parcels © Dirección General del Catastro, Ministerio de Hacienda. The [INSPIRE](https://www.catastro.hacienda.gob.es/webinspire/index.html) municipal archives for 28022 were dated 21 August 2026. See the [source license](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia.pdf).
- Derived from PNOA 2023, MDT05-cob1, MDSNV and MDSNE 2008–2015, IGN and OA CNIG, CC BY 4.0 scne.es. See the [IGN terms](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf).

## Textures

[Poly Haven](https://polyhaven.com/license) provides the CC0 source textures. [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest was tone mapped for [sky.jpg](textures/sky.jpg). [Coast Sand Rocks 02](https://polyhaven.com/a/coast_sand_rocks_02), [Sand 01](https://polyhaven.com/a/sand_01) and [Asphalt 02](https://polyhaven.com/a/asphalt_02) provide surface detail.

[Three.js license](THREE-LICENSE.txt) accompanies the creation viewport build.

## Nacedero corridor

The [corridor correction](map-details/corridors/nacedero.json) covers the stored Easy Track 1 First part selection across Avenida de España, Avenida de Adolfo Suárez and Calle de los Mártires. Its [driving surfaces](map-details/corridors/nacedero-surfaces.json) adapt the original 2023 PNOA traces for legibility. The art pass widened the two-way approaches, extended the visible junction branches and reworked the angled parking bays before the bridge. The paint polygons are clipped to asphalt and split at the 10 m terrain grid and its diagonals. The editor uses a shared map of these surfaces for the terrain and bridge, and suppresses exported markings and furniture where the correction takes over. The roadway crosses above the stream on the separately modeled deck.

The roadway span and stream alignment follow [OpenStreetMap way 259997602](https://www.openstreetmap.org/way/259997602) and [the Nacedero waterway](https://www.openstreetmap.org/way/30161987). The bridge's brick arch and stone parapets follow the [municipal monument record](https://www.visitaboadilla.com/en/monumentos/bridge-over-nacedero-stream-madrid-boadilla-highway). The side corridor uses the [pedestrian bridge record](https://impregna.es/pasarela-de-madera-del-nacedero-la-renovacion-que-conecta-el-parque-y-el-palacio-del-infante/) and [municipal sidewalk photographs](https://ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/obras-para-mejorar-la-accesibilidad-en-la-acera-de-la-avenida-adolfo). The [municipal roundabout photograph](https://ayuntamientoboadilladelmonte.org/sites/default/files/images/50172821282_68897a91e0_k.jpg) informs the island paving, planting and lighting. Pole locations on the island are approximate.

Street-facing details follow cadastral building footprints and available street-level references, including the [Princesa Doña Leonor library project](https://www.matoscastillo.com/proyectos/biblioteca-municipal-de-boadilla-del-monte-madrid.html). Photographs informed documented frontages. Other finishes, openings and thresholds were fitted to the building forms and existing terrain.

The [replacement blocks](map-details/corridors/nacedero-blocks.json) consolidate cadastral parts into simplified silhouettes for thirteen buildings. The gate, shutters, flower boxes, hipped roof, storey counts and trees are artistic choices. The first edge of the Nacedero block is its short end facing the parking bays. The building mesh uses this order to place the roof ridge and chimneys.

Each tile's removal table stores the source index count and half-open index ranges per glTF primitive. Regenerate these ranges together with any change to the object exports. In cadastral file order, count the original generator's vertices by building finish for each building. Accumulate those counts independently per finish, omit empty finishes and merge consecutive ranges of selected buildings. Vertex welding retains the index order. Check the [corridor suite](../tests/editor-corridor.test.mjs) and inspect the rendered blocks after regeneration, since counts alone cannot detect reordered triangles.

## Mártires and Majadahonda corridor

The [surface treatment](map-details/corridors/martires-surfaces.json) follows the 44 sections saved as [limpiar-2](../editor/selections/street-limpiar-2.json). It joins the Nacedero exit and follows Calle de los Mártires into Carretera de Majadahonda at the Flag Roundabout. The terrain blends the surface treatment into the existing map at side-road exits. Crossings, parking pockets and splitters follow the layout seen in [Google Maps satellite imagery](https://www.google.com/maps/@40.4089,-3.8782,17z/data=!3m1!1e3?hl=es) and the [IGN PNOA orthophotos](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetCapabilities).

The [frontages](map-details/corridors/martires-frontage.json) use cadastral footprints and simplify their roofs and openings at driving distance. Geolocated photographs inform the shop windows and awnings at [Mártires 13](https://st3.idealista.com/data/catastro/28/022/5735101VK2753N), the [glazed bays across from the convent](https://st3.idealista.com/data/catastro/28/022/5735201VK2753N), the [convent frontage](https://st3.idealista.com/data/catastro/28/022/5738303VK2753N), the [gated residential frontage](https://st3.idealista.com/data/catastro/28/022/5636701VK2753N), the [civic frontage](https://st3.idealista.com/data/catastro/28/022/5738302VK2753N) and the [commercial corner](https://st3.idealista.com/data/catastro/28/022/5437902VK2753N). Openings and finishes on parcels without street photographs are estimates.

Municipal references show the [cypress planting on the approach](https://www.ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/obras-de-acondicionamiento-de-la-carretera-de-majadahonda-en-boadilla) and the [striped kerbs, stone apron and flag at the roundabout](https://ayuntamientoboadilladelmonte.org/sites/default/files/documentos/boletines/12diciembre_revista.pdf#page=5). The modeled junction follows the photographed layout. The [later proposed bypass lanes](https://ayuntamientoboadilladelmonte.org/sites/default/files/documentos/boletines/boadilla_municipal-2026_125_web_optimizado.pdf#page=4) are outside that source period.

Regenerate the corridor removal tables whenever the object tiles are re-exported. In shared tiles, each table addresses the original index order. The editor validates the plans together before applying them.

## Pozuelo road and palace approach

The [Pozuelo road surfaces](map-details/corridors/pozuelo-surfaces.json) follow the 613 m of the M-513 between the Flag Roundabout exit and the join with the palace approach. Beyond the painted splitter, the road has one lane each way, pale gravel shoulders, continuous edge lines and a centerline that changes from solid to broken and back. The open roadside retains the map's set-back paths and building volumes. The [tree placements](map-details/corridors/pozuelo-frontage.json) supplement the exported vegetation in observed roadside groups. The [Google street map](https://www.google.com/maps/@40.41036,-3.87751,17z?hl=es), [satellite view](https://www.google.com/maps/@40.41036,-3.87751,17z/data=!3m1!1e3?hl=es) and [IGN orthophotos](../.agents/investigations/map-02.md#evidence) informed the layout. Street View returned no images at six sampled positions. Canopy sizes, gravel color and grass color were approximated from aerial views.

The [palace approach surfaces](map-details/corridors/palace-surfaces.json) join the M-513 to the roundabout and the paved avenue toward the palace. [Palace frontage and planting](map-details/corridors/palace-frontage.json) give the avenue its tree lines. The July 2023 IGN PNOA tiles `1_-1`, `1_-2`, `2_-1` and `2_-2` from the source project informed the alignment, roundabout and paths, alongside the [Google street map](https://www.google.com/maps/@40.4079,-3.8729,18z?hl=es) and [satellite view](https://www.google.com/maps/@40.4079,-3.8729,18z/data=!3m1!1e3?hl=es). Street View returned no images at four sampled positions. The [plaza restoration description](https://www.soloboadilla.es/actualidad/noticia/news/la-nueva-explanada-del-palacio/) describes granite cobbles, granite bands and lindens. The [municipal gallery](https://ayuntamientoboadilladelmonte.org/tu-alcalde/galeria-multimedia/visitando-la-explanada-del-palacio-del-infante-don-luis-donde-hemos) shows the pavement and bollards at street level. Individual fixtures and planter dimensions were approximated.

## Historic-center repair

The [repair-2 selection](../editor/selections/street-repair-2.json) covers 101 saved sections across the historic center, Paseo de Madrid and Ronda de San Babilés to the northern junction. Google Street View informed the street-level appearance and IGN orthophotos informed the alignment. [Survey references](../.agents/investigations/map-03.md#evidence)

- The historic center uses gray block carriageways, flush sidewalks, marked parking and complete replacement buildings at the surveyed street faces. [Surfaces](map-details/corridors/repair-2-casco-surfaces.json) · [Frontage](map-details/corridors/repair-2-casco-frontage.json)
- Paseo de Madrid keeps the two carriageways and their raised median, with a flush pedestrian refuge where the paired zebra crossings meet. At the Nacedero junction, the original outer kerbs frame both roads. The Paseo layer owns the small grass island and its closed kerb. Keep pavement strips out of the junction when updating either layer. The two apartment blocks at the Calabia bend use graphite roofs. [Surfaces](map-details/corridors/repair-2-paseo-surfaces.json) · [Frontage](map-details/corridors/repair-2-paseo-frontage.json)
- The Ronda and Majadahonda corridor models separated carriageways, parking pockets, walls, splitter islands and the gravel and planted center of the northern roundabout. [Surfaces](map-details/corridors/repair-2-ronda-surfaces.json) · [Frontage and planting](map-details/corridors/repair-2-ronda-frontage.json)

The editor and downloadable game map use the same [corridor catalog](../src/editor/corridor-catalog.ts). The later surface layers can open a kerb or clear a superseded Nacedero stripe at a junction.

Each treatment uses a separate, bounded material atlas sampled by the terrain and original road paint only in intersecting tiles. Paint follows the terrain mesh. Small clearings suppress exported props where the edited street details take over. Reference imagery stays separate from the modeled world and procedural materials.
