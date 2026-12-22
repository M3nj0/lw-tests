# Building volumes

See [Development](DEVELOPMENT.md) for regeneration, tile structure, and tests.

- [Generator](generate.py) converts municipal INSPIRE building parts, parcels and a LiDAR height raster into the [building tiles](../../public/buildings).
- [Renderer](../../src/buildings.ts) builds façades and roofs in world coordinates with one mesh per tile and shared materials for distant tiles. Close tiles use their own roof texture from the aerial imagery.
- [Generator tests](test_generate.py) and [renderer tests](../../tests/buildings.test.mjs) cover the tile contract, courtyards, height placement, detail levels, and material sharing.

The buildings use the municipality of Boadilla del Monte (28022), with 6,811 building records in 174 tiles. The generator also exported simplified outlines of 5,008 residential plots for fences and garden walls. Entrances are inferred from the nearest roads. Roof height estimates use LiDAR wherever sufficient measurements fall inside the footprint. The remaining parts use floor counts. Façades, roof shapes, and architectural details are visual approximations. The Palacio del Infante Don Luis uses its cadastral wings and separate tower volumes, with a façade modeled using the municipal plans and restoration photographs. [Palace plans](https://palaciodeboadilla.es/planos-del-palacio-del-infante-don-luis-madrid/), [restoration photographs](https://www.comunidad.madrid/patrimonio-cultural/restauracion-ala-este-palacio-infante-don-luis).

## Data attribution

- Building footprints, parcel outlines and above-ground floor counts © Dirección General del Catastro, Ministerio de Hacienda. INSPIRE Buildings and Cadastral Parcels, Boadilla del Monte (28022), snapshot dated 21 August 2026. The published tiles are adapted for the 3D map. [Madrid ATOM catalogue](https://www.catastro.hacienda.gob.es/INSPIRE/buildings/28/ES.SDGC.bu.atom_28.xml), [INSPIRE license](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia.pdf).
- Roof height estimates derived from the PNOA-LiDAR normalized building surface model MDSnE2.5, 2.5 m, accessed 21 December 2026 via IGN's elevation service. CC BY 4.0, Instituto Geográfico Nacional and OA CNIG. [Elevation service](https://wcs-mds.idee.es/mds?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities), [IGN license](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf).
