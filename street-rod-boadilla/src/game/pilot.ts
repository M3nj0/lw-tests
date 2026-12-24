// Whether anybody drives the car, and what the driver does once he has left it. Part of the simulation: it runs on the 120 Hz tick after
// the wreck, reads no clock and no Math.random, and knows nothing about three.js. The only thing that it does to the car is that a car
// without a driver answers no pedal, no lever and no wheel.
import { toWay } from './chassis.ts'
import { kinds, type Kind } from './collision.ts'
import type { DriveInput } from './course.ts'
import { burstWindow } from './damage.ts'
import { driverBit, driverEvents, drawDriverEvent, type DriverEvent } from './driver-events.ts'
import { endingBit } from './endings.ts'
import { detail } from './random.ts'
import type { Wrecked as Manned } from './wreck.ts'

export type Pilot = {
  aboard: boolean                         // somebody is at the wheel
  event: number                           // what he does now, as its place in the catalogue, -1 for nothing
  age: number                             // seconds since it began
  lasts: number                           // seconds that it takes
  begun: number                           // bits of everything that he has done
  count: number                           // how many events have begun, so that the presentation notices each
  plan: number                            // bits to force, for the lab and the tests
  seed: number                            // the one of the crash
  side: -1 | 1                            // on which side of the car he left it, 1 the right one
  crashes: number                         // of the wreck, that were looked at so far
  tumbled: boolean                        // it has been settled whether he falls out of this roll
  falls: boolean                          // he does, as soon as a window faces the sky
}

export function createPilot(): Pilot {
  return { aboard: true, event: -1, age: 0, lasts: 0, begun: 0, count: 0, plan: 0, seed: 0, side: -1, crashes: 0, tumbled: false, falls: false }
}

// Put somebody at the wheel again. Whatever the car went through before does not count.
export function seatPilot(car: { pilot: Pilot; wreck: { crashes: number } }) {
  car.pilot = { ...createPilot(), plan: car.pilot.plan, crashes: car.wreck.crashes }
}

// What the car gets from an empty seat. The steering comes back to the middle by itself.
export const nobody: DriveInput = Object.freeze({ throttle: false, brake: false, steer: 0 })

function begin({ pilot }: Manned, { index, bit, lasts: [from, to] }: DriverEvent) {
  pilot.event = index
  pilot.age = 0
  pilot.lasts = from === to ? from : from + (to - from) * detail(pilot.seed, 110, index)
  pilot.begun |= bit
  pilot.count++
  pilot.aboard = false
}

const planned = ({ pilot }: Manned, bit: number) => (pilot.plan & bit) !== 0
const chanceOf = ({ pilot }: Manned, { index, bit, chance = 0 }: DriverEvent) => pilot.plan ? (pilot.plan & bit) !== 0 : detail(pilot.seed, 111, index) < chance

const [ahead, aside] = driverEvents

// m/s that the car may still have after the blow for him to be thrown ahead of it.
const tooFast = 8

// The blow takes him through the windscreen, if there is room behind what the car struck. In front of a house he stays in his belt.
function overTheBonnet(car: Manned) {
  const { wreck, harm, heading, obstacles } = car
  if (wreck.cause !== 'square' || wreck.wayX * Math.cos(heading) + wreck.wayZ * Math.sin(heading) < .7) return false
  // What gives way takes too little speed from the car. It would run him over.
  if (car.speed > tooFast) return false
  // A tree that comes down across the car would fall on him.
  if ((wreck.endings | wreck.coming) & endingBit.wrapAround) return false
  const struck = obstacles.get(wreck.obstacle)
  if (!struck || !(kinds[struck.kind] as Kind).post && struck.top > 1.6) return false
  return (harm.panes[0].burst || harm.panes[0].fuse > 0 || planned(car, driverBit.throwAhead)) && chanceOf(car, ahead)
}

const out = { x: 0, y: 0, z: 0 }

// A window that has burst and looks up and out, on the side where he can leave a rolling car.
function wayOut(car: Manned) {
  const { panes } = car.harm
  for (const side of [-1, 1] as const) {
    if (!panes[side < 0 ? 2 : 4].burst && !panes[side < 0 ? 3 : 5].burst) continue
    const { y } = toWay(car, side, 0, 0, out)
    if (y > .1 && y < .9) return side
  }
}

export function stepPilot(car: Manned, dt: number) {
  const { pilot, wreck, flight, harm } = car
  if (pilot.event >= 0) {
    pilot.age += dt
    if (pilot.age < pilot.lasts) return
    const next = drawDriverEvent(driverEvents[pilot.event], wreck.rest, pilot.seed, 1 + pilot.event, pilot.begun, pilot.plan)
    if (next) begin(car, next)
    else pilot.lasts = Infinity
    return
  }
  if (wreck.crashes !== pilot.crashes) {
    pilot.crashes = wreck.crashes
    pilot.seed = wreck.seed
    pilot.tumbled = pilot.falls = false
    if (overTheBonnet(car)) {
      burstWindow(harm, 0)
      return begin(car, ahead)
    }
  }
  if (!wreck.live || !flight.flying || flight.stunt === 'hero' || car.speed < 4) return
  if (!pilot.tumbled) {
    // Only a roll counts, and only once a window has gone.
    if (planned(car, driverBit.throwSide) && Math.abs(car.roll) > .5) for (const pane of [2, 4]) burstWindow(harm, pane)
    if (!harm.panes[2].burst && !harm.panes[3].burst && !harm.panes[4].burst && !harm.panes[5].burst) return
    pilot.tumbled = true
    pilot.falls = chanceOf(car, aside)
  }
  if (!pilot.falls) return
  const side = wayOut(car)
  if (side === undefined) return
  pilot.side = side
  pilot.falls = false
  begin(car, aside)
}
