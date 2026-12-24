# Let engine failures react to each other

The maintainer asked to combine failures that make sense together, so that they look like many more than 16. He left the choice to us while he was away.

A combo is a set of outcomes that react to each other. [combos.ts](../../src/game/combos.ts) picks them from the outcomes and the seed of a failure. The draw of the 16 outcomes, the generator and the driving stay the same. Several combos can play at once.

The shows of the outcomes moved to [failure-shows.ts](../../src/game/failure-shows.ts) without changes, and [failure-effects.ts](../../src/game/failure-effects.ts) keeps the player. The development lab gets one button for each combo and names the ones that played.

All tests and the type check passed.
