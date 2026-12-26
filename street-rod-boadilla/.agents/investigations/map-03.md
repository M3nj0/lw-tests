# MAP-03 Repair the saved historic-center street selection

Status Confirmed · Reference and implementation · Opened 2026-12-24

## Reason

The maintainer saved [repair-2](../../editor/selections/street-repair-2.json) and asked for a street-level cleanup informed by Google Street View. The record contains 101 segments with a combined centerline length of approximately 1,219 metres, including branches.

## Explanation

Review the selected street faces, junctions and roadside edges in three sectors. Compare imagery with the existing metre-grid alignment and author road, paving, markings, furniture and frontage corrections within the selected surroundings. Check continuous coverage, neighboring joins and inclusion in both map entry points.

## Evidence

The [municipal phase-two announcement](https://ayuntamientoboadilladelmonte.org/boadilla-actualidad/noticias/avanza-la-remodelacion-del-casco-historico-con-la-obra-del-nuevo) describes work on the streets in the selection, including pavement, lighting and furniture. Record the date and source of each visible condition where available, since imagery can predate the works.

- **Casco.** Panorama metadata dates the modern flush sidewalks, gray rectangular-block carriageway and dashed blue parking stripes to October 2026. Other available panoramas date to February and June 2024. The newer turning views verify the reconstructed surfaces on streets where straight-on views still showed the former asphalt and raised edges. [Calvo Sotelo](https://www.google.com/maps/@?api=1&map_action=pano&pano=OTsF9yByXLAjstCVdq6Tdg&heading=52&pitch=0) · [Juan Carlos I](https://www.google.com/maps/@?api=1&map_action=pano&pano=L5f4IeLmsGwFfK76Wz6RzQ&heading=333&pitch=0) · [Vega](https://www.google.com/maps/@?api=1&map_action=pano&pano=ee5XcjelBcPw8wQ13PdmFQ&heading=98&pitch=0) · [García Noblejas](https://www.google.com/maps/@?api=1&map_action=pano&pano=5rfW9r02vd5KassfU8EqgA&heading=51&pitch=0)
- **Paseo.** Street-level views show the paved Enrique Calabia slip, glazed bays beside the park, separate asphalt arms on Paseo de Madrid, and paired zebra crossings with a flush refuge. The refuge occupies part of selected section 34. Capture months for these panoramas were unavailable. [Enrique Calabia](https://www.google.com/maps/@?api=1&map_action=pano&pano=3BIANF_Z6eqdvIomrMMtLQ&heading=287&pitch=0) · [Paseo crossing](https://www.google.com/maps/@?api=1&map_action=pano&pano=10WiW5tL9kUMJZL3QKU5_g&heading=90&pitch=0) · [Cadastral frontage](https://st3.idealista.com/data/catastro/28/022/5832001VK2753S)
- **Ronda.** Street-level views show separated carriageways, park walls, a marked parking median, a bus bay, the two-lane roundabout entry, and the central olive planting on gravel with flowering beds in the surrounding lawn. Capture months for these panoramas were unavailable. [Park edge](https://www.google.com/maps/@?api=1&map_action=pano&pano=_wvAuIQcexnd718rdN0X_g&heading=315&pitch=0) · [Adolfo Suárez crossing](https://www.google.com/maps/@?api=1&map_action=pano&pano=ymI-OaFYY82lSuUQFC6NTw&heading=338&pitch=0) · [Northern roundabout](https://www.google.com/maps/@?api=1&map_action=pano&pano=28P4AJU9oQoVX3wbBKez7Q&heading=176&pitch=0)
- **Alignment.** [IGN PNOA orthophotos](https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&REQUEST=GetCapabilities) aligned the authored surfaces to the map grid. Building footprint tracing used cadastral geometry. Materials and storefront details were simplified for the game scale.

## History

2026-12-24 opened the survey and assigned Casco, Paseo and Ronda sectors.

2026-12-24 verified street-level imagery in all three sectors, implemented the corridor layers and checked their shared seams. The corridor suite sampled the 101 sections in render order and verified the replacement batches for 17 buildings. Both production builds and all 126 tests passed.

2026-12-26 revisited the Paseo junction after the maintainer reported kerbs in the start straight. The old island and the second pavement boundary overlapped the new street layer. A wheel sample found a raised edge across the centre at 93.94 m. A wider sweep and Chrome views showed side strips and a second island contour after the initial centre-line cut. The [surface tests](../../tests/game-surfaces.test.mjs) now check both the approach and the second left turn. The final overhead view showed the lamp on the pavement and one continuous grass outline.

## Next step

Revisit individual finishes and frontages if newer imagery shows further changes to the renovated streets.
