# Clarify the map credit on the game screen

The maintainer reported that the game appeared to be copyrighted by OpenStreetMap. The permanent corner label read "© OpenStreetMap", the only copyright notice on the game screen, without saying that it covered the map data.

The [game client](../../src/game/client.ts) label changed to "Map data © OpenStreetMap". It kept its link to the [map attribution](../../game/map-attribution.md), which was already limited to the map sources. A search of the agent guides, configuration and history found no instruction claiming that OpenStreetMap owned the game.

All 128 tests and both production builds passed. A mock page using the game styles showed no overlap between the label and the gauge from 390 to 1920 pixels wide. The running game still needed a visual check.
