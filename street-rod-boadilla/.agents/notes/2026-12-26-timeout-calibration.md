# Enforce the clock during lap capture

Removed the overtime exception. Calibration now only observes a manual finish and never changes the race timer, outcome or record eligibility. Reproduced the timeout failure and verified expiry at the first control, a later control and the finish. Confirmed the running game serves the same clock with capture armed.
