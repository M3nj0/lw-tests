// What can make a drive different from the plain lap: another place and pace to start from, and moments in which someone else has the controls.
import { createFlight } from '../chassis.ts'
import { lockedRpm, type Drive, type Gear } from '../course.ts'
import { createSuspension } from '../suspension.ts'
import type { Route } from './route.ts'
import type { Frame, SessionWorld } from './session.ts'

export type Start = {
  branch: number
  distance: number                        // metres along the branch
  aside: number                           // share of the half width off the centreline, positive on the right
  turned: number                          // radians off the direction of the road
  speed: number                           // m/s
}
// The controls are held like this for a while, from the first decision past a metre of the route.
export type Scare = { metre: number; seconds: number; held: Omit<Frame, 'shift'> }
export type Trial = { start?: Start; scares?: readonly Scare[] }

const topRevs = 6500                      // the gear of a moving car is the lowest one below this

export function gearAt(speed: number): Gear {
  if (!speed) return 0
  return ([1, 2, 3, 4] as const).find(gear => lockedRpm(speed, gear) <= topRevs) ?? 5
}

// Puts a fresh car somewhere on the route, with the constructors that the lab of the client uses to set a car down.
export function placeCar(drive: Drive, route: Route, { course, ground, terrain }: SessionWorld, { branch, distance, aside, turned, speed }: Start) {
  const [x, z] = route.pointAt(branch, distance), along = route.headingAt(branch, distance), heading = along + turned
  const offset = aside * (route.leftAt(branch, distance) + route.rightAt(branch, distance)) / 2
  const point: Drive['point'] = [x - offset * Math.sin(along), z + offset * Math.cos(along)], gear = gearAt(speed)
  Object.assign(drive, createSuspension(point, heading, ground, terrain), {
    flight: createFlight(), point, heading, speed, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading),
    gear, rpm: Math.max(900, lockedRpm(speed, gear)), checkpoint: course.checkpoints.length,
    // It never crosses the start, so its clock starts like the one of a start signal.
    signalAt: 0,
  })
}
