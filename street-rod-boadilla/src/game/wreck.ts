// Which crashes end the race of this car, where the wreck comes to rest, and what happens to it then. Part of the simulation: it runs on the 120 Hz tick
// after the damage, reads no clock and no Math.random, and knows nothing about three.js. The presentation reads it and never writes it.
import { setAttitude, setRates, takeOff, toWay } from './chassis.ts'
import { kinds, outcomeOf, type Contact, type Kind } from './collision.ts'
import { blowApart, drop, foldWheel, loosenOne, squash, type Damaged, type PartId } from './damage.ts'
import { createCrashCombos, stepCrashCombos, type CrashCombos } from './crash-combos.ts'
import { createCrashTouches, stepCrashTouches, type CrashTouches } from './crash-touches.ts'
import { drawEnding, endingBit, endings, type Cause, type Ending, type Need, type Rest, type Scene } from './endings.ts'
import { seatPilot, stepPilot, type Pilot } from './pilot.ts'
import { detail, scramble } from './random.ts'

export type Wreck = {
  crashes: number                         // how many crashes were judged destructive so far
  cause?: Cause                           // of the last one
  live: boolean                           // it still goes on: the car neither rests nor drives again
  age: number                             // seconds since then, or since the last explosion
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
  owes?: Ending                           // a fire or an explosion on the way, which something still has to follow
  fling: number                           // how hard the parts that come off now are thrown, 1 in a crash
  blasts: number                          // how often something exploded
  fuse: number                            // seconds until the next time, 0 when nothing is on its way
  rolled: boolean                         // it has been settled what happens while it rolls out with a dead engine
  whirled: boolean                        // and what happens as it slides on its roof
  whirl: number                           // rad/s at which it began to turn there
  felled: number                          // radians by which what it struck has come down across it, 0 while it stands
  fellWay: number                         // the way of its top on the map, in radians
  contacts: number; launches: number; lost: number // blows, flights and lost wheels that were judged so far
}

export function createWreck(): Wreck {
  return { crashes: 0, live: false, age: 0, force: 0, seed: 0, obstacle: 0, x: 0, z: 0, wayX: 1, wayZ: 0, rested: 0, endings: 0, coming: 0, ages: endings.map(() => 0), plan: 0, drawn: false, wheel: 0, fling: 1, blasts: 0, fuse: 0, rolled: false, whirled: false, whirl: 0, felled: 0, fellWay: 0, contacts: 0, launches: 0, lost: 0 }
}

export type Wrecked = Damaged & { wreck: Wreck; pilot: Pilot; crashCombos: CrashCombos; crashTouches: CrashTouches; throttle: number }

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
  startAtOnce(car, 'blow')
}

// Seconds after which a car on its wheels drives on, or rolls on with a dead engine.
const steadies = 1.2
// A quiet scene needs few of them. What burns goes on until it is burnt out.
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
  if (wreck.plan) for (const ending of endings) if (wreck.plan & ending.bit & ~wreck.endings) {
    schedule(car, ending)
    // Asked for by itself, it does not wait for the one that it follows.
    if (ending.only) wreck.ages[ending.index] = -1
  }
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
  bonnetFire({ harm }) { harm.dead = true },
  fuelFire({ harm }) { harm.dead = true },
  rollingFire({ harm }) { harm.dead = true },
  burntShell({ harm }) { harm.dead = true },
  // The slide turns into a spin, and no energy comes from nowhere. The lab may start one from a stop.
  roofSpin(car, chance) {
    const { wreck, speed } = car
    wreck.whirl = wreck.plan ? whirl.rate : Math.min(whirl.rate, .7 * speed)
    const keep = Math.sqrt(Math.max(0, 1 - 2 * (wreck.whirl / Math.max(speed, 1)) ** 2))
    car.vx *= keep
    car.vz *= keep
    courses.roofSpin!(car, 0, 0, chance)
  },
}

// Whether the blow leaves room for a set piece.
function suits({ harm, gone }: Wrecked, id: Ending['id']) {
  if (id === 'wrapAround') return struck !== undefined && Boolean((kinds[struck.kind] as Kind).post) && !struck.aloft && struck.normalAhead > .7 && !gone.includes(struck.obstacle) && !harm.limbs.some(({ lost }) => lost)
  if (id === 'teeterOver') return struck !== undefined && !struck.aloft && struck.normalAhead > square.ahead
  return true
}

const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
// Seconds after the blow. The trunk holds, cracks and comes down until the roof stops it, at this many radians.
export const felling = { cracks: 1.3, seconds: .85, rests: 1.2 }
// The masonry comes in two lots.
export const falls = [.55, 1.05] as const
// The fastest that a top turns, in rad/s, the seconds that it does, and the speeds in m/s from which a slide turns into it.
const whirl = { rate: 8.4, seconds: 4.6, from: 13, to: 7.5 }
// Seconds in which it stands up on its nose and rocks there, and the radians at which it does.
const nose = { up: .75, rocks: 1.9, stands: 1.32, back: 2.1 }
const folds = [0, .16, .3, .52] as const, foldTime = .14, bumpers = [.75, 1.1] as const

const spot = { x: 0, y: 0, z: 0 }

// What a set piece does to the car on every tick, `age` seconds after it began.
const courses: Partial<Record<Ending['id'], (car: Wrecked, age: number, dt: number, chance: (slot: number) => number) => void>> = {
  wrapAround(car, age, dt, chance) {
    const { wreck, harm, flight } = car, down = age - felling.cracks, reached = (at: number) => age >= at && age < at + dt
    if (reached(0)) {
      squash(harm, 1.75, 0, .4, .42, wreck.seed % 997)
      harm.noseCrush = Math.max(harm.noseCrush, .34)
      harm.dead = true
      car.vx = car.vz = 0
      if (flight.flying) {
        // No tumble. The tail comes up a little, and falls back.
        Object.assign(flight, { rears: 0, left: 0, toRoll: 0, stunt: undefined, teeter: -1 })
        setRates(car, -1.5, 0, 0)
        car.verticalSpeed = Math.min(car.verticalSpeed, 1.2)
      }
    }
    // It stays where it is. A tail that has come up falls back.
    if (flight.flying) {
      car.vx *= Math.exp(-9 * dt)
      car.vz *= Math.exp(-9 * dt)
    } else if (!car.pinned) car.pinned = dt
    if (down < 0) return
    if (!car.gone.includes(wreck.obstacle)) {
      car.gone.push(wreck.obstacle)
      // Across the car from one side, so that the crown lies beside it and does not cover it.
      const { ax, az } = car.obstacles.get(wreck.obstacle)!
      wreck.fellWay = Math.atan2(car.point[1] - az, car.point[0] - ax) + (chance(2) < .5 ? -1 : 1) * (.86 + .14 * chance(3))
    }
    const share = Math.min(1, down / felling.seconds)
    wreck.felled = felling.rests * share ** 2.2
    if (!reached(felling.cracks + felling.seconds)) return
    squash(harm, -.1, .5 * (chance(0) - .5), .34, .5, wreck.seed % 991)
    car.verticalSpeed -= 1.7
    car.pitchRate -= .5
    car.rollRate += .8 * (chance(1) - .5)
  },
  buried(car, age, dt, chance) {
    falls.forEach((at, i) => {
      if (age < at || age >= at + dt) return
      squash(car.harm, i ? .55 : 1.35, .5 * (chance(i) - .5), .34, .6, (car.wreck.seed + i) % 997)
      car.harm.dead = true
      car.verticalSpeed -= 1.5
      car.pitchRate -= .55
    })
  },
  roofSpin(car, age, dt, chance) {
    const { flight } = car, left = 1 - age / whirl.seconds
    if (left < 0 || !flight.flying) return
    // It rests on the top of its roof, and slides on a little.
    const { x, z } = toWay(car, 0, 1, 0, spot)
    Object.assign(flight, { asleep: false, still: 0, stunt: undefined, left: 0, teeter: -1, wx: 4 * z, wy: (chance(0) < .5 ? -1 : 1) * car.wreck.whirl * left ** 1.15, wz: -4 * x })
    car.vx *= Math.exp(-5 * dt)
    car.vz *= Math.exp(-5 * dt)
    car.verticalSpeed = Math.min(car.verticalSpeed, .3)
  },
  teeterOver(car, age, dt, chance) {
    const { flight, wreck } = car, side = chance(0) < .5 ? -1 : 1
    if (age < dt) {
      takeOff(car)
      Object.assign(flight, { rears: 0, left: 0, toRoll: 0, stunt: undefined, teeter: -1 })
      car.vx = -nose.back * wreck.wayX
      car.vz = -nose.back * wreck.wayZ
      car.verticalSpeed = 3
    }
    // On the way up its wheels may touch the road again.
    if (age < nose.up) takeOff(car)
    if (!flight.flying) return
    if (age > nose.up + nose.rocks) {
      // Down on its flank it stays there.
      if (Math.abs(car.pitch) < .8 && age < nose.up + nose.rocks + 2) setRates(car, car.pitchRate, 4.5 * (Math.sign(car.roll) * 1.55 - car.roll), car.yawRate)
      return
    }
    flight.still = 0
    flight.teeter = -1
    const t = age - nose.up, slow = Math.exp(-(t > 0 ? 6 : 1.2) * dt)
    car.vx *= slow
    car.vz *= slow
    // Every swing goes a little further, and the last one goes too far.
    const swing = t > 0 ? .13 * (.4 + t / nose.rocks) * Math.sin(5.2 * t) : 0
    if (t < nose.rocks - .3) setRates(car, 11 * (-nose.stands * smooth(age / nose.up) + swing - car.pitch), side * swing * 1.5, 0)
    else {
      // Over its corner, about the way that it came.
      const push = side * (.6 + 5 * (t - nose.rocks + .3))
      Object.assign(flight, { wx: push * wreck.wayX, wy: 0, wz: push * wreck.wayZ })
    }
  },
  splay(car, age, dt, chance) {
    const { harm } = car, first = Math.floor(4 * chance(0))
    harm.dead = true
    folds.forEach((at, n) => {
      if (age >= at && age < at + foldTime + dt) foldWheel(harm, (first + n * 3) % 4, Math.min(1, (age - at + dt) / foldTime))
    })
    bumpers.forEach((at, n) => {
      if (age < at || age >= at + dt) return
      car.wreck.fling = .3
      drop(harm, n ? 'rearBumper' : 'frontBumper')
    })
  },
}

// An ending that does not wait for the wreck to lie still.
function startAtOnce(car: Wrecked, moment: Ending['begins']) {
  const { wreck } = car
  // A piece of the wall that is on its way down has its own moment.
  if (moment === 'blow' && !wreck.plan && car.loose.some(({ drop, kind }) => drop && kind === 'masonry')) return
  for (const ending of endings) {
    const { bit, begins, causes, chance = 0, index } = ending
    if (begins !== moment || causes && !causes.includes(wreck.cause!)) continue
    if (wreck.plan ? !(wreck.plan & bit) : detail(wreck.seed, 75, index) >= chance) continue
    if (!suits(car, ending.id)) continue
    // A fire takes the place of the one that the wreck would have drawn. A set piece ends, and then the wreck has its last word.
    wreck.drawn ||= ending.group !== 'set'
    start(car, ending)
    return
  }
}

// Let an ending begin that nobody has drawn, now or in a moment.
export function setOff(car: Wrecked, id: Ending['id'], wait = 0) {
  const { wreck } = car, ending = endings.find(one => one.id === id)!
  if (wreck.endings & ending.bit) return
  schedule(car, ending)
  wreck.ages[ending.index] = -wait
  if (!wait) start(car, ending)
}

const blastOf = ({ blast }: Ending, seed: number, index: number) => blast ? blast[0] + (blast[1] - blast[0]) * detail(seed, 76, index) : Infinity

// Always gone after an explosion, and those of which some hold.
const blown: readonly PartId[] = ['bonnet', 'tailgate', 'doorLeft', 'doorRight', 'exhaust'], shaken: readonly PartId[] = ['frontBumper', 'rearBumper', 'grille', 'mirrorLeft', 'mirrorRight']

// The tank goes. The car jumps, sheds its doors, lids and a wheel or two, and comes down burning.
function explode(car: Wrecked) {
  const { wreck, harm, flight } = car, n = wreck.blasts++, chance = (slot: number) => detail(wreck.seed, 77 + n, slot)
  // The second one has less to throw.
  const force = n ? .75 : 1, turn = chance(0) < .5 ? -1 : 1
  if (car.pinned) {
    car.verticalSpeed += 2.4 * force
    car.pitchRate -= .8 * force
  } else {
    if (!flight.flying) takeOff(car)
    Object.assign(flight, { asleep: false, still: 0, stunt: undefined, left: 0, rears: 0, teeter: -1 })
    car.verticalSpeed = Math.max(car.verticalSpeed, 0) + force * (4.7 + 1.1 * chance(1))
    setRates(car, -force * (.5 + .4 * chance(2)), force * turn * (.5 + .7 * chance(3)), force * turn * (.4 + .6 * chance(4)))
    // Off whatever it struck, or anywhere.
    const way = Math.atan2(-wreck.wayZ, -wreck.wayX) + (chance(5) - .5) * 1.4
    car.vx += 1.8 * force * Math.cos(way)
    car.vz += 1.8 * force * Math.sin(way)
  }
  const wheels = [0, 1, 2, 3].filter(i => !harm.limbs[i].lost), first = Math.floor(chance(6) * wheels.length)
  wreck.fling = 2.4 * force
  blowApart(harm, n ? shaken : [...blown, ...shaken.filter((_, i) => chance(10 + i) < .6)], n ? [] : [wheels[first], ...chance(7) < .5 ? [wheels[(first + 2) % wheels.length]] : []])
  // Nothing quiet goes on after this.
  for (const { bit, group } of endings) if (group === 'quiet') wreck.coming &= ~bit
  wreck.rest = undefined
  wreck.rested = wreck.age = 0
  wreck.live = wreck.drawn = true
}

function start(car: Wrecked, ending: Ending) {
  const { wreck } = car, { id, index, bit, then, group, begins } = ending
  wreck.coming &= ~bit
  wreck.endings |= bit
  deeds[id]?.(car, slot => detail(wreck.seed, 80 + index, slot))
  if (group === 'set' && begins) return
  if (wreck.plan || group === 'quiet' && count(wreck.endings | wreck.coming) >= most || detail(wreck.seed, 72, index) >= then) return
  goesOn(car, ending)
}

// What follows an ending. After a fire or an explosion on the way it has to wait until it is clear how the car lies.
function goesOn(car: Wrecked, ending: Ending) {
  const { wreck } = car
  wreck.owes = wreck.rest ? undefined : ending
  if (!wreck.rest) return
  const next = drawEnding(sceneOf(car), wreck.seed, 1 + ending.index, wreck.endings | wreck.coming, ending)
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
  if (!wreck.blasts && (wreck.rest === 'roof' || wreck.rest === 'side')) runDown(car, dt)
  if (!wreck.drawn) drawFirst(car)
  if (wreck.owes) goesOn(car, wreck.owes)
}

// Let the endings run their time. What burns goes on while the car is in the air.
function goOn(car: Wrecked, dt: number) {
  const { wreck } = car
  let next = Infinity
  for (const ending of endings) {
    const { index, bit } = ending
    if (!((wreck.endings | wreck.coming) & bit)) continue
    const before = wreck.ages[index], blast = blastOf(ending, wreck.seed, index)
    wreck.ages[index] += dt
    if (wreck.coming & bit && wreck.ages[index] >= 0) start(car, ending)
    // An explosion ends them all.
    if (!wreck.blasts && wreck.endings & bit) courses[ending.id]?.(car, wreck.ages[index] - dt, dt, slot => detail(wreck.seed, 80 + index, slot))
    if (wreck.ages[index] < blast) next = Math.min(next, blast - wreck.ages[index])
    else if (before < blast) explode(car)
  }
  wreck.fuse = next === Infinity ? 0 : next
}

// The wreck, then the man in it, and then whatever comes of several of these things at once.
export function stepWreck(car: Wrecked, dt: number) {
  goThrough(car, dt)
  stepPilot(car, dt)
  stepCrashCombos(car, dt)
  stepCrashTouches(car, dt)
}

function goThrough(car: Wrecked, dt: number) {
  const { wreck } = car, cause = judge(car)
  if (cause && !wreck.live && !wreck.rest) begin(car, cause)
  else if (wreck.live) wreck.age += dt
  if (wreck.endings | wreck.coming) goOn(car, dt)
  if (wreck.rest) return dwell(car, dt)
  if (!wreck.whirled && wreck.live && car.flight.flying && car.flight.touching && upOf(car) < -.8 && car.speed < whirl.from && (wreck.plan || car.speed > whirl.to)) {
    wreck.whirled = true
    startAtOnce(car, 'roof')
  }
  // It has got away from the crash, and its engine has died since.
  if (car.harm.dead && wreck.crashes && !wreck.live && !wreck.rolled && !car.flight.flying && !car.pinned && car.speed > 2) {
    wreck.rolled = true
    startAtOnce(car, 'rolling')
  }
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
  } else if (wreck.live && wreck.age > steadies && !car.flight.flying && !car.pinned) wreck.live = false
}

// A car that the lab has set up again. Nothing that has happened to it counts any more, and its driver is back at the wheel.
export function renewWreck(car: Wrecked) {
  car.wreck = { ...createWreck(), plan: car.wreck.plan, crashes: car.wreck.crashes, contacts: car.contactCount, launches: car.flight.launches, lost: car.harm.limbs.filter(({ lost }) => lost).length }
  seatPilot(car)
  car.crashCombos = createCrashCombos(car)
  car.crashTouches = createCrashTouches(car)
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
  wreck.plan = plan & ~endingBit.blowUp
  begin(car, rest === 'embedded' ? 'embed' : rest === 'wheels' ? 'square' : 'rolled')
  // One that burns as it rolls has to roll.
  if (plan & endingBit.rollingFire && rest === 'wheels') Object.assign(car, { speed: 9, forwardSpeed: 9, vx: 9 * Math.cos(car.heading), vz: 9 * Math.sin(car.heading) })
  Object.assign(wreck, { plan, x: car.point[0] + 2 * Math.cos(car.heading), z: car.point[1] + 2 * Math.sin(car.heading) })
}
