# MAP-02 · M-513 carriageway and frontage

Status: Confirmed. Stage: Rendering validation. Opened 23 December 2026.

## Reason

The Track 1 polish request continues the approved Nacedero and Mártires treatments along the M-513. The existing map must still convey the transition from the town to open woodland.

## Explanation

Compare street and satellite maps with georeferenced orthophotos. Reconstruct the markings and shoulders for the two-way road and keep the adjacent tracks and trees off the carriageway. Both roadway seams should read continuously at driving height.

## Evidence

The [Google Maps street map](https://www.google.com/maps/@40.41036,-3.87751,17z?hl=es) and [satellite view](https://www.google.com/maps/@40.41036,-3.87751,17z/data=!3m1!1e3?hl=es) show the M-513 and the paths on either side. Street View returned no images for six eastbound positions sampled from 40.411015, −3.880262 to 40.409553, −3.873976.

Four `OI.OrthoimageCoverage` panels from the [IGN PNOA WMS service](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetCapabilities) at six pixels per metre show a single lane each way beyond the Flag Roundabout, changing centerline paint and continuous white edge lines. The request bounds in EPSG:25830 are listed from west to east.

| West | South | East | North |
| ---: | ---: | ---: | ---: |
| 425275 | 4473690 | 425425 | 4473775 |
| 425411 | 4473618 | 425564 | 4473737 |
| 425548 | 4473568 | 425704 | 4473670 |
| 425690 | 4473540 | 425860 | 4473638 |

The roadway is roughly 7.6 to 8 m wide through the open section, with a broader Flag Roundabout exit. Continuous edge lines frame the centerline, which becomes long dashes through the middle bends and returns to solid on the palace approach. A municipal study [proposes additional lanes](https://www.ayuntamientoboadilladelmonte.org/sites/default/files/documentos/ordenanzas/platerbo_2024_-_aprobado_jgl_18.04.2024_diligenciado.pdf) and the [later roundabout project notice](https://www.ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/en-licitacion-la-redaccion-del-proyecto-de-construccion-de-carriles-de) describes planned slip lanes. The reconstructed layout follows the aerial survey.

## History

- 23 December 2026 · Opened and compared the first map references.
- 23 December 2026 · Measured the road, rebuilt both shoulders and inspected both surface joins from road height. A [terrain paint test](../../tests/editor-corridor.test.mjs) covers the diagonal gaps observed in the first renders.

## Next step

Reopen if a later orthophoto or direct ground survey records a changed lane layout, shoulder line or roadside feature.
