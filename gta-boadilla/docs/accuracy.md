# What the model represents

[Guide](README.md) · [Sources and licenses](../public/README.md)

One world unit represents one metre. The island follows Boadilla del Monte's municipal boundary, which covers about 47.16 km². The camera, streets, buildings and painted terrain share the same projected coordinates.

## Real data and approximations

- **Relief** uses an IGN ground elevation grid sampled every 10 metres. The viewer shifts mainland elevations down by 562 metres to make room for an artificial sea level. Relative heights inland retain their scale.
- **Ground colours** follow mapped land cover, including parks, woodland, water, plazas and car parks. Areas without a mapped surface use meadow green. The viewer draws the terrain from these shapes. Aerial photos help place trees during map preparation and stay out of the scene.
- **Buildings** use 6,811 cadastral footprints with distinct parts, floor counts and courtyards, plus 173 OpenStreetMap footprints from a buffer band just beyond the boundary that carry nearby developments such as Montepríncipe. For 5,842 buildings at least one part has a usable LiDAR height estimate. Other parts use storey counts. Roof shapes, windows, doors and materials are reconstructed. The palace and formal gardens have custom detailing.
- **Streets** follow mapped paths with measured or estimated widths and run into a 260-metre buffer band beyond the boundary so nearby developments stay connected. Road markings, streetlights, kerbs, tracks and intersections are simplified. Bridges and tunnels can appear at ground level. Neighbourhood labels are approximate.
- **Palace gardens** use a treeless upper terrace and 32 plots in the lower garden. The paths and bed patterns follow the aerial view. The 372 trees along the lower walks, flowers and hedge heights are artistic estimates.
- **Gardens and trees** include 5,008 residential plot outlines and 119,013 canopy peaks. The viewer uses peaks that have foliage in the aerial photo and clear mapped paths, buildings, water and paved areas. The surveys come from different years. Some trees may be missing or misplaced.
- **Appearance** uses a fixed afternoon sky, warm roofs and a mix of lit and unlit windows. Lighting, colours and planting do not represent live conditions.
- **Coast** extends roughly 285 metres beyond the real boundary with a gradual transition to sand and water. The shoreline, coastal planting, beach furniture and beach names are invented.

![The entire island seen from above](island.jpg)

## Level of detail

The painted overview stays visible while the browser requests finer 400-metre squares around the camera. It adds road markings, textured buildings, planting and street furniture at close range. At panorama height it releases the detailed squares and shows building footprints in terracotta. Distant features can change appearance as you approach them.

This is an exterior map for exploration. Interiors, traffic, physics and collisions are outside its scope.
