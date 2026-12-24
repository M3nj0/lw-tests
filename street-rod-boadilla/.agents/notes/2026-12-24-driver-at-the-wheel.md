# Put a driver at the wheel

Fable designed the driver and Opus implemented him. The driven car was empty behind painted windows. Now an adult in a helmet and overalls holds the wheel, leans against the corners and is thrown about by a blow. The [characters guide](../../docs/architecture/characters.md#a-character-with-a-rig) describes him and the rig that moves him.

The windows were opaque panels in front of a dark one. The driven car now has a real cabin with frames, seats and a dashboard, and its glass is a tint that needs no pass of its own. The window over a door swings and leaves with the door. The shell went from about 59,500 to 59,742 triangles, under its limit of 60,000, and the driver adds 6,554 in one draw call.

A driver at the usual place could not be seen from the chase camera, because the roof hides everything above the line through the top of the rear window. He sits further back and lower for that reason.

The [driver suite](../../tests/game-driver.test.mjs) covers him. He was photographed in the game from the chase camera, through each window and during crashes, in a headless browser. The maintainer's review remained pending.
