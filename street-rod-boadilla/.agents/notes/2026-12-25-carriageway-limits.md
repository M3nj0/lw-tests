# Measure both edges of the racing line

The [limits](../../src/game/track-limits.ts) used the mapped road materials and the signed turn of the course. The player could drive around either side of the island. A 10 m setback realigned the car and preserved speed, timing and damage. The [13 focused tests](../../tests/game-track-limits.test.mjs) passed, including a narrow paving seam and release from a wall. The [competition lap](../../tests/game-ai-driver.test.mjs) reached the Palace without a recovery in the clean model.
