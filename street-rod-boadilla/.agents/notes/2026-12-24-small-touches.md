# Vary every failure with small touches

The maintainer wanted players to say "did you see what happened this time?", with smoke from the exhaust and from above as his example. Every failure now gets up to two small touches: smoke from the bonnet, smoke of another colour, late flames, a line of oil, lost parts or loose sparks.

[extras.ts](../../src/game/extras.ts) picks them from the seed of the failure and leaves out those that an outcome already shows. They change neither the outcomes nor the drive. The lab gets a button for each.

Stills showed all six. The smoke and the lost parts were hard to see at first and became stronger. All tests and the type check passed.
