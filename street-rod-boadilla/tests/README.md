# Tests

Run all tests with `npm test`. The [documentation suite](docs.test.mjs) checks relative file links and the README tree. The [editor navigation suite](editor-navigation.test.mjs) checks flight, acceleration, jumping, diagonal movement and input reset.

Run the navigation suite in isolation with `node --test tests/editor-navigation.test.mjs`.

The [map asset suite](editor-map-assets.test.mjs) checks export coverage and landmark geometry.

The [editor location suite](editor-location.test.mjs) checks chunk coordinates, compass headings, street lookup across tile edges and water locations.

The [minimap suite](editor-minimap.test.mjs) checks the fixed zoom, centering and marker rotation.

The [street selection suite](editor-streets.test.mjs) checks picking and extending selections across tiles, shared junctions and street name changes. It also checks that the shortest connection uses road length and that an unconnected crossing stays separate. The [save suite](editor-selection-store.test.mjs) checks named records and concurrent saves. The [address search suite](editor-address-search.test.mjs) checks street names, abbreviations and typed addresses.

The [Lab driver](game-ai-driver.test.mjs) runs each Track 2 car from the jacket signal with the sampled bridge surface. The [ghost suite](game-ghost.test.mjs) changes cars on Track 2 and checks the four splits, finish time, collisions and disposal of the previous model.

The [score show](game-score-show.test.mjs) checks the first Track 2 finish and the daily tables after an unranked run.

The [catalogue](game-catalogue.test.mjs) checks the two clocks, spare seconds and road coverage. The [Track 2 suite](game-track-2.test.mjs) checks all 112 selected streets, the four checkpoints and the return to each parking bay.

The [track suite](track.test.mjs) checks direction recovery from street picks, start and finish, checkpoints, arrow height on sloping roads and editor cleanup. It also checks directed branches and checks the street sections of the first track against the saved selection and its finish against the Palace crossing paint.

The [corridor suite](editor-corridor.test.mjs) checks the Nacedero bridge elevation, road and lane continuity, paint containment and terrain conformity, island lamp positions, flag motion, kerb openings, targeted paint removal, block and green paving, blue parking markings, custom roof finishes, tile atlas selection, removal of conflicting furniture and the replacement batches against the bundled building meshes.

The [garage tests](game-garage.test.mjs) check pointer targets at four aspect ratios and clearance on the way out and back. The [Torino tests](torino.test.mjs) check the silhouette, lamps, plain boot, plate, bonnet, steering, scaled wheel contact, single exhaust and damage. The [Mini tests](mini.test.mjs) cover the shorter shell, roof, steering, registration, lights and damage. The [vehicle comparisons](game-car-physics.test.mjs) check the original hatch against numerical reference samples and compare acceleration, speed, braking, rebound, rejoining and shift windows.

The [rally car suite](rally-car.test.mjs) checks signed travel, front steering, the twin tailpipes, the opening bonnet, parking orientation and tyre contact on the map.

The [race HUD suite](game-race-hud.test.mjs) checks the single distance on each card, preview, rotating map, animated notices, shared space for checkpoints and turns, the static piston at the gear lever and result data. The [race control suite](game-race-control.test.mjs) covers early starts, sector deadlines, interpolated splits, driving after a rollover and crashes that leave the car on its roof or side.

The [shift grade suite](game-shift-grade.test.mjs) checks clutch sampling, accepted shifts, all seven ratings and the fastest shift points in a full-throttle sweep of each gear. The [dynamics suite](game-dynamics.test.mjs) distinguishes a forced over-rev from sustained limiter damage. Race control checks that the piston follows the actual failure even after a false alarm.

The [registration suite](game-car-registration.test.mjs) checks text, texture reuse, body and loose plate shaders, detachment and disposal.

The [license](game-driver-license.test.mjs) and [player](game-player.test.mjs) suites check form controls, Unicode, storage failures, personal records and confirmed deletion limited to the active driver. The [points](game-score.test.mjs) and [score presentation](game-score-show.test.mjs) suites check the driving awards, spare seconds from the current Track 1 credits, short legal departures, bounded deductions, the intact engine award, progressive bodywork damage, first marks, recorded zeroes, retained award lines, transitions between changed boards, daily standings after an unchanged finish, timing of each addition and independent movement in both standings and the saved menu rankings for each track. The [track record tests](game-track-records.test.mjs) cover local days, skill and sector marks, and the spread of synthetic marks behind existing records. The [menu tests](game-score-menu.test.mjs) cover dot navigation, ten-second rotation, wraparound and rank animation. The [lap capture](game-lap-capture.test.mjs) and [calibration](game-calibration.test.mjs) tests cover eligibility, precise timings, an explicitly unlimited manual run, single-use capture and access from the local machine. The [checkpoint light tests](game-checkpoint-light.test.mjs) check the 40 cm stripe width, road edges, crossing alignment, active gate selection and reduced motion. The [race control tests](game-race-control.test.mjs) cover banked time, expiry at each cumulative deadline, a handbrake slide after the line and check that each sector of the calibration lap rounds up separately. Each resulting deadline accepts a crossing on time and rejects one a millisecond late.

The [pedal hints suite](game-pedal-hints.test.mjs) checks the first key and the end of pullout in both orders. The [return drive suite](game-home-drive.test.mjs) checks the route, tyres, clearances, gear changes and final pose.

The [track limits suite](game-track-limits.test.mjs) checks the two sides of a bend, the two-second warning delay, two continuous seconds beyond the distance limit, separate resets for each timer, recovery state, deferral during a roll, turn warnings and free passage around the roundabout.

The [game course suite](game-course.test.mjs) checks timing at the crossings, engine response, input cancellation and wheel contact. The [driving suite](game-driving.test.mjs) checks free steering, instrument angles, immediate lever pickup, short diagonal and curved shifts, magnetic centre capture, neutral jitter and every gear transition. The [dynamics suite](game-dynamics.test.mjs) checks reverse, the direction lock, neutral, rolling to a stop, clutch engagement, low-RPM engine load, acceleration, the fifth-gear limit, engine damage, a seized, a dying and an oiled car, braking, handbrake slides and suspension. The [runtime suite](game-runtime.test.mjs) checks driving time, steering and braking during the blown-engine report, the chase camera and its directed moves, interpolated vehicle poses and audio response. The [race music suite](game-race-music.test.mjs) checks preparation, playback on track selection, pause and reset.

The [tyre suite](game-tyres.test.mjs) checks the skid audio response, contact and slip, surface-conforming tyre marks, fade, reset and reuse of the bounded geometry.

The [effects suite](game-effects.test.mjs) checks the particle pool, exhaust smoke, every backfire trigger, the flash limit and the particle budget of one frame.

The [failure suite](game-failure.test.mjs) checks the severity of each cause, the pinned generator, the draw rules over thousands of seeds, repeatable failures, driving on lost cylinders, how often each outcome is drawn, how the number of rare ones grows with speed, the order of any four or more of them, the show, explosion, camera move and parts of each one, and all six rare ones at once.

The [collision suite](game-collision.test.mjs) checks that no speed lets the car skip an obstacle, the zone, height and tier of a contact, what a contact does to the car, a car at rest against a bollard, repeatable crashes, every outcome of a bollard, where it lands, what it costs, what stops it and the shadow under it, the scratches on the car, how its body rocks, a tap that marks nothing, the sound, camera and dust of each tier, and the obstacle grid.

The [finales suite](game-finales.test.mjs) checks which crashes end the race of the car and which leave the director alone, that a crash takes the same ticks with the director and without it, the slow motion, that every angle sees the car near walls and trees, that the camera returns to the chase, and that each wreck draws endings that suit it, the same ones for the same seed. It also checks that a burnt or exploded car cannot drive, that an explosion comes after its fuse, is loud, shakes the picture and leaves the car lying, how rare the immediate one is, that a fire ends in a burnt-out shell, which obstacles take the soot, and that each set piece leaves the car as it should, is rare and gives it no energy, and that a falling tree does not cover the camera.

The [damage suite](game-damage.test.mjs) checks what each blow does to the car, that the panels follow it without turning inside out, when lamps and windows crack and burst, how parts come loose and fall off, how a hurt wheel drives and that a whole car drives as before, that a burst radiator stops the engine without a failure, and that a repair brings everything back.

The [post suite](game-posts.test.mjs) reads the exported tiles and checks that every sign, lamp and tree near the track has its obstacle, and what the car does against each of them. It breaks each kind in every way, follows the pieces to the ground, and checks that the presentation follows the drive without changing it.

The [wall suite](game-walls.test.mjs) checks the scrape, the bounce and the stop by angle and speed, that fifty metres along a wall are one contact, that no speed or angle brings the car into a house, corners and flights, that every building within 60 m of the track is solid and none stands on the road, the walls that the lab goes to and the camera in front of a wall. It also checks hedges, the vault over a parapet, that broken pieces of the map come back, and that a car on its nose at a kerb falls over and never rests on an edge.

The [wall crash suite](game-wall-crash.test.mjs) drives square into a wall: how high the tail goes by speed, that crashes end on the wheels near the wall and can drive on, how wrecks end and how often, reversing into a wall, and a car that is stuck.

The [wall effects suite](game-wall-effects.test.mjs) checks that a rub draws one line without gaps, that it lies on the drawn face and faces the street, the scratch along the flank, that sparks and grinding follow the speed, that a tap leaves nothing and that the effects never change the drive. It also checks how much of the wall each speed breaks, and that a cornice falls on the car or beside it.

The [chassis suite](game-chassis.test.mjs) checks the car off its wheels: that no flight gains energy, the arc, the drop, the hand-over to the box and back, the vault over one bollard and over a row, the same flight for the same seed, a minute of tumbling and a finish crossed in the air. It also trips the car on kerbs, on grass and with blows on a flank, and checks that each stunt ends as its name says and that a car on its roof cannot drive. It checks what the car clears or strikes from the air at any attitude, and that a slide scratches the roof or the side that lies on the road. For the presentation it checks the thump, the sparks and the screech, and that the camera keeps a flying car in the picture with a level horizon.

The [surface suite](game-surfaces.test.mjs) checks that asphalt and ground without data drive exactly like no surface at all, the raster against the polygons of the corridors, the grip and drag of each surface, the pull of two wheels on soft ground, kerbs at every speed and angle, what each surface throws, keeps and sounds like, and the places that the lab goes to. It checks the full approach to Paseo de Madrid, the open left turn and the closed kerb around the grass island.

The [combo suite](game-combos.test.mjs) checks which outcomes set off each combo and how often, that combos never change the draw or the drive, and what each one shows and when. It also checks the small touches that vary every failure.

The [character suite](characters.test.mjs) checks the skinned mesh, its poses on the ground, one-line changes of a character and the hanging jacket. The [starter suite](game-starter.test.mjs) checks where Pamela stands and that the jacket comes down as the clock starts.

The [crash combos suite](game-crash-combos.test.mjs) checks what each combo of the crashes needs and does, that its chance follows the seed and takes no number from the obstacles, and that its show leaves the drive alone. The [crash touches suite](game-crash-touches.test.mjs) checks how often the small extras come, what each one needs, and the same rules. The [crash count](game-crash-count.test.mjs) checks the script that [counts the different crashes](crash-count.mjs) against real draws and real drives, and the page that quotes it.

The [driver suite](game-driver.test.mjs) checks that the driver is one mesh, that his hands stay on the wheel, that he leans the right way against corners and blows, and that he never changes the drive. Outside the car it checks when he is thrown out, that a car without him answers nothing, that he never sinks into the ground, that the camera keeps him in the picture, how he gets out of a wreck as it lies, what he does after that, and that he is out of a burning car before it explodes.

The [HUD suite](game-hud.test.mjs) pins the markup, instruments and style of the HUD, because only the maintainer changes it. Update a hash only for a change he asked for. The [frame rate suite](game-frame-rate.test.mjs) checks the number in the top right corner.

The [AI world suite](ai-world.test.mjs) builds the game world from disk and checks its obstacles. The [Lab adapter suite](game-ai-driver.test.mjs) drives Sector best from the jacket signal, checks the four splits and finish against the model under race limits, and tests control handover, restarts and Lab moves. The [ghost suite](game-ghost.test.mjs) checks the same crossings from its own clock at zero, timeout, fresh starts, visibility and independence from the player's drive.

The [network driver suite](ai-driver.test.mjs) covers both route branches, observations, shifts, the model format and repeatability. The [score suite](ai-score.test.mjs) checks both score versions and episode endings. The [trainer suite](ai-trainer.test.mjs) uses a network built from zero for evolution, resuming, earlier formats, weighted scores and independent validation on 96 trials. It also replays a full reference lap. The [robustness suite](ai-robust.test.mjs) uses a hand-built controller to test standing and rolling starts, interrupted controls, road rules and repeatability across worker counts. It checks that the command requests an explicit network file.
