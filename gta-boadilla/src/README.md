# 3D viewer

[Development](DEVELOPMENT.md) · [Project](../README.md)

[main.ts](main.ts) initializes WebGL, loads the fixed layers and starts the render loop. The entry page is [index.html](../index.html).

- [map.ts](map.ts) owns the metric grid, elevation sampling, shoreline, road queries and tile selection. [stream.ts](stream.ts) requests and releases the [map layers](../public/README.md).
- [terrain.ts](terrain.ts) builds the overview and local ground meshes. [environment.ts](environment.ts) supplies lighting, shadows, sky and sea.
- [buildings.ts](buildings.ts), [vegetation.ts](vegetation.ts), [details.ts](details.ts) and [markings.ts](markings.ts) build the visible features in each tile.
- [navigation.ts](navigation.ts) defines the camera and destinations. [interface.ts](interface.ts) handles the map, compass, local place labels, search and controls. The island overview hides the local labels. [style.css](style.css) lays out the interface.

Add a destination to `stops` in the navigation module. The atlas and search share this list. Check the viewpoint at street level and from the air.
