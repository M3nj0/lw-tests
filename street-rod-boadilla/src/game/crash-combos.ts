// Named moments that come of two or more outcomes of a crash at once: of an obstacle, of the car, of the wreck or of its driver. Part of the
// simulation: it runs on the 120 Hz tick after the wreck, reads no clock and no Math.random, and knows nothing about three.js.
// It shares nothing with the combos of an engine failure. Every chance is a hash of the seed of a crash, so a combo takes no number from the obstacles.
import { knockOver, lineOfSight, type Contact, type Loose, type Obstacle } from './collision.ts'
import { endingBit } from './endings.ts'
import { detail } from './random.ts'
import type { Wrecked } from './wreck.ts'

// bowling: a bollard that is torn out rolls through the ones behind it. dominoes: a pole or a tree comes down on the next thing, which falls too.
// pinball: the car goes from wall to wall. runaway: a lost wheel overtakes the car and knocks something over.
// encore: the hubcap of a wreck topples what still leans.
export type CrashComboId = 'bowling' | 'dominoes' | 'pinball' | 'runaway' | 'encore'
export type CrashCombo = {
  id: CrashComboId
  index: number
  bit: number                             // fixed for good
  chance: number                          // how often it happens when everything for it is there
}
const combo = (index: number, id: CrashComboId, chance: number): CrashCombo => ({ id, index, bit: 1 << index, chance })
export const crashCombos: readonly CrashCombo[] = [
  combo(0, 'bowling', .8), combo(1, 'dominoes', .85), combo(2, 'pinball', 1), combo(3, 'runaway', .65), combo(4, 'encore', .8),
]
export const crashComboBit = Object.fromEntries(crashCombos.map(({ id, bit }) => [id, bit])) as Record<CrashComboId, number>
const at = Object.fromEntries(crashCombos.map(({ id, index }) => [id, index])) as Record<CrashComboId, number>

// A wheel that has left the car and goes its own way.
export type Runaway = {
  index: number                           // which one, -1 for none
  target: number                          // what it is on its way to, 0 once it has struck it
  x: number; y: number; z: number         // its middle
  vx: number; vy: number; vz: number
  way: number                             // the heading in which it rolls
  tilt: number                            // radians by which it has fallen over
  turned: number                          // radians that it has rolled
  resting: boolean
}

export type CrashCombos = {
  begun: number                           // bits
  ages: number[]                          // seconds since each began, by its index
  plan: number                            // bits to force, for the lab and the tests
  seen: number                            // contacts looked at
  rebounds: number                        // off walls, within a few seconds of each other
  sinceWall: number
  wallX: number; wallZ: number            // the way out of the last one
  ball: number                            // the bollard that rolls through others, 0 for none
  pace: number                            // m/s at which it does
  lost: number                            // bits of the wheels that have been looked at
  wheel: Runaway
  endings: number                         // bits of the ones that have been looked at
  goal: number                            // what the hubcap rolls to, 0 for nothing
}

export function createCrashCombos(car?: { crashCombos?: CrashCombos; contactCount: number; harm: { limbs: { lost: boolean }[] } }): CrashCombos {
  return {
    begun: 0, ages: crashCombos.map(() => 0), plan: car?.crashCombos?.plan ?? 0, seen: car?.contactCount ?? 0, rebounds: 0, sinceWall: Infinity, wallX: 0, wallZ: 0, ball: 0, pace: 0,
    lost: car?.harm.limbs.reduce((mask, { lost }, i) => mask | (lost ? 1 << i : 0), 0) ?? 0,
    wheel: { index: -1, target: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, way: 0, tilt: 0, turned: 0, resting: false }, endings: 0, goal: 0,
  }
}

// Whether the numbers of this crash give it one, now that everything for it is there.
function comes({ crashCombos: { plan } }: Wrecked, id: CrashComboId, seed: number) {
  const { index, bit, chance } = crashCombos[at[id]]
  return plan ? (plan & bit) !== 0 : detail(seed, 200 + index, 0) < chance
}

function begin({ crashCombos: combos }: Wrecked, id: CrashComboId) {
  if (combos.begun & crashComboBit[id]) return
  combos.begun |= crashComboBit[id]
  combos.ages[at[id]] = 0
}

const nearby: Obstacle[] = []
const light = (kind: Obstacle['kind']) => kind === 'bollard' || kind === 'sign'
// What another thing can knock over. Only something heavy brings a lamp or a young tree down, and a map may have bollards as high as a house.
const falls = ({ gone }: Wrecked, { id, kind, top, bottom }: Obstacle, heavy: boolean) =>
  (light(kind) ? kind === 'sign' || top - bottom < 1.3 : heavy && (kind === 'lamppost' || kind === 'tallLamp' || kind === 'youngTree')) && !gone.includes(id)

// The nearest thing that can fall, from `least` to `most` metres from a place and at most `cone` radians off a way.
function next(car: Wrecked, x: number, z: number, way: number, cone: number, least: number, most: number, heavy: boolean, not = 0) {
  let best: Obstacle | undefined, nearest = most
  nearby.length = 0
  car.obstacles.near(x, z, most, nearby)
  for (const obstacle of nearby) {
    const dx = obstacle.ax - x, dz = obstacle.az - z, far = Math.hypot(dx, dz), off = Math.atan2(dz, dx) - way
    if (obstacle.id === not || far < least || far >= nearest || Math.cos(off) < Math.cos(cone) || !falls(car, obstacle, heavy)) continue
    nearest = far
    best = obstacle
  }
  return best
}

// Knock one over and let it fall on the next in line, if there is one.
function topple(car: Wrecked, target: Obstacle, way: number, pace: number, order: number) {
  const { ax, az, top, kind } = target, bent = car.leaning.find(({ id }) => id === target.id), tall = kind !== 'bollard'
  const heading = bent?.heading ?? way, then = tall ? next(car, ax, az, heading, bent ? .12 : 1.1, .5, top + .3, kind !== 'sign', target.id) : undefined
  const towards = then ? Math.atan2(then.az - az, then.ax - ax) : heading, body = knockOver(car, target, Math.cos(towards), Math.sin(towards), pace)
  if (!body) return
  body.order = order
  body.judged = true
  body.aim = then?.id
}

// m between the pins of a row, and to the first one.
const row = { far: 2.7, first: 12, cone: .85, least: 9 }

// A bollard that has just come out finds others in a line ahead of it, and stays low.
function bowl(car: Wrecked, body: Loose, seed: number) {
  const pace = Math.hypot(body.vx, body.vz), way = Math.atan2(body.vz, body.vx)
  if (pace < row.least || body.flight) return
  const first = next(car, body.x, body.z, way, row.cone, .6, row.first, false)
  if (!first || first.kind !== 'bollard') return
  const line = Math.atan2(first.az - body.z, first.ax - body.x), second = next(car, first.ax, first.az, line, .6, .8, row.far, false, first.id)
  if (!second || !comes(car, 'bowling', seed)) return
  body.aim = first.id
  body.vy = Math.min(body.vy, 1.7)
  car.crashCombos.ball = body.id
  car.crashCombos.pace = Math.min(18, pace)
}

// The first strike of the ball, and every one after it, at a steady speed so that they fall one after the other.
function roll(car: Wrecked, body: Loose) {
  const { crashCombos: combos } = car, pin = car.obstacles.get(body.aim!)
  const dx = pin ? pin.ax - body.x : 0, dz = pin ? pin.az - body.z : 0, far = Math.hypot(dx, dz)
  if (!pin || far > row.first + 2 || body.age > 4) return void (body.aim = undefined)
  const gone = car.gone.includes(pin.id), reached = far < pin.radius + body.radius + .12 + combos.pace / 120
  if (!gone && !reached) {
    body.vx = combos.pace * dx / far
    body.vz = combos.pace * dz / far
    return
  }
  const way = Math.atan2(body.vz, body.vx), order = (body.order ?? 0) + 1
  if (!gone) {
    begin(car, 'bowling')
    // To one side and then the other, out of the way of the ball.
    topple(car, pin, way + (order % 2 ? .75 : -.75), combos.pace, order)
    body.knocks++
    body.clout = combos.pace
    combos.pace *= .93
  }
  body.order = order
  const then = next(car, pin.ax, pin.az, way, .7, .5, row.far, false, pin.id)
  body.aim = then?.id
  if (!then) {
    body.vx *= .6
    body.vz *= .6
  }
}

const gravity = 9.81

// Something long that the car has thrown may come down across the next thing.
function reach(car: Wrecked, body: Loose, seed: number) {
  const { x, z, vx, vz, vy, half } = body, pace = Math.hypot(vx, vz), seconds = (vy + Math.sqrt(vy * vy + 2 * gravity * half)) / gravity, far = pace * seconds
  if (body.rod!.ride || pace < 3) return
  const target = next(car, x, z, Math.atan2(vz, vx), .7, Math.max(1.5, .45 * far - half), 1.35 * far + half, body.kind !== 'fallenSign')
  if (!target || !comes(car, 'dominoes', seed)) return
  const dx = target.ax - x, dz = target.az - z, away = Math.hypot(dx, dz), share = Math.min(1.3 * far, Math.max(.6 * far, away)) / away / seconds
  body.aim = target.id
  body.vx = share * dx
  body.vz = share * dz
}

// Whether the pole is where its target stands, as low as the target is high.
function touches({ x, y, z, half, rod, radius, resting }: Loose, { ax, az, base, top }: Obstacle) {
  const sin = Math.sin(rod!.tip), ux = sin * Math.cos(rod!.lay), uz = sin * Math.sin(rod!.lay), flat = ux * ux + uz * uz
  const along = flat < 1e-4 ? 0 : Math.max(-half, Math.min(half, ((ax - x) * ux + (az - z) * uz) / flat))
  return !resting && Math.hypot(x + along * ux - ax, z + along * uz - az) < radius + .3 && y + along * Math.cos(rod!.tip) < base + top + .1
}

function fall(car: Wrecked, body: Loose) {
  const { crashCombos: combos } = car, met = body.met && !body.aim && body.clout > 1.5 ? car.obstacles.get(body.met) : undefined
  const target = body.aim ? car.obstacles.get(body.aim) : met && falls(car, met, body.kind !== 'fallenSign') ? met : undefined
  if (!target || car.gone.includes(target.id)) return void (body.aim = undefined)
  if (!met && !touches(body, target)) return
  body.aim = undefined
  if (met && !comes(car, 'dominoes', combos.seen + target.id)) return
  const lay = body.rod!.lay, sweep = Math.hypot(body.vx, body.vz), way = met ? Math.atan2(-body.metZ!, -body.metX!) : body.order || sweep < 2 ? lay : Math.atan2(body.vz, body.vx)
  begin(car, 'dominoes')
  topple(car, target, way, Math.max(5, sweep), (body.order ?? 0) + 1)
  // The strike takes some of its fall.
  body.spin *= .6
  body.vx *= .75
  body.vz *= .75
  body.knocks++
  body.clout = 4
}

// Seconds between two walls at the most, and the least, or it is the same blow. m/s of a rebound.
const pinball = { within: 4, apart: .22, closing: 2.5, needs: 3 }

function rebound(car: Wrecked, { kind, closing, faceX, faceZ, aloft }: Contact) {
  const { crashCombos: combos } = car
  if (kind !== 'wall' && kind !== 'parapet' || aloft || closing < pinball.closing) return
  const same = combos.sinceWall < pinball.apart || combos.sinceWall < .8 && faceX * combos.wallX + faceZ * combos.wallZ > .9
  if (same) return
  combos.rebounds = combos.sinceWall < pinball.within ? combos.rebounds + 1 : 1
  combos.sinceWall = 0
  combos.wallX = faceX
  combos.wallZ = faceZ
  if (combos.rebounds >= pinball.needs) begin(car, 'pinball')
}

const tyre = .34, run = { most: 45, least: 7, cone: .4 }

// A wheel that leaves a fast car picks something ahead of it.
function rollAway(car: Wrecked, index: number, seed: number) {
  const { crashCombos: combos, wheels, point, heading, bodyY, speed } = car, { ahead, right } = wheels[index]
  if (speed < 9 || combos.wheel.index >= 0 || car.wreck.blasts) return
  const x = point[0] + ahead * Math.cos(heading) - right * Math.sin(heading), z = point[1] + ahead * Math.sin(heading) + right * Math.cos(heading), way = Math.atan2(car.vz, car.vx)
  const target = next(car, x, z, way, run.cone, run.least, run.most, false) ?? next(car, x, z, way, run.cone, run.least, run.most, true)
  if (!target || !comes(car, 'runaway', seed) || lineOfSight(car.obstacles, .1)(x, bodyY + .5, z, target.ax, bodyY + .5, target.az) < 1) return
  const pace = Math.max(13, 1.22 * speed), far = Math.hypot(target.ax - x, target.az - z)
  Object.assign(combos.wheel, { index, target: target.id, x, y: bodyY + tyre, z, vx: pace * (target.ax - x) / far, vy: 2.4, vz: pace * (target.az - z) / far, way, tilt: 0, turned: 0, resting: false })
  begin(car, 'runaway')
}

function stepWheel(car: Wrecked, wheel: Runaway, dt: number) {
  const pace = Math.hypot(wheel.vx, wheel.vz), target = wheel.target ? car.obstacles.get(wheel.target) : undefined
  if (target) {
    const dx = target.ax - wheel.x, dz = target.az - wheel.z, far = Math.hypot(dx, dz)
    wheel.vx = pace * dx / far
    wheel.vz = pace * dz / far
    if (car.gone.includes(target.id)) wheel.target = 0
    else if (far < target.radius + tyre + pace * dt) {
      wheel.target = 0
      topple(car, target, Math.atan2(dz, dx), .8 * pace, 1)
      // It jumps up off it, and has had enough.
      wheel.vx *= .3
      wheel.vz *= .3
      wheel.vy = 4.6
    }
  } else {
    const slower = Math.max(0, pace - (wheel.tilt > .8 ? 5 : 1.4) * dt) / (pace || 1)
    wheel.vx *= slower
    wheel.vz *= slower
  }
  wheel.vy -= gravity * dt
  wheel.x += wheel.vx * dt
  wheel.y += wheel.vy * dt
  wheel.z += wheel.vz * dt
  const height = car.ground(wheel.x, wheel.z), floor = (Number.isFinite(height) && height > -50 ? height : wheel.y - 1) + tyre * Math.cos(wheel.tilt) + .12 * Math.sin(wheel.tilt)
  if (wheel.y < floor) {
    wheel.y = floor
    wheel.vy = wheel.vy < -1 ? -.42 * wheel.vy : 0
    if (!wheel.target && wheel.vy === 0) wheel.tilt = Math.min(Math.PI / 2, wheel.tilt + (.25 + 5 * wheel.tilt) * dt)
  }
  if (pace > .4) wheel.way = Math.atan2(wheel.vz, wheel.vx)
  wheel.turned += pace / tyre * dt
  wheel.resting = !wheel.target && wheel.tilt > 1.57 && pace < .05
}

// Seconds from the moment the hubcap leaves until it touches what leans, and until that falls.
export const encore = { rolls: 1.9, falls: 2.5 }

function lastTap(car: Wrecked) {
  let best = 8, goal = 0
  for (const { id } of car.leaning) {
    const obstacle = car.obstacles.get(id)
    if (!obstacle || !falls(car, obstacle, true)) continue
    const far = Math.hypot(obstacle.ax - car.point[0], obstacle.az - car.point[1])
    if (far < best) [best, goal] = [far, id]
  }
  if (!goal || !comes(car, 'encore', car.wreck.seed)) return
  car.crashCombos.goal = goal
  begin(car, 'encore')
}

function stepEncore(car: Wrecked, dt: number) {
  const { crashCombos: combos } = car, age = combos.ages[at.encore]
  if (age < encore.falls || age >= encore.falls + dt) return
  const target = car.obstacles.get(combos.goal), bent = car.leaning.find(({ id }) => id === combos.goal)
  if (target && bent) topple(car, target, bent.heading, 3, 1)
}

export function stepCrashCombos(car: Wrecked, dt: number) {
  const { crashCombos: combos } = car
  if (combos.begun) for (let i = 0; i < combos.ages.length; i++) if (combos.begun & 1 << i) combos.ages[i] += dt
  combos.sinceWall += dt
  if (car.contactCount !== combos.seen) {
    for (const contact of car.contacts) if (contact.serial > combos.seen) rebound(car, contact)
    combos.seen = car.contactCount
  }
  for (const body of car.loose) {
    if (!body.judged) {
      body.judged = true
      const seed = car.contacts[car.contacts.length - 1]?.seed ?? 1
      if (body.rod) reach(car, body, seed)
      else if (body.kind === 'looseBollard') bowl(car, body, seed)
    }
    if (body.rod) {
      if (body.aim || body.met) fall(car, body)
    } else if (body.aim) roll(car, body)
    body.met = 0
  }
  if (car.harm.lame) car.harm.limbs.forEach(({ lost }, i) => {
    if (!lost || combos.lost & 1 << i) return
    combos.lost |= 1 << i
    rollAway(car, i, car.contacts[car.contacts.length - 1]?.seed ?? car.wreck.seed)
  })
  if (combos.wheel.index >= 0 && !combos.wheel.resting) stepWheel(car, combos.wheel, dt)
  if (car.wreck.endings !== combos.endings) {
    if (car.wreck.endings & ~combos.endings & endingBit.hubcap) lastTap(car)
    combos.endings = car.wreck.endings
  }
  if (combos.goal) stepEncore(car, dt)
}
