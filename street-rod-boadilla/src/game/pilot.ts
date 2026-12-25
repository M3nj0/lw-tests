// Whether anybody drives the car, and what the driver does once he has left it. Part of the simulation: it runs on the 120 Hz tick after
// the wreck, reads no clock and no Math.random, and knows nothing about three.js. The only thing that it does to the car is that a car
// without a driver answers no pedal, no lever and no wheel.
import { toWay } from './chassis.ts'
import { kinds, type Kind, type Obstacle } from './collision.ts'
import type { DriveInput } from './course.ts'
import { burstWindow, drop, loosenOne, type PartId } from './damage.ts'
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
  door?: PartId                           // what he has opened
  hurry: boolean                          // the car burns, and he gets out as fast as he can
  late: boolean                           // he looks at the fire until it is almost too late
  blasts: number                          // explosions that he knows of
  tried: number                           // seconds that the wreck had lain there when somebody last pressed the throttle
  tumbled: boolean                        // it has been settled whether he falls out of this roll
  falls: boolean                          // he does, as soon as a window faces the sky
}

export function createPilot(): Pilot {
  return { aboard: true, event: -1, age: 0, lasts: 0, begun: 0, count: 0, plan: 0, seed: 0, side: -1, crashes: 0, hurry: false, late: false, blasts: 0, tried: 0, tumbled: false, falls: false }
}

// Put somebody at the wheel again. Whatever the car went through before does not count.
export function seatPilot(car: { pilot: Pilot; wreck: { crashes: number; rested: number; blasts: number } }) {
  car.pilot = { ...createPilot(), plan: car.pilot.plan, crashes: car.wreck.crashes, tried: car.wreck.rested, blasts: car.wreck.blasts }
}

// What the car gets from an empty seat. The steering comes back to the middle by itself.
export const nobody: DriveInput = Object.freeze({ throttle: false, brake: false, steer: 0 })

function begin({ pilot }: Manned, { index, bit, lasts: [from, to], out: leaves }: DriverEvent) {
  pilot.event = index
  pilot.age = 0
  pilot.lasts = from === to ? from : from + (to - from) * detail(pilot.seed, 110, index)
  if (pilot.hurry && leaves) pilot.lasts = leaves / rush
  pilot.begun |= bit
  pilot.count++
  pilot.aboard = false
}

// How much faster everything goes when it burns.
export const rush = 1.9

const planned = ({ pilot }: Manned, bit: number) => (pilot.plan & bit) !== 0
const chanceOf = ({ pilot }: Manned, { index, bit, chance = 0 }: DriverEvent) => pilot.plan ? (pilot.plan & bit) !== 0 : detail(pilot.seed, 111, index) < chance

const [ahead, aside] = driverEvents, thrown = ahead.bit | aside.bit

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

// Seconds that he sits in the wreck before he moves, and the ones after which his foot meets the car.
const gathers = [1.8, 3.2] as const, hoping = [6.5, 8] as const
export const kickAt = 2.9

const found: Obstacle[] = []

// Metres from a place to the nearest thing that stands around it at that height, below 0 inside of it.
export function roomAt({ obstacles, gone }: Pick<Manned, 'obstacles' | 'gone'>, x: number, z: number, y: number) {
  let least = 3
  found.length = 0
  obstacles.near(x, z, 3, found)
  for (const { id, ax, az, bx, bz, radius, base, top } of found) {
    if (top < .3 || base + top < y - .7 || gone.length && gone.includes(id)) continue
    const ex = bx - ax, ez = bz - az, long = ex * ex + ez * ez, t = long ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / long)) : 0
    least = Math.min(least, Math.hypot(x - ax - t * ex, z - az - t * ez) - radius)
  }
  return least
}

// Whether he can leave on a side of the car, 1.8 m from its middle.
function isFree(car: Manned, side: number) {
  const x = toWay(car, side, 0, 0, out).x, z = out.z, long = Math.hypot(x, z) || 1
  return roomAt(car, car.point[0] + 1.8 * x / long, car.point[1] + 1.8 * z / long, car.bodyY + 1) > .4
}

// He lets himself out, and opens what is in his way.
function getOut(car: Manned) {
  const { pilot, wreck, harm } = car
  pilot.seed ||= wreck.seed
  let way = driverEvents.find(({ group, rests }) => group === 'exit' && rests!.includes(wreck.rest!))!
  // The driver sits on the left.
  pilot.side = wreck.rest === 'side' ? toWay(car, 1, 0, 0, out).y > 0 ? 1 : -1 : isFree(car, -1) || !isFree(car, 1) ? -1 : 1
  if (way.id === 'stepOut' && !isFree(car, pilot.side)) way = driverEvents.find(({ id }) => id === 'tailgateOut')!
  if (way.id === 'stepOut') pilot.door = pilot.side < 0 ? 'doorLeft' : 'doorRight'
  else if (way.id === 'tailgateOut') pilot.door = 'tailgate'
  else burstWindow(harm, pilot.side < 0 ? 2 : 4)
  if (pilot.door) loosenOne(harm, pilot.door, pilot.side)
  begin(car, way)
}

const row = (id: DriverEvent['id']) => driverEvents.find(one => one.id === id)!
const runClear = row('runClear'), walkAway = row('walkAway'), backForHelmet = row('backForHelmet'), caughtByBlast = row('caughtByBlast'), kick = row('kick')
const away = runClear.bit | walkAway.bit | backForHelmet.bit | caughtByBlast.bit
const fires = endingBit.bonnetFire | endingBit.fuelFire | endingBit.rollingFire | endingBit.lateBlast | endingBit.burntShell
const burns = ({ wreck }: Manned) => (wreck.endings & fires) !== 0 || wreck.fuse > 0

// Away from the fire, one way or another. The rare ones need the right time until it explodes, and none comes together with another.
function flee(car: Manned) {
  const { pilot, wreck: { fuse } } = car, draw = detail(pilot.seed, 114, 0) * 8, soon = fuse > 1.3 && fuse < 6
  const wants = ({ bit }: DriverEvent, slot: number) => pilot.plan ? (pilot.plan & bit) !== 0 : draw >= slot && draw < slot + 1
  const near = driverEvents[pilot.event].group === 'exit'
  if (near && soon && wants(walkAway, 0)) return begin(car, walkAway)
  if (near && (!fuse || fuse > 1.8) && wants(backForHelmet, 1)) return begin(car, backForHelmet)
  pilot.late = near && soon && wants(caughtByBlast, 2)
  begin(car, runClear)
}

// Whether an explosion finds him next to the car. Nobody is ever left inside of it.
function isCaught({ pilot }: Manned) {
  if (pilot.aboard) return true
  const { id, group } = driverEvents[pilot.event]
  if (pilot.begun & thrown || id === 'walkAway') return false
  return group === 'escape' ? pilot.late || pilot.age < 1 : group === 'exit' || !(pilot.begun & away)
}

// What falls off when he kicks the car, the first that is still there.
const kicked: readonly PartId[] = ['rearBumper', 'exhaust', 'spoiler', 'plate', 'tailgate', 'frontBumper', 'mirrorLeft', 'mirrorRight', 'grille']
const partLeft = ({ harm }: Manned) => kicked.some(id => harm.parts[id].state !== 'gone')

function giveUp({ harm, wreck, pilot }: Manned) {
  const list = kicked.filter(id => harm.parts[id].state !== 'gone')
  if (!list.length) return
  wreck.fling = .3
  drop(harm, list[Math.floor(detail(pilot.seed, 112, 0) * Math.min(3, list.length))])
}

export function stepPilot(car: Manned, dt: number) {
  const { pilot, wreck, flight, harm } = car
  if (wreck.blasts !== pilot.blasts) {
    pilot.blasts = wreck.blasts
    pilot.seed ||= wreck.seed
    if (isCaught(car)) return begin(car, caughtByBlast)
  }
  if (pilot.event >= 0) {
    pilot.age += dt
    if (pilot.event === kick.index && pilot.age >= kickAt && pilot.age - dt < kickAt) giveUp(car)
    // Whatever he does next to a car that begins to burn, he drops it.
    const { group } = driverEvents[pilot.event]
    if ((group === 'reaction' || group === 'exit' && pilot.age >= pilot.lasts) && burns(car) && !(pilot.begun & (away | thrown))) return flee(car)
    if (pilot.age < pilot.lasts) return
    const next = drawDriverEvent(driverEvents[pilot.event], wreck.rest, pilot.seed, 1 + pilot.event, pilot.begun, pilot.plan, !(pilot.begun & (thrown | away)) && partLeft(car))
    if (next) begin(car, next)
    else pilot.lasts = Infinity
    return
  }
  if (wreck.crashes !== pilot.crashes) {
    pilot.crashes = wreck.crashes
    pilot.seed = wreck.seed
    pilot.tumbled = pilot.falls = false
    pilot.tried = 0
    if (overTheBonnet(car)) {
      burstWindow(harm, 0)
      return begin(car, ahead)
    }
  }
  if (wreck.rest && car.speed < .2) {
    // A car that has struck nothing and whose engine still runs may still go. He waits as long as somebody tries.
    if (burns(car) && wreck.rested > .4) {
      pilot.hurry = true
      return getOut(car)
    }
    const hopes = !pilot.plan && !car.contactCount && !harm.dead, [from, to] = hopes ? hoping : gathers
    if (hopes && car.throttle > .1) pilot.tried = wreck.rested
    if (wreck.rested - pilot.tried > from + (to - from) * detail(pilot.seed, 113, 0)) return getOut(car)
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
