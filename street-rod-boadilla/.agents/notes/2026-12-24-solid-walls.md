# Make the walls solid

The maintainer asked for walls that work with the forces: one that lies nearly along the way scrapes the car and redirects it, and a harder or steeper blow stops it or bounces it off. Fable designed it and Opus implemented it.

The outlines came from data that already existed. The corridors hand over what they draw, and the exported buildings stand exactly on the cadastral outlines: of about 42,000 m² of exported walls within 70 m of the track, less than 60 m² lie more than 35 cm away from one. The game therefore loads seven of those tiles, 240 kB, and no new data was written. [walls.ts](../../src/game/walls.ts) turns them into obstacles, and the [collisions page](../../docs/architecture/collisions.md#walls) explains the forces.

The ticket asked for a restitution between 0.3 and 0.1. With only that, a car at 30° ran along the wall instead of bouncing off, because the turn of the car took up the blow. A deflection of up to 0.25 at flat angles was added, and corners turn the car with half their lever.

To see it, press F2, open **Crashes** and use the table under **Go to a wall**. The maintainer's review remained pending.
