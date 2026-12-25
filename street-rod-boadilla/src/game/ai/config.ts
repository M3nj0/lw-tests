// How the network asks for a gear: it names the one it wants, or it votes for single shifts.
export type PolicyName = 'gear-target' | 'shift-events'
// How far off the centreline a metre goes on getting dearer: up to the edge of the road, or up to three half widths.
export type ScoreVersion = 'score-v1' | 'score-v2'

// Every number that shapes a trained driver apart from its weights. A model file carries a copy, so that it drives the same way later.
export const driverConfig = {
  policy: 'gear-target' as PolicyName,
  decisionTicks: 4,                       // ticks for which a decision holds, 30 decisions a second
  hidden: [16, 12],
  steer: .33, throttle: 0, brake: 0, handbrake: .5, // outputs beyond which the control is pressed
  shiftCooldown: .35,                     // seconds
  gears: { lowest: 1, highest: 5 },       // it never selects reverse
  gearMargin: .1,                         // how far beyond the boundary of two gears the output of gear-target must go
  score: {
    version: 'score-v2' as ScoreVersion,
    centre: .35,                          // share of the progress that is lost at the edge of the road
    finish: 1000, second: 40, par: 150,   // points for the finish, and for each second below the par time
    arrival: 10,                          // metres before the end of the route from which the finish line counts
  },
  out: {
    stall: { metres: 3, seconds: 4, grace: 5 },
    lost: 15,                             // metres back from the furthest point
    offRoad: { metres: 8, seconds: 2 },   // beyond the edge
    seconds: 180,
  },
}

// The optional rule that puts a car out for leaving the road. A run that uses it carries it as `out.stayOnRoad`.
export const stayOnRoad = {
  metres: .6, seconds: .3,                // its centre is further beyond the edge than this, for longer than this
  strictMetres: 80,                       // before the end of the route, where it is out at once
  afterStart: 1, afterScare: 2.5,         // seconds without the rule after a start on the way, and after a scare
}
// Runs and models from before the end of the route was strict name no `strictMetres`.
type RoadRule = Omit<typeof stayOnRoad, 'strictMetres'> & Partial<Pick<typeof stayOnRoad, 'strictMetres'>>
type Out = typeof driverConfig.out & { stayOnRoad?: RoadRule }
export type DriverConfig = Omit<typeof driverConfig, 'out'> & { out: Out }
