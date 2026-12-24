# Let a forced over-rev blow a dying engine

The design review found that an engine already dying from a head gasket or a burst radiator ignored any new abuse. A shift from fifth into first at 200 km/h did nothing. That broke the maintainer's rule that any gear forced past twice the maximum revs brings an extreme failure.

The [driving model](../../src/game/dynamics.ts) now lets such a shift blow a dying engine once more. The rev limiter still cannot. Tests covered 200 dying engines. All tests and the type check passed.
