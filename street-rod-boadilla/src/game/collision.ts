// What the car hits, where on the car, how hard, and what that does to both. Part of the simulation:
// it runs on the 120 Hz tick, reads no clock and no Math.random, and knows nothing about three.js.
import { scramble } from './random.ts'

// Changing the generator, a threshold, a weight or the draw order changes what a recorded drive does and needs a new id.
export const generator = 'srb-crash-1'

export type CrashTier = 'scrape' | 'hit' | 'crash' | 'wreck'
export const tiers: readonly CrashTier[] = ['scrape', 'hit', 'crash', 'wreck']
export type Zone = 'front' | 'front-left' | 'front-right' | 'left' | 'right' | 'rear-left' | 'rear-right' | 'rear'
export const zones: readonly Zone[] = ['front-left', 'front', 'front-right', 'left', 'right', 'rear-left', 'rear', 'rear-right']
export type HeightBand = 'under' | 'bumper' | 'body' | 'above'

// The outline of the hatch seen from above, and the heights between which it can touch something.
export const footprint = { length: 2.05, width: .91, bottom: .18, top: 1.5 } // half length and half width

const hatchMass = 1000
// The square of the radius of gyration about the vertical axis.
const gyration = (footprint.length ** 2 + footprint.width ** 2) / 3
const reach = Math.hypot(footprint.length, footprint.width)
// The gap that a contact leaves, so that the next tick does not start inside the obstacle.
const slop = .002
const friction = .18
// Beyond this angle the driving model would flip the direction of travel.
const widestSlip = 1.4
// rad/s. A harder blow throws the car sideways, but it does not turn it into a top.
const fastestTurn = 6
// The same obstacle within this time belongs to the same contact.
const separate = .3
const longestList = 200

const cellSize = 4
const cell = (value: number) => Math.floor(value / cellSize)
const key = (col: number, row: number) => (col + 32768) * 65536 + row + 32768

export type OutcomeId = 'hold'
export type Outcome = {
  id: OutcomeId
  index: number
  bit: number                             // fixed for good
  from: number; to: number                // closing speeds in km/h
  weight: number
  rare: boolean
}

export type Kind = {
  mass: number                            // kg, once it moves
  restitution: number                     // of the car against it while it holds
  outcomes: readonly Outcome[]
}

const outcome = (index: number, id: OutcomeId, from: number, to: number, weight = 1, rare = false): Outcome =>
  ({ id, index, bit: 1 << index, from, to, weight, rare })

// One row for each kind of thing. A new kind is a new row and its shows.
export const kinds = {
  bollard: { mass: 150, restitution: .2, outcomes: [outcome(0, 'hold', 0, Infinity)] },
} as const satisfies Record<string, Kind>
export type KindId = keyof typeof kinds

// A circle is a segment of no length. The radius of a segment is half its thickness.
export type Shape = { ax: number; az: number; bx: number; bz: number; radius: number }
export type ObstacleInput = {
  kind: KindId
  at: readonly [x: number, z: number]
  to?: readonly [x: number, z: number]    // the other end of a segment
  radius: number
  base: number                            // height of the ground at its foot
  bottom: number; top: number             // metres above that ground
}
export type Obstacle = Shape & { id: number; kind: KindId; base: number; bottom: number; top: number }

// Static obstacles in cells of 4 m, so that a tick only looks at its own neighbourhood.
export function createObstacles() {
  const cells = new Map<number, Obstacle[]>()
  const all = new Map<number, Obstacle>()
  let next = 1

  function covered(shape: Shape, visit: (key: number) => void) {
    const { ax, az, bx, bz, radius } = shape
    const slack = radius + cellSize * Math.SQRT1_2
    for (let col = cell(Math.min(ax, bx) - radius); col <= cell(Math.max(ax, bx) + radius); col++) {
      for (let row = cell(Math.min(az, bz) - radius); row <= cell(Math.max(az, bz) + radius); row++) {
        // A long slanted wall skips the empty corners of its box.
        const x = (col + .5) * cellSize - ax, z = (row + .5) * cellSize - az, dx = bx - ax, dz = bz - az
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)))
        if (Math.hypot(x - t * dx, z - t * dz) <= slack) visit(key(col, row))
      }
    }
  }

  return {
    add({ kind, at: [ax, az], to: [bx, bz] = [ax, az], radius, base, bottom, top }: ObstacleInput) {
      const obstacle: Obstacle = { id: next++, kind, ax, az, bx, bz, radius, base, bottom, top }
      all.set(obstacle.id, obstacle)
      covered(obstacle, at => {
        const list = cells.get(at)
        if (list) list.push(obstacle)
        else cells.set(at, [obstacle])
      })
      return obstacle.id
    },
    remove(id: number) {
      const obstacle = all.get(id)
      if (!obstacle) return
      all.delete(id)
      covered(obstacle, at => {
        const list = cells.get(at)!
        list.splice(list.indexOf(obstacle), 1)
      })
    },
    get(id: number) { return all.get(id) },
    get size() { return all.size },
    // Every obstacle whose cell a circle touches, once each, into `found`.
    near(x: number, z: number, radius: number, found: Obstacle[]) {
      for (let col = cell(x - radius); col <= cell(x + radius); col++) {
        for (let row = cell(z - radius); row <= cell(z + radius); row++) {
          const list = cells.get(key(col, row))
          if (list) for (const obstacle of list) if (!found.includes(obstacle)) found.push(obstacle)
        }
      }
      return found
    },
  }
}
export type Obstacles = ReturnType<typeof createObstacles>

// Everything that a later stage needs to know about one touch. Car space is metres ahead and to the right of the centre.
export type Contact = {
  serial: number                          // 1 for the first contact of the drive
  obstacle: number
  kind: KindId
  ahead: number; right: number            // where it began
  toAhead: number; toRight: number        // where it last touched, once it slid along the car
  zone: Zone
  band: HeightBand
  bottom: number; top: number             // metres above the wheels that it reaches on the car
  closing: number                         // m/s along the contact normal
  sliding: number                         // m/s along the surface of the car
  incidence: number                       // 0 head-on, 1 glancing
  slideAhead: number; slideRight: number  // unit direction in which the obstacle moves past the car
  normalAhead: number; normalRight: number // unit vector out of the car, towards the obstacle
  tier: CrashTier
  outcome: number                         // bit of the obstacle's outcome
  seed: number                            // every fixed detail of the contact is a hash of it
}

export type CrashState = {
  obstacles: Obstacles
  crashRng: number
  crashPlan: number                       // bit of the outcome to force on the next contact, or 0
  contacts: Contact[]                     // of the whole drive, oldest first
  contactCount: number
  touching: number                        // obstacle touched last
  touchAge: number                        // seconds since then
}

const nothing = createObstacles()

export function createCrashState(seed: number, obstacles: Obstacles = nothing): CrashState {
  // The same drive seed must not give the crashes the numbers of another generator.
  return { obstacles, crashRng: (seed ^ 0x5C7A54ED) >>> 0, crashPlan: 0, contacts: [], contactCount: 0, touching: 0, touchAge: Infinity }
}

export function crashTier(closing: number): CrashTier {
  const kmh = closing * 3.6
  return kmh < 20 ? 'scrape' : kmh < 60 ? 'hit' : kmh < 120 ? 'crash' : 'wreck'
}

export function zoneAt(ahead: number, right: number): Zone {
  const end = Math.abs(ahead) > .66 * footprint.length, side = Math.abs(right) > .6 * footprint.width
  const along = ahead > 0 ? 'front' : 'rear', across = right > 0 ? 'right' : 'left'
  // Whatever stands close to a side touches the front first and then the flank.
  return end && side ? `${along}-${across}` : end ? along : across
}

// The part of the car that an obstacle reaches first. The bumpers and sills stick out furthest.
export function heightBand(bottom: number, top: number): HeightBand {
  return top <= .25 ? 'under' : bottom < .75 ? 'bumper' : bottom < 1.3 ? 'body' : 'above'
}

function nextRandom(state: { crashRng: number }) {
  state.crashRng = (state.crashRng + 0x6D2B79F5) >>> 0
  return scramble(state.crashRng)
}

export function drawOutcome(state: { crashRng: number }, kind: KindId, closing: number): Outcome {
  const kmh = closing * 3.6
  const entries = (kinds[kind].outcomes as readonly Outcome[]).filter(({ from, to }) => kmh >= from && kmh < to)
  let left = nextRandom(state) * entries.reduce((sum, { weight }) => sum + weight, 0)
  return entries.find(({ weight }) => (left -= weight) < 0) ?? entries[entries.length - 1]
}

// The nearest approach of a pose of the car to an obstacle: the gap, the contact point and the normal, in car space.
type Probe = { gap: number; ahead: number; right: number; normalAhead: number; normalRight: number }

function probePoint(ahead: number, right: number, radius: number, out: Probe) {
  const overAhead = Math.abs(ahead) - footprint.length, overRight = Math.abs(right) - footprint.width
  const signAhead = ahead < 0 ? -1 : 1, signRight = right < 0 ? -1 : 1
  if (overAhead > 0 || overRight > 0) {
    const x = Math.max(0, overAhead), z = Math.max(0, overRight), distance = Math.hypot(x, z)
    out.gap = distance - radius
    out.normalAhead = signAhead * x / distance
    out.normalRight = signRight * z / distance
  } else {
    // The centre is already inside. Leave by the nearest face.
    const end = overAhead > overRight
    out.gap = Math.max(overAhead, overRight) - radius
    out.normalAhead = end ? signAhead : 0
    out.normalRight = end ? 0 : signRight
  }
  out.ahead = Math.max(-footprint.length, Math.min(footprint.length, ahead))
  out.right = Math.max(-footprint.width, Math.min(footprint.width, right))
  if (overAhead <= 0 && overRight <= 0) {
    if (out.normalAhead) out.ahead = signAhead * footprint.length
    else out.right = signRight * footprint.width
  }
  return out.gap
}

export function probe(x: number, z: number, heading: number, shape: Shape, out: Probe, shiftX = 0, shiftZ = 0) {
  const cos = Math.cos(heading), sin = Math.sin(heading)
  const ax = shape.ax + shiftX - x, az = shape.az + shiftZ - z
  const ahead = ax * cos + az * sin, right = az * cos - ax * sin
  const ex = shape.bx - shape.ax, ez = shape.bz - shape.az
  if (!ex && !ez) return probePoint(ahead, right, shape.radius, out)
  // The distance to a rectangle is convex along a line, so a ternary search finds its minimum.
  const alongAhead = ex * cos + ez * sin, alongRight = ez * cos - ex * sin
  let low = 0, high = 1
  for (let i = 0; i < 30; i++) {
    const a = low + (high - low) / 3, b = high - (high - low) / 3
    if (probePoint(ahead + a * alongAhead, right + a * alongRight, 0, out) <= probePoint(ahead + b * alongAhead, right + b * alongRight, 0, out)) high = b
    else low = a
  }
  const t = (low + high) / 2
  return probePoint(ahead + t * alongAhead, right + t * alongRight, shape.radius, out)
}

// What the driving model has to offer. The rest of the motion stays out of reach.
export type Body = CrashState & {
  point: [number, number]
  heading: number; sideslip: number; yawRate: number
  speed: number; forwardSpeed: number; vx: number; vz: number
  bodyY: number; pitchRate: number; rollRate: number; grip: number
}

const near: Obstacle[] = []
const seen: Probe = { gap: 0, ahead: 0, right: 0, normalAhead: 0, normalRight: 0 }
const best: Probe = { ...seen }

// The first moment, 0 to 1, at which the car touches the shape while it moves and turns, or 2 when it does not.
// Each step advances by the time the gap needs to close at the highest speed of any point of the car, so nothing can be skipped.
export function sweep(x: number, z: number, heading: number, dx: number, dz: number, turn: number, shape: Shape, out: Probe, vx = 0, vz = 0) {
  const fastest = Math.hypot(dx - vx, dz - vz) + Math.abs(turn) * reach
  let t = 0
  for (let i = 0; i < 64; i++) {
    const angle = heading + turn * t
    const gap = probe(x + dx * t, z + dz * t, angle, shape, out, vx * t, vz * t)
    if (gap > (fastest + slop) * (1 - t)) return 2
    if (gap > slop) {
      t += Math.max(gap - slop / 2, slop / 2) / fastest
      if (t > 1) return 2
      continue
    }
    // Touching. It only counts while the two still approach each other.
    const cos = Math.cos(angle), sin = Math.sin(angle)
    const nx = out.normalAhead * cos - out.normalRight * sin, nz = out.normalAhead * sin + out.normalRight * cos
    const rx = out.ahead * cos - out.right * sin, rz = out.ahead * sin + out.right * cos
    const approach = (dx - vx - turn * rz) * nx + (dz - vz + turn * rx) * nz
    if (approach > 1e-9 || gap < -slop) return t
    t += 1 / 32
    if (t > 1) return 2
  }
  // Creeping along at almost no distance. That is a touch.
  return out.gap < .02 ? Math.min(1, t) : 2
}

// Give the car a new velocity. The driving model keeps a speed and an angle, and runs backwards on a negative forward speed.
// `away` is the way ahead or back that leaves the obstacle.
function setVelocity(car: Body, vx: number, vz: number, limit: number, away: number) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const ahead = vx * cos + vz * sin, right = vz * cos - vx * sin
  let sign = ahead < 0 ? -1 : 1
  let speed = Math.min(limit, Math.hypot(ahead, right))
  let slip = Math.atan2(sign * right, sign * ahead)
  if (Math.abs(slip) > widestSlip) {
    // Almost straight sideways. The driving model has to lean one way, and it must not lean into the obstacle.
    if (Math.abs(away) > .1) sign = Math.sign(away)
    slip = Math.atan2(sign * right, sign * ahead)
    speed *= Math.cos(Math.abs(slip) - widestSlip)
    slip = Math.sign(slip) * widestSlip
  }
  if (speed < .01) speed = slip = 0
  car.speed = speed
  car.sideslip = slip
  car.forwardSpeed = sign * speed * Math.cos(slip)
  car.vx = sign * speed * Math.cos(car.heading + slip)
  car.vz = sign * speed * Math.sin(car.heading + slip)
}

function strike(car: Body, obstacle: Obstacle, at: Probe) {
  const { ahead, right, normalAhead, normalRight } = at
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  // From the obstacle to the car.
  const nx = normalRight * sin - normalAhead * cos, nz = -normalAhead * sin - normalRight * cos
  const rx = ahead * cos - right * sin, rz = ahead * sin + right * cos
  const vx = car.vx - car.yawRate * rz, vz = car.vz + car.yawRate * rx
  const normal = vx * nx + vz * nz, closing = Math.max(0, -normal)
  const slideX = vx - normal * nx, slideZ = vz - normal * nz, sliding = Math.hypot(slideX, slideZ)
  const kind: Kind = kinds[obstacle.kind]
  const tier = crashTier(closing)

  const again = car.touching === obstacle.id && car.touchAge < separate && tier === 'scrape'
  car.touching = obstacle.id
  car.touchAge = 0
  if (again) {
    const contact = car.contacts[car.contacts.length - 1]
    contact.toAhead = ahead
    contact.toRight = right
    contact.sliding = sliding
  } else {
    const plan = (kind.outcomes as readonly Outcome[]).find(({ bit }) => bit === car.crashPlan)
    const drawn = drawOutcome(car, obstacle.kind, closing)
    const seed = (nextRandom(car) * 4294967296) >>> 0
    car.crashPlan = 0
    const bottom = obstacle.base + obstacle.bottom - car.bodyY, top = obstacle.base + obstacle.top - car.bodyY
    // The obstacle passes the car in the opposite direction to the car's own.
    const pace = sliding || 1
    car.contacts.push({
      serial: ++car.contactCount, obstacle: obstacle.id, kind: obstacle.kind,
      ahead, right, toAhead: ahead, toRight: right, zone: zoneAt(ahead, right), band: heightBand(bottom, top), bottom, top,
      closing, sliding, incidence: sliding / (Math.hypot(sliding, closing) || 1),
      slideAhead: -(slideX * cos + slideZ * sin) / pace, slideRight: -(slideZ * cos - slideX * sin) / pace,
      normalAhead, normalRight, tier, outcome: (plan ?? drawn).bit, seed,
    })
    if (car.contacts.length > longestList) car.contacts.shift()
  }

  const before = car.speed
  const lever = rx * nz - rz * nx
  // A gentle push does not bounce, or a car at rest against a stone would tremble.
  const bounce = closing > .6 ? kind.restitution : 0
  const impulse = (1 + bounce) * closing / (1 / hatchMass + lever ** 2 / (hatchMass * gyration))
  const rub = sliding > 0 ? Math.min(friction * impulse / hatchMass, sliding) / sliding : 0
  car.yawRate = Math.max(-fastestTurn, Math.min(fastestTurn, car.yawRate + impulse * lever / (hatchMass * gyration)))
  setVelocity(car, car.vx + impulse * nx / hatchMass - rub * slideX, car.vz + impulse * nz / hatchMass - rub * slideZ, before, -normalAhead)
  if (closing > 1 && !again) jolt(car, normalAhead, normalRight, impulse / hatchMass)
}

// The body nods towards what it hit and the tyres lose their hold for a moment.
function jolt(car: Body, normalAhead: number, normalRight: number, change: number) {
  car.pitchRate -= normalAhead * Math.min(1.1, .11 * change)
  car.rollRate -= normalRight * Math.min(1.1, .11 * change)
  car.grip = Math.min(car.grip, 1 - .75 * Math.min(1, change / 8))
}

// Move the car through one tick of its own motion, from `x`, `z` and `from` to where the driving model wants it.
export function collide(car: Body, x: number, z: number, from: number, dt: number) {
  car.touchAge += dt
  let dx = car.point[0] - x, dz = car.point[1] - z, turn = car.heading - from
  near.length = 0
  const margin = reach + Math.hypot(dx, dz) + .1
  car.obstacles.near(x, z, margin, near)
  if (!near.length) return
  let heading = from, left = 1, touched = false
  // The world keeps the direction of travel while the heading changes under it.
  const face = (angle: number) => {
    car.sideslip += car.heading - angle
    car.heading = angle
  }
  for (let pass = 0; pass < 4 && left > 0; pass++) {
    let first = 2, struck: Obstacle | undefined
    for (const obstacle of near) {
      const low = obstacle.base + obstacle.bottom - car.bodyY, high = obstacle.base + obstacle.top - car.bodyY
      if (high < footprint.bottom || low > footprint.top) continue
      const t = sweep(x, z, heading, dx, dz, turn, obstacle, seen)
      if (t >= first) continue
      first = t
      struck = obstacle
      Object.assign(best, seen)
    }
    if (!struck) {
      x += dx
      z += dz
      heading += turn
      break
    }
    touched = true
    heading += turn * first
    // Push the car out along the normal, so that it starts the next tick clear of the obstacle.
    const cos = Math.cos(heading), sin = Math.sin(heading), out = Math.max(0, slop - best.gap)
    x += dx * first - out * (best.normalAhead * cos - best.normalRight * sin)
    z += dz * first - out * (best.normalAhead * sin + best.normalRight * cos)
    face(heading)
    strike(car, struck, best)
    left *= 1 - first
    dx = car.vx * dt * left
    dz = car.vz * dt * left
    turn = car.yawRate * dt * left
  }
  if (!touched) return
  face(heading)
  car.point = [x, z]
  car.forwardSpeed = Math.sign(car.forwardSpeed) * car.speed * Math.cos(car.sideslip)
}
