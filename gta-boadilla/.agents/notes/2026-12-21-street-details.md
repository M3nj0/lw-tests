# Place street and garden details on the ground

The [building export](../../scripts/buildings/generate.py) matched residential plots to eligible homes. [Local details](../../src/details.ts) followed those outlines for fences and estimated entrances. They also added the palace gardens, kerbs, lamps, rail lines and beach furniture. The [road markings](../../src/markings.ts) split lines and painted crossings along every terrain triangle to keep them sharp on slopes. [Geometry tests](../../tests/details.test.mjs) checked placement and the gaps at crossings.
