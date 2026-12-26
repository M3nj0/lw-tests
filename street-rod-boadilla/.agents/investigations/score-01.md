# SCORE-01. Time and skill in a local competition

Confirmed. Calibration. Local finishes. Opened 2026-12-26.

## Reason

The maintainer wanted driving quality to determine the points table and lap time to determine the other table.

## Explanation

Keep the fastest time independent. Compare runs using the existing shift ratings, off-track state, checkpoint sectors, obstacle contacts and handbrake slide. A slower skilled run should be able to beat a faster careless run on points.

## Evidence

- [Forza Motorsport Update 13](https://forza.net/news/forza-motorsport-update-13-release-notes) describes speed, angle, duration and banking a drift.
- [Forza Motorsport Quick Start Guide](https://support.forza.net/hc/en-us/articles/21424324412051-Forza-Motorsport-Quick-Start-Guide) describes sector scoring.
- [Gran Turismo 7 rewards](https://www.gran-turismo.com/hk/gt7/manual/tips/03) describes a clean driving bonus and [drift trials](https://www.gran-turismo.com/us/gt7/manual/worldcircuit/06) distinguish a spin from a controlled slide.
- On Windows with Node 26.7.0, `node --test tests/game-score.test.mjs tests/game-player.test.mjs tests/game-race-control.test.mjs` compared independent records, including a slower run earning more points, and tested both slide directions. A staged finish in Chrome 159 reached the automatic return at 1:13.003 with one perfect shift, five clean sectors, 43 whole seconds left and a handbrake finish. The 2,186 points ranked fourth while the time ranked sixth.

## History

- 2026-12-26. Reviewed published rules. The maintainer chose simple point awards from existing driving events. The weights are local tuning choices.

- 2026-12-26. Three brief departures could wipe out a perfect change, four clean sectors and 40 seconds saved. Scoring now observes the same warning as the driver and settles deductions before spare time and a drift finish. The regression earns 1,480 points with three 239-tick departures and 390 after one sustained departure with recovery.

- 2026-12-26. Replayed a manual Track 2 finish at 65.620 s in an isolated browser. The saved marks appeared. The eligibility check also skipped the entire score sequence during assisted driving and untimed calibration. Those laps now end with the actual daily standings and leave personal records unchanged.

## Next step

Repeat the comparison if the checkpoint budgets or driving awards change.
