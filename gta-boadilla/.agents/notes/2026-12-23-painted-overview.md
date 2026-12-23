# Render the island with the same ground colours

The [offline painter](../../scripts/terrain/paint.mjs) used the viewer's canvas layers and building footprints to generate a [north-up overview](../../public/terrain/painted.webp). The [viewer](../../src/main.ts) loaded it before local detail arrived. A [terrain check](../../scripts/terrain/test_generate.py) verified the woodland and carriageway colours on Carretera de Pozuelo a Boadilla. The aerial tiles stayed available for offline canopy checks.
