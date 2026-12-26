# Capture one manual finish for calibration

Added an opt-in game development endpoint and client check for the first eligible lap while armed. Captured only the track ID and raw crossing times. Tested simultaneous submissions, missing or malformed marks, cross-origin rejection, client eligibility and denial of static file requests. Verified the status change from 204 to 200 on the existing local server.
