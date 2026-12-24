# Keep the rare failures for extreme over-revs

The maintainer's rule gives the six rare outcomes to extreme failures, when any gear is forced past twice its maximum revs. The first design also gave a serious failure a small chance to draw one, which contradicted the rule.

The [failure model](../../src/game/failure.ts) lost that chance, and the rare outcome that already existed lost its weight for serious failures. A test drew 4,000 failures at each of five severities below the line and found none. No pinned value of an existing test moved. All tests, the type check and the game production build passed.
