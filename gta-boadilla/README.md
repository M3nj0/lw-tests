# Boadilla del Monte in 3D

[Explorer guide](docs/README.md) · [Development](DEVELOPMENT.md) · [Project rules](AGENTS.md)

Explore Boadilla del Monte in late afternoon light. Follow the painted roads between meadows, fly over the palace gardens or see the whole municipality as an island. The Vite SPA renders a metric 3D map with Three.js. It streams nearby detail from local files and releases it as the camera moves. Free movement through walls is intentional.

![View of the palace, gardens and old town from the viewer](docs/palace.jpg)

## Start exploring

Use Node.js 24 and a browser with WebGL 2. Run these commands in the project directory.

```sh
npm ci
npm run dev
```

Open [the viewer](http://127.0.0.1:28660/). Press **M** to search for a street, **V** to switch between walking and flying and **R** to return to the palace. The app includes all its map data. It requires no API key or data generation.

## Project map

- [Visitor guide](docs/README.md) covers controls, destinations and reconstruction limits.
- [Viewer](src/README.md) contains the camera, island, renderer and interface.
- [Assets and attribution](public/README.md) documents the local map layers and licenses.
- [Generators](scripts/README.md) reproduce the data from public sources.
- [Tests](tests/README.md) check the geometry, data and visitor journeys.
- [Project records](.agents/README.md) track changes to the code, data and documentation.

The real municipal outline, roads, relief, imagery and building volumes come from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [IGN and OA CNIG](https://centrodedescargas.cnig.es/CentroDescargas/ortofoto-pnoa-maxima-actualidad) and [Dirección General del Catastro](https://www.catastro.hacienda.gob.es/webinspire/index.html). The sea and beaches are fictional. See the [source notes](public/README.md) for dates and licenses.
