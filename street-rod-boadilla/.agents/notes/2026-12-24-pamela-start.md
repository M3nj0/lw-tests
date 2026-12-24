# Pamela gives the start

Pamela stands on the left end of the start crossing. She appears once the player has chosen a track, waves the car in, raises and waves her jacket, and brings it down three seconds after the car stops. She adds nothing to the HUD.

She walks in from the pavement while the car pulls out and fades in over her first steps. Her walk is a function of the part of the pull-out that has passed, so a pause, a slow frame or a new choice of track cannot leave her out of place. She turns after the car with small steps. Her feet have a place in the world and the legs follow it, so a foot that stands never slides. The first fade compiles one more shader variant, which may cost a frame the first time a track is chosen.

The development server photographs any pose or second of the start with `?photo=`. `tests/game-starter.test.mjs` checks where she stands, the timing of the jacket, the walk in and that standing feet stay put while she walks and turns.
