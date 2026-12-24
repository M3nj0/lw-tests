// Which crashes end the race of this car, and where the wreck comes to rest. Part of the simulation: it runs on the 120 Hz tick
// after the damage, reads no clock and no Math.random, and knows nothing about three.js. The presentation reads it and never writes it.
import { kinds, outcomeOf, type Contact, type Kind } from './collision.ts'
import type { Damaged } from './damage.ts'
import { scramble } from './random.ts'

// square: head-on or tail-on into something that holds, at the speed of a wreck. embed: stuck in a wall.
// stunt: thrown into a roll that does not end on its wheels. rolled: it came down on its roof or its side in any other way.
// lostWheel: at speed. radiator: burst by the blow of a wreck.
export type Cause = 'square' | 'embed' | 'stunt' | 'rolled' | 'lostWheel' | 'radiator'
export type Rest = 'roof' | 'side' | 'wheels' | 'embedded'

export type Wreck = {
  crashes: number                         // how many crashes were judged destructive so far
  cause?: Cause                           // of the last one
  live: boolean                           // it still goes on: the car neither rests nor drives again
  age: number                             // seconds since then
  force: number                           // m/s of the blow, or the speed of a car that is thrown
  seed: number                            // every detail of what follows is a hash of it
  obstacle: number                        // what it struck, 0 for nothing
  x: number; z: number                    // where
  wayX: number; wayZ: number              // the way the car went, as a unit vector
  rest?: Rest                             // how the wreck lies, once it does
  rested: number                          // seconds since then
  contacts: number; launches: number; lost: number // blows, flights and lost wheels that were judged so far
}

export function createWreck(): Wreck {
  return { crashes: 0, live: false, age: 0, force: 0, seed: 0, obstacle: 0, x: 0, z: 0, wayX: 1, wayZ: 0, rested: 0, contacts: 0, launches: 0, lost: 0 }
}

export type Wrecked = Damaged & { wreck: Wreck }

// m/s from which a lost wheel ends the race.
const fast = 15
// How square a blow has to be, as the share of its normal along the car and of its speed along the surface, and how near the middle of the car a post has to stand.
const square = { ahead: .9, along: .35, middle: .62 }

const upOf = ({ roll, pitch }: Wrecked) => Math.cos(roll) * Math.cos(pitch)

function isSquare({ kind, normalAhead, incidence, right, aloft }: Contact) {
  const { solid, post } = kinds[kind] as Kind
  // A young tree snaps, and the car drives on.
  if (!solid || kind === 'youngTree') return false
  return aloft || Math.abs(normalAhead) > square.ahead && incidence < square.along && (!post || Math.abs(right) < square.middle)
}

// A roll that is planned ends on the wheels when it has only whole turns to do.
function endsBadly({ flight: { stunt, left } }: Wrecked) {
  // End over end it comes down on its roof first, whatever it does then.
  if (stunt === 'side' || stunt === 'roof' || stunt === 'teeter' || stunt === 'flip') return true
  if (stunt !== 'barrel' && stunt !== 'corkscrew') return false
  const part = Math.abs(left) / (2 * Math.PI) % 1
  return part > .2 && part < .8
}

let struck: Contact | undefined

// Whether something on this tick ends the race of this car.
function judge(car: Wrecked): Cause | undefined {
  const { wreck, harm, flight } = car
  let cause: Cause | undefined
  struck = undefined
  if (car.contactCount !== wreck.contacts) {
    for (const contact of car.contacts) {
      if (contact.serial <= wreck.contacts || contact.tier !== 'wreck') continue
      const found = outcomeOf(contact) === 'embed' ? 'embed' : isSquare(contact) ? 'square' : harm.steaming && harm.steaming < 1e-5 && flight.stunt !== 'hero' ? 'radiator' : undefined
      if (!found) continue
      cause = found
      struck = contact
    }
    wreck.contacts = car.contactCount
  }
  if (flight.launches !== wreck.launches) {
    wreck.launches = flight.launches
    if (endsBadly(car)) cause ??= 'stunt'
  }
  if (harm.lame) {
    let lost = 0
    for (const limb of harm.limbs) if (limb.lost) lost++
    if (lost > wreck.lost && car.speed > fast) cause ??= 'lostWheel'
    wreck.lost = lost
  }
  // A planned roll touches the ground upside down on its way. What counts is how it ends.
  const turning = (flight.stunt === 'barrel' || flight.stunt === 'corkscrew') && Math.abs(flight.left) > .8
  if (flight.flying && flight.touching && flight.stunt !== 'hero' && !turning && upOf(car) < (flight.asleep ? .5 : -.35)) cause ??= 'rolled'
  return cause
}

function restOf(car: Wrecked): Rest | undefined {
  const { flight } = car
  if (flight.flying) return !flight.asleep ? undefined : upOf(car) < -.45 ? 'roof' : upOf(car) < .6 ? 'side' : 'wheels'
  if (car.pinned) return car.pinned > .6 ? 'embedded' : undefined
  return car.harm.dead && car.speed < .3 ? 'wheels' : undefined
}

function begin(car: Wrecked, cause: Cause) {
  const { wreck } = car
  wreck.crashes++
  wreck.cause = cause
  wreck.live = true
  wreck.age = 0
  wreck.force = struck?.closing ?? car.speed
  // It comes from the state of the crash generator and takes no number from it, so it never changes what the obstacles do.
  wreck.seed = (scramble((car.crashRng ^ 0x3C6EF372) >>> 0) * 4294967296) >>> 0
  wreck.obstacle = struck?.obstacle ?? 0
  wreck.x = struck?.x ?? car.point[0]
  wreck.z = struck?.z ?? car.point[1]
  // The blow has already turned the speed of the car. It went where the obstacle was.
  const x = struck ? -struck.faceX : car.vx, z = struck ? -struck.faceZ : car.vz, pace = Math.hypot(x, z)
  wreck.wayX = pace > .3 ? x / pace : Math.cos(car.heading)
  wreck.wayZ = pace > .3 ? z / pace : Math.sin(car.heading)
}

// Seconds after which a car on its wheels drives on, or rolls on with a dead engine.
const shaken = 1.2

export function stepWreck(car: Wrecked, dt: number) {
  const { wreck } = car, cause = judge(car)
  if (cause && !wreck.live && !wreck.rest) begin(car, cause)
  else if (wreck.live) wreck.age += dt
  if (wreck.rest) {
    wreck.rested += dt
    return
  }
  const rest = restOf(car)
  if (rest) {
    wreck.rest = rest
    wreck.rested = 0
    wreck.live = false
  } else if (wreck.live && wreck.age > shaken && !car.flight.flying && !car.pinned) wreck.live = false
}

// A car that the lab has set up again. Nothing that has happened to it counts any more.
export function renewWreck(car: Wrecked) {
  car.wreck = { ...createWreck(), crashes: car.wreck.crashes, contacts: car.contactCount, launches: car.flight.launches, lost: car.harm.limbs.filter(({ lost }) => lost).length }
}
