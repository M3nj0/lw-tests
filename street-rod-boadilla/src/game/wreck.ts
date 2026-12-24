// Which crashes end the race of this car, where the wreck comes to rest, and what happens to it then. Part of the simulation: it runs on the 120 Hz tick
// after the damage, reads no clock and no Math.random, and knows nothing about three.js. The presentation reads it and never writes it.
import { setAttitude, takeOff } from './chassis.ts'
import { kinds, outcomeOf, type Contact, type Kind } from './collision.ts'
import { drop, loosenOne, type Damaged, type PartId } from './damage.ts'
import { drawEnding, endings, type Cause, type Ending, type Need, type Rest, type Scene } from './endings.ts'
import { detail, scramble } from './random.ts'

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
  endings: number                         // bits of the ones that have begun
  coming: number                          // bits of the ones that are on their way
  ages: number[]                          // seconds since each began, by its index. Below 0 it is still to come
  plan: number                            // bits to force at the next rest, for the lab and the tests
  drawn: boolean                          // the first one has been drawn
  wheel: number                           // the one that goes on turning
  opened?: PartId                         // what dropped open
  fling: number                           // how hard the parts that come off now are thrown, 1 in a crash
  contacts: number; launches: number; lost: number // blows, flights and lost wheels that were judged so far
}

export function createWreck(): Wreck {
  return { crashes: 0, live: false, age: 0, force: 0, seed: 0, obstacle: 0, x: 0, z: 0, wayX: 1, wayZ: 0, rested: 0, endings: 0, coming: 0, ages: endings.map(() => 0), plan: 0, drawn: false, wheel: 0, fling: 1, contacts: 0, launches: 0, lost: 0 }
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

const seedOf = ({ crashRng }: Wrecked) => (scramble((crashRng ^ 0x3C6EF372) >>> 0) * 4294967296) >>> 0

function begin(car: Wrecked, cause: Cause) {
  const { wreck } = car
  wreck.crashes++
  wreck.cause = cause
  wreck.live = true
  wreck.age = 0
  wreck.force = struck?.closing ?? car.speed
  // It comes from the state of the crash generator and takes no number from it, so it never changes what the obstacles do.
  wreck.seed = seedOf(car)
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
// A quiet scene needs few of them.
const most = 3

const count = (mask: number) => endings.reduce((sum, { bit }) => sum + (mask & bit ? 1 : 0), 0)

const flaps = (rest?: Rest): readonly PartId[] => rest === 'roof' ? ['doorLeft', 'doorRight'] : rest === 'side' ? ['tailgate'] : ['doorLeft', 'doorRight', 'tailgate']
const last: readonly PartId[] = ['frontBumper', 'rearBumper', 'exhaust', 'spoiler', 'grille', 'plate', 'mirrorLeft', 'mirrorRight', 'bonnet']

function has({ harm, wreck }: Wrecked, need: Need) {
  if (need === 'lamp') return harm.lamps.some(lamp => lamp !== 'broken')
  if (need === 'flap') return flaps(wreck.rest).some(id => harm.parts[id].state === 'fixed')
  return last.some(id => harm.parts[id].state !== 'gone')
}
const sceneOf = (car: Wrecked): Scene => ({ rest: car.wreck.rest!, cause: car.wreck.cause, has: need => has(car, need) })

function schedule({ wreck }: Wrecked, { index, bit, wait: [from, to] }: Ending) {
  wreck.coming |= bit
  wreck.ages[index] = -(from + (to - from) * detail(wreck.seed, 71, index))
}

// The first ending of a wreck, or the ones that the lab asks for.
function drawFirst(car: Wrecked) {
  const { wreck } = car
  wreck.drawn = true
  // A radiator that dies on the way has no crash of its own.
  if (!wreck.seed) wreck.seed = seedOf(car)
  if (wreck.plan) for (const ending of endings) if (wreck.plan & ending.bit) schedule(car, ending)
  if (wreck.plan) return
  const ending = drawEnding(sceneOf(car), wreck.seed, 0, wreck.endings)
  if (ending) schedule(car, ending)
}

const pick = <T>(list: readonly T[], chance: number) => list[Math.min(list.length - 1, Math.floor(chance * list.length))]

// What an ending does to the car as it begins. The ones without a deed are only shown.
const deeds: Partial<Record<Ending['id'], (car: Wrecked, chance: (slot: number) => number) => void>> = {
  dropOpen({ harm, wreck }, chance) {
    const shut = flaps(wreck.rest).filter(id => harm.parts[id].state === 'fixed')
    if (!shut.length) return
    wreck.opened = pick(shut, chance(0))
    loosenOne(harm, wreck.opened, chance(1) < .5 ? -1 : 1)
  },
  lastPart({ harm, wreck }, chance) {
    const hanging = last.filter(id => harm.parts[id].state === 'loose'), left = last.filter(id => harm.parts[id].state !== 'gone')
    if (left.length) drop(harm, pick(hanging.length ? hanging : left, chance(0)))
    wreck.fling = .22
  },
}

function start(car: Wrecked, ending: Ending) {
  const { wreck } = car, { id, index, bit, then } = ending
  wreck.coming &= ~bit
  wreck.endings |= bit
  deeds[id]?.(car, slot => detail(wreck.seed, 80 + index, slot))
  if (wreck.plan || count(wreck.endings | wreck.coming) >= most || detail(wreck.seed, 72, index) >= then) return
  const next = drawEnding(sceneOf(car), wreck.seed, 1 + index, wreck.endings | wreck.coming, ending)
  if (next) schedule(car, next)
}

// rad/s, and how fast it dies away per second and by itself in rad/s².
const coasting = { main: 25, others: 9, fades: .28, brakes: 1.6 }

// The wheels of a car on its roof or its side run down. One of them takes its time.
function runDown({ wheels, wreck, harm }: Wrecked, dt: number) {
  const t = wreck.rested
  for (let i = 0; i < wheels.length; i++) {
    if (harm.limbs[i].lost) continue
    const spins = wreck.endings & endings[0].bit && i === wreck.wheel, k = spins ? coasting.fades : 1.6, from = spins ? coasting.main : coasting.others * (.6 + .5 * detail(wreck.seed, 73, i))
    const rate = (from + coasting.brakes / k) * Math.exp(-k * t) - coasting.brakes / k
    if (rate > 0) wheels[i].spin -= rate * dt
  }
}

// What goes on while the wreck lies there.
function dwell(car: Wrecked, dt: number) {
  const { wreck } = car
  wreck.rested += dt
  if (wreck.rest === 'roof' || wreck.rest === 'side') runDown(car, dt)
  if (!wreck.drawn) drawFirst(car)
  const all = wreck.endings | wreck.coming
  for (const ending of endings) {
    if (!(all & ending.bit)) continue
    wreck.ages[ending.index] += dt
    if (wreck.coming & ending.bit && wreck.ages[ending.index] >= 0) start(car, ending)
  }
}

export function stepWreck(car: Wrecked, dt: number) {
  const { wreck } = car, cause = judge(car)
  if (cause && !wreck.live && !wreck.rest) begin(car, cause)
  else if (wreck.live) wreck.age += dt
  if (wreck.rest) return dwell(car, dt)
  const rest = restOf(car)
  if (rest) {
    wreck.rest = rest
    wreck.rested = 0
    wreck.live = false
    // The highest wheel that is left turns longest.
    if (rest === 'roof' || rest === 'side') {
      let highest = -Infinity
      car.wheels.forEach(({ right, ahead }, i) => {
        const up = Math.sign(right) * Math.sin(car.roll) * 2 + (car.harm.limbs[i].lost ? -9 : 0) + .1 * detail(wreck.seed, 74, i) + .01 * ahead
        if (up > highest) [highest, wreck.wheel] = [up, i]
      })
    }
  } else if (wreck.live && wreck.age > shaken && !car.flight.flying && !car.pinned) wreck.live = false
}

// A car that the lab has set up again. Nothing that has happened to it counts any more.
export function renewWreck(car: Wrecked) {
  car.wreck = { ...createWreck(), crashes: car.wreck.crashes, contacts: car.contactCount, launches: car.flight.launches, lost: car.harm.limbs.filter(({ lost }) => lost).length }
}

// Lay the car down where it stands, for the lab and the tests. `plan` forces its endings.
export function wreckHere(car: Wrecked, rest: Rest, plan = 0) {
  renewWreck(car)
  const { wreck } = car
  if (rest === 'embedded') {
    // The nose goes into the wall in front of it.
    car.point = [car.point[0] + .85 * Math.cos(car.heading), car.point[1] + .85 * Math.sin(car.heading)]
    car.pinned = .5
  } else if (rest === 'wheels') car.harm.dead = true
  else {
    takeOff(car)
    car.flight.y += rest === 'roof' ? .75 : .6
    // It must not rock on its edge and fall back on its wheels.
    car.flight.teeter = -1
    setAttitude(car, rest === 'roof' ? Math.PI - .12 : 1.5)
  }
  Object.assign(car, { speed: 0, forwardSpeed: 0, vx: 0, vz: 0, yawRate: 0 })
  begin(car, rest === 'embedded' ? 'embed' : rest === 'wheels' ? 'square' : 'rolled')
  Object.assign(wreck, { plan, x: car.point[0] + 2 * Math.cos(car.heading), z: car.point[1] + 2 * Math.sin(car.heading) })
}
