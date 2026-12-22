# What the model represents

[Guide](README.md) · [Sources and licenses](../public/README.md)

One world unit represents one metre. The island follows Boadilla del Monte's municipal boundary, which covers about 47.16 km². The camera, streets, buildings and aerial imagery share the same projected coordinates.

## Real data and approximations

- **Relief and imagery** use IGN aerial photography and a ground elevation grid sampled every 10 metres. The viewer shifts mainland elevations down by 562 metres to make room for an artificial sea level. Relative heights inland retain their scale.
- **Buildings** use 6,811 cadastral footprints with distinct parts, floor counts and courtyards, plus 173 OpenStreetMap footprints from a buffer band just beyond the boundary that carry nearby developments such as Montepríncipe. For 5,842 buildings at least one part has a usable LiDAR height estimate. Other parts use storey counts. Roof shapes, windows, doors and materials are reconstructed. The palace and formal gardens have custom detailing.
- **Streets** follow mapped paths with measured or estimated widths and run into a 260-metre buffer band beyond the boundary so nearby developments stay connected. Road markings, streetlights, kerbs, tracks and intersections are simplified. Bridges and tunnels can appear at ground level. Neighbourhood labels are approximate.
- **Gardens and trees** include 5,008 residential plot outlines and 184,531 potential canopy peaks. Hedges, gates, species and individual trees are estimates. Photography and the surveys come from different years.
- **Coast** extends roughly 285 metres beyond the real boundary with a gradual transition to sand and water. The shoreline, coastal planting, beach furniture and beach names are invented.

![The entire island seen from above](island.jpg)

## Level of detail

The overview stays visible throughout a visit. The browser requests finer 400-metre squares around the camera. It adds road markings, textured buildings, planting and street furniture at close range. At panorama height it releases the detailed squares. Distant features can change appearance as you approach them.

This is an exterior map for exploration. Interiors, traffic, physics and collisions are outside its scope.
