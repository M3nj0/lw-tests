// What the car hits, where on the car, how hard, and what that does to both. Part of the simulation:
// it runs on the 120 Hz tick, reads no clock and no Math.random, and knows nothing about three.js.
import { detail, scramble } from './random.ts'
import { shake } from './suspension.ts'

// Changing the generator, a threshold, a weight or the draw order changes what a recorded drive does and needs a new id.
export const generator = 'srb-crash-1'

export type CrashTier = 'tap' | 'scrape' | 'hit' | 'crash' | 'wreck'
export const tiers: readonly CrashTier[] = ['tap', 'scrape', 'hit', 'crash', 'wreck']
export type Zone = 'front' | 'front-left' | 'front-right' | 'left' | 'right' | 'rear-left' | 'rear-right' | 'rear'
export const zones: readonly Zone[] = ['front-left', 'front', 'front-right', 'left', 'right', 'rear-left', 'rear', 'rear-right']
export type HeightBand = 'under' | 'bumper' | 'body' | 'above'

// The outline of the hatch seen from above, and the heights between which it can touch something.
export const footprint = { length: 2.05, width: .91, bottom: .18, top: 1.5 } // half length and half width

const hatchMass = 1000
// The square of the radius of gyration about the vertical axis.
export const gyration = (footprint.length ** 2 + footprint.width ** 2) / 3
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

// hold: stays put. lean: stays, but crooked. tear: comes out and tumbles away. launch: goes high and lands on the road ahead.
// overhead: goes over the roof and lands behind. nudge: something loose gets knocked along.
export type OutcomeId = 'hold' | 'lean' | 'tear' | 'launch' | 'overhead' | 'nudge'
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
  bollard: {
    mass: 150, restitution: .2, outcomes: [
      outcome(0, 'hold', 0, 20), outcome(1, 'lean', 20, 40), outcome(2, 'tear', 40, Infinity, 8),
      outcome(3, 'launch', 120, Infinity, 1, true), outcome(4, 'overhead', 120, Infinity, 1, true),
    ],
  },
  // A bollard that has left the ground.
  looseBollard: { mass: 150, restitution: .35, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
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

// An obstacle that was knocked out of the ground, in flight, rolling or at rest. It keeps the id of the obstacle.
// Its collider lies across its way, as a round shaft does when it rolls.
export type Loose = Obstacle & {
  x: number; y: number; z: number         // its centre
  px: number; py: number; pz: number      // one tick earlier
  vx: number; vy: number; vz: number
  half: number                            // half its length
  spin: number                            // rad/s, end over end
  age: number
  ghost: number                           // seconds during which the car cannot touch it again
  bounces: number; thud: number           // how often it struck the ground, and how fast the last time, in m/s
  knocks: number; clout: number           // how often it struck another obstacle, and how fast the last time, in m/s
  rolling: boolean; resting: boolean
  // A rare flight aims at a spot that keeps its distance from the car until shortly before it lands.
  flight: number; aimAhead: number; aimRight: number; aimHeading: number
}

export type Leaning = { id: number; angle: number; heading: number } // radians from upright, and the way it leans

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
  gone: number[]                          // ids of the obstacles that no longer stand in their place
  leaning: Leaning[]
  loose: Loose[]
  touching: number                        // obstacle touched last
  touchAge: number                        // seconds since then
}

const nothing = createObstacles()

export function createCrashState(seed: number, obstacles: Obstacles = nothing): CrashState {
  // The same drive seed must not give the crashes the numbers of another generator.
  return { obstacles, crashRng: (seed ^ 0x5C7A54ED) >>> 0, crashPlan: 0, contacts: [], contactCount: 0, gone: [], leaning: [], loose: [], touching: 0, touchAge: Infinity }
}

// km/h. A touch that closes slower than this is a tap. It knocks and rocks, and it marks neither the car nor the obstacle.
export const tapSpeed = 6
// km/h along the bodywork. A faster brush scratches, however softly it presses.
export const tapSlide = 15

export function crashTier(closing: number, sliding = 0): CrashTier {
  const kmh = closing * 3.6
  if (kmh < tapSpeed && sliding * 3.6 < tapSlide) return 'tap'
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
  ground(x: number, z: number): number
  bodyY: number; pitch: number; roll: number; grip: number
  shovePitch: number; shoveRoll: number; shoveUp: number; sway: number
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

// Height of the plane of the wheels under a point of the car.
function floorAt(car: Body, ahead: number, right: number) {
  return car.bodyY + Math.tan(car.pitch) * ahead + Math.tan(car.roll) * right
}

// Give the car a new velocity. The driving model keeps a speed and an angle, and runs backwards on a negative forward speed.
// `away` is the way ahead or back that leaves the obstacle.
export function setVelocity(car: Body, vx: number, vz: number, limit: number, away: number) {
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

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const radians = Math.PI / 180
const gravity = 9.81
const missing = -50

// Tear an obstacle out of the ground. `along` is the way out of the car, `closing` how hard it was pushed.
function uproot(car: Body, obstacle: Obstacle, contact: Contact, id: OutcomeId, alongX: number, alongZ: number, slideX: number, slideZ: number) {
  const { closing, seed, right, normalAhead } = contact
  const chance = (slot: number) => detail(seed, 0, slot)
  const half = (obstacle.top - obstacle.bottom) / 2, radius = obstacle.radius * .87
  const x = (obstacle.ax + obstacle.bx) / 2, z = (obstacle.az + obstacle.bz) / 2, y = obstacle.base + obstacle.bottom + half
  // It flies out to the side on which it was hit, clear of the car.
  const side = Math.abs(right) > .2 ? Math.sign(right) : chance(0) < .5 ? -1 : 1
  const wide = Math.abs(normalAhead) > .7 ? side * (2.6 + .08 * closing) * (.75 + .5 * chance(1)) : 0
  const pace = closing * (1.02 + .2 * chance(2))
  const body: Loose = {
    ...obstacle, kind: 'looseBollard', radius, bottom: 0, top: 2 * radius + .05, half,
    x, y, z, px: x, py: y, pz: z,
    vx: alongX * pace + .25 * slideX - wide * Math.sin(car.heading), vz: alongZ * pace + .25 * slideZ + wide * Math.cos(car.heading),
    vy: (2.8 + .13 * closing) * (.85 + .3 * chance(3)),
    spin: (4 + .3 * closing) * (.8 + .4 * chance(4)),
    age: 0, ghost: .35, bounces: 0, thud: 0, knocks: 0, clout: 0, rolling: false, resting: false,
    flight: 0, aimAhead: 0, aimRight: 0, aimHeading: car.heading + car.sideslip + (car.forwardSpeed < 0 ? Math.PI : 0),
  }
  if (id === 'launch') {
    body.flight = 2.4 + .3 * chance(5)
    body.aimAhead = 10 + 3 * chance(6)
    body.aimRight = side * (1.5 + .7 * chance(7))
    body.spin = 9 + 4 * chance(4)
  } else if (id === 'overhead') {
    body.flight = 1.8 + .2 * chance(5)
    body.aimAhead = -4 - .6 * chance(6)
    body.aimRight = side * .9 * chance(7)
    body.spin = 7 + 4 * chance(4)
  }
  if (body.flight) body.vy = gravity * body.flight / 2
  place(body)
  car.gone.push(obstacle.id)
  car.loose.push(body)
}

// Lay the collider across the way it moves.
function place(body: Loose) {
  const { x, y, z, vx, vz, half, radius } = body
  const pace = Math.hypot(vx, vz)
  body.base = y - radius
  if (pace < .3 && body.ax !== body.bx) {
    // Too slow to turn. Carry the old direction along.
    const mx = x - (body.ax + body.bx) / 2, mz = z - (body.az + body.bz) / 2
    body.ax += mx
    body.bx += mx
    body.az += mz
    body.bz += mz
    return
  }
  const arm = half - radius, ex = pace ? -vz / pace * arm : arm, ez = pace ? vx / pace * arm : 0
  body.ax = x - ex
  body.az = z - ez
  body.bx = x + ex
  body.bz = z + ez
}

type Gap = { gap: number; x: number; z: number } // metres between two shapes, and the unit vector from the second to the first

// The point of a segment nearest to a point, as the gap between both.
function nearer(px: number, pz: number, shape: Shape, sign: number, out: Gap) {
  const dx = shape.bx - shape.ax, dz = shape.bz - shape.az
  const t = clamp(((px - shape.ax) * dx + (pz - shape.az) * dz) / (dx * dx + dz * dz || 1))
  const x = px - shape.ax - t * dx, z = pz - shape.az - t * dz, distance = Math.hypot(x, z)
  if (distance >= out.gap) return
  out.gap = distance
  out.x = sign * x / (distance || 1)
  out.z = sign * z / (distance || 1)
}

export function gapBetween(a: Shape, b: Shape, out: Gap) {
  const side = (s: Shape, x: number, z: number) => (s.bx - s.ax) * (z - s.az) - (s.bz - s.az) * (x - s.ax)
  if (side(a, b.ax, b.az) * side(a, b.bx, b.bz) < 0 && side(b, a.ax, a.az) * side(b, a.bx, a.bz) < 0) {
    // They cross. Leave the way the centres lie.
    const x = (a.ax + a.bx - b.ax - b.bx) / 2, z = (a.az + a.bz - b.az - b.bz) / 2, distance = Math.hypot(x, z)
    out.gap = -a.radius - b.radius
    out.x = distance ? x / distance : 1
    out.z = distance ? z / distance : 0
    return out
  }
  out.gap = Infinity
  nearer(a.ax, a.az, b, 1, out)
  nearer(a.bx, a.bz, b, 1, out)
  nearer(b.ax, b.az, a, -1, out)
  nearer(b.bx, b.bz, a, -1, out)
  out.gap -= a.radius + b.radius
  return out
}

const around: Obstacle[] = []
const between: Gap = { gap: 0, x: 0, z: 0 }
// Granite against granite gives back a third, and the scrape takes some of the rest.
const ring = .35, scour = .85

// Whether a loose body is as high as an obstacle. A tumbling one reaches further up and down than a rolling one.
function level(body: Loose, bottom: number, top: number) {
  const tall = body.rolling ? body.radius : .7 * body.half
  return body.y - tall < top && body.y + tall > bottom
}

// Stop a loose body at what stands or lies in its way. It moves up to half a metre in a tick, so the way is walked in short steps.
function block(car: Pick<Body, 'loose' | 'obstacles' | 'gone'>, body: Loose) {
  const wayX = body.x - body.px, wayZ = body.z - body.pz, way = Math.hypot(wayX, wayZ)
  around.length = 0
  car.obstacles.near(body.x, body.z, body.half + way + .3, around)
  for (const other of car.loose) if (other !== body && Math.hypot(other.x - body.x, other.z - body.z) < 1.5 + way) around.push(other)
  if (!around.length) return
  const steps = Math.max(1, Math.ceil(way / .12))
  for (let i = 1; i <= steps; i++) {
    body.x = body.px + wayX * i / steps
    body.z = body.pz + wayZ * i / steps
    place(body)
    for (const obstacle of around) {
      const other = 'spin' in obstacle ? obstacle as Loose : undefined
      if (!other && car.gone.includes(obstacle.id)) continue
      if (!level(body, obstacle.base + obstacle.bottom, obstacle.base + obstacle.top) || gapBetween(body, obstacle, between).gap >= 0) continue
      const { gap, x, z } = between
      const vx = body.vx - (other?.vx ?? 0), vz = body.vz - (other?.vz ?? 0), closing = -(vx * x + vz * z)
      body.x -= gap * x
      body.z -= gap * z
      if (closing > 0) {
        // Two loose ones share the blow. What stands in the ground gives nothing.
        const push = (1 + ring) * closing * (other ? .5 : 1), slide = other ? 1 : scour
        body.vx = slide * (body.vx + closing * x) + (push - closing) * x
        body.vz = slide * (body.vz + closing * z) + (push - closing) * z
        body.spin *= .6
        body.flight = 0
        if (closing > .4) {
          body.knocks++
          body.clout = closing
          if (other) {
            other.vx -= push * x
            other.vz -= push * z
            other.flight = 0
            other.resting = false
          }
        }
      }
      place(body)
      return
    }
  }
}

// Move everything that is loose through one tick. At rest it costs nothing.
export function stepLoose(car: Pick<Body, 'loose' | 'ground' | 'point' | 'vx' | 'vz' | 'obstacles' | 'gone'>, dt: number) {
  for (const body of car.loose) {
    if (body.ghost > 0) body.ghost -= dt
    body.px = body.x
    body.py = body.y
    body.pz = body.z
    if (body.resting) continue
    body.age += dt
    const rest = body.flight - body.age
    if (rest > .3) {
      const cos = Math.cos(body.aimHeading), sin = Math.sin(body.aimHeading)
      body.vx = (car.point[0] + car.vx * rest + body.aimAhead * cos - body.aimRight * sin - body.x) / rest
      body.vz = (car.point[1] + car.vz * rest + body.aimAhead * sin + body.aimRight * cos - body.z) / rest
    }
    body.vy -= gravity * dt
    body.x += body.vx * dt
    body.y += body.vy * dt
    body.z += body.vz * dt
    block(car, body)
    const height = car.ground(body.x, body.z)
    const floor = (Number.isFinite(height) && height !== missing ? height : body.y - 1) + (body.rolling ? body.radius : 1.35 * body.radius)
    if (body.y <= floor) {
      body.y = floor
      if (body.vy < -1.1) {
        body.thud = -body.vy
        body.bounces++
        body.flight = 0
        body.vy *= -.32
        body.vx *= .7
        body.vz *= .7
        body.spin *= .7
      } else {
        body.vy = 0
        body.rolling = true
        // Granite rolls badly.
        const pace = Math.hypot(body.vx, body.vz), slower = Math.max(0, pace - 5 * dt)
        body.vx *= slower / (pace || 1)
        body.vz *= slower / (pace || 1)
        body.resting = slower < .12
        if (body.resting) body.vx = body.vz = 0
      }
    }
    place(body)
  }
}

function strike(car: Body, obstacle: Obstacle | Loose, at: Probe) {
  const { ahead, right, normalAhead, normalRight } = at
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  // From the obstacle to the car.
  const nx = normalRight * sin - normalAhead * cos, nz = -normalAhead * sin - normalRight * cos
  const rx = ahead * cos - right * sin, rz = ahead * sin + right * cos
  const moving = 'spin' in obstacle ? obstacle : undefined
  const vx = car.vx - car.yawRate * rz - (moving?.vx ?? 0), vz = car.vz + car.yawRate * rx - (moving?.vz ?? 0)
  const normal = vx * nx + vz * nz, closing = Math.max(0, -normal)
  const slideX = vx - normal * nx, slideZ = vz - normal * nz, sliding = Math.hypot(slideX, slideZ)
  const kind: Kind = kinds[obstacle.kind]
  const tier = crashTier(closing, sliding)

  let done: OutcomeId = 'hold', contact: Contact
  const last = car.contacts[car.contacts.length - 1]
  // The same touch goes on. Only a tap that turns into something harder starts anew, or it would leave no mark.
  const again = !moving && car.touching === obstacle.id && car.touchAge < separate && (tier === 'tap' || tier === 'scrape' && last.tier !== 'tap')
  car.touching = obstacle.id
  car.touchAge = 0
  if (again) {
    contact = last
    contact.toAhead = ahead
    contact.toRight = right
    contact.sliding = sliding
  } else {
    const plan = (kind.outcomes as readonly Outcome[]).find(({ bit }) => bit === car.crashPlan)
    // A bollard that already leans gives way sooner.
    const weak = car.leaning.some(({ id }) => id === obstacle.id)
    const drawn = drawOutcome(car, obstacle.kind, weak ? Math.max(closing, Math.min(1.4 * closing, 60 / 3.6)) : closing)
    const seed = (nextRandom(car) * 4294967296) >>> 0
    car.crashPlan = 0
    const lift = obstacle.base - floorAt(car, ahead, right), bottom = lift + obstacle.bottom, top = lift + obstacle.top
    // The obstacle passes the car in the opposite direction to the car's own.
    const pace = sliding || 1
    done = (plan ?? drawn).id
    contact = {
      serial: ++car.contactCount, obstacle: obstacle.id, kind: obstacle.kind,
      ahead, right, toAhead: ahead, toRight: right, zone: zoneAt(ahead, right), band: heightBand(bottom, top), bottom, top,
      closing, sliding, incidence: sliding / (Math.hypot(sliding, closing) || 1),
      slideAhead: -(slideX * cos + slideZ * sin) / pace, slideRight: -(slideZ * cos - slideX * sin) / pace,
      normalAhead, normalRight, tier, outcome: (plan ?? drawn).bit, seed,
    }
    car.contacts.push(contact)
    if (car.contacts.length > longestList) car.contacts.shift()
  }

  const before = car.speed
  const lever = rx * nz - rz * nx
  const gives = done === 'tear' || done === 'launch' || done === 'overhead'
  // A gentle push does not bounce, or a car at rest against a stone would tremble.
  const bounce = closing > .6 && !gives ? kind.restitution : 0
  const loose = gives || moving ? 1 / kind.mass : 0
  // The harder the blow, the sooner the stone leaves the bumper, and the less of its weight the car feels.
  const felt = gives ? .92 - .42 * clamp((closing * 3.6 - 40) / 120) : 1
  const impulse = felt * (1 + bounce) * closing / (1 / hatchMass + lever ** 2 / (hatchMass * gyration) + loose)
  const rub = sliding > 0 ? Math.min(friction * impulse / hatchMass, sliding) / sliding : 0
  // The tyres catch the car within a tenth of a second, so the kick has to be sharp to show.
  const twist = gives ? 2.6 : 1
  car.yawRate = clamp(car.yawRate + twist * impulse * lever / (hatchMass * gyration), -fastestTurn, fastestTurn)
  setVelocity(car, car.vx + impulse * nx / hatchMass - rub * slideX, car.vz + impulse * nz / hatchMass - rub * slideZ, before, -normalAhead)
  if (!again && closing > .25) {
    shake(car, contact, moving ? .4 : 1)
    // The tyres lose their hold for a moment.
    if (closing > 1) car.grip = Math.min(car.grip, 1 - .75 * Math.min(1, impulse / hatchMass / 8))
  }

  if (gives) uproot(car, obstacle, contact, done, -nx, -nz, slideX, slideZ)
  else if (done === 'lean') {
    const bent = car.leaning.find(({ id }) => id === obstacle.id)
    const angle = (8 + 17 * clamp((closing * 3.6 - 20) / 20)) * radians, heading = Math.atan2(-nz, -nx)
    if (bent) Object.assign(bent, { heading, angle: Math.min(25 * radians, bent.angle * .5 + angle) })
    else car.leaning.push({ id: obstacle.id, angle, heading })
  } else if (moving) {
    // Knock it along, a little up and out of the way of the car.
    const push = impulse / kind.mass, side = Math.abs(right) > .1 ? Math.sign(right) : detail(contact.seed, 0, 0) < .5 ? -1 : 1
    const wide = Math.abs(normalAhead) > .7 ? side * Math.min(2.2, .5 + .12 * closing) : 0
    moving.vx -= nx * push + wide * sin
    moving.vz -= nz * push - wide * cos
    moving.vy = Math.max(moving.vy, Math.min(4, .1 * closing))
    moving.spin = 3 + .4 * closing
    moving.ghost = .25
    moving.age = moving.flight = 0
    moving.resting = moving.rolling = false
  }
}

// An obstacle that this very tick has torn out or knocked away.
function struckOut(car: Body, obstacle: Obstacle) {
  return 'spin' in obstacle ? (obstacle as Loose).ghost > 0 : car.gone.length > 0 && car.gone.includes(obstacle.id)
}

// Move the car through one tick of its own motion, from `x`, `z` and `from` to where the driving model wants it.
export function collide(car: Body, x: number, z: number, from: number, dt: number) {
  car.touchAge += dt
  let dx = car.point[0] - x, dz = car.point[1] - z, turn = car.heading - from
  near.length = 0
  const margin = reach + Math.hypot(dx, dz) + .1
  car.obstacles.near(x, z, margin, near)
  for (const body of car.loose) if (body.ghost <= 0 && Math.hypot(body.x - x, body.z - z) < margin + 1) near.push(body)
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
      if (struckOut(car, obstacle)) continue
      const moving = 'spin' in obstacle ? obstacle as Loose : undefined
      const t = sweep(x, z, heading, dx, dz, turn, obstacle, seen, (moving?.vx ?? 0) * dt * left, (moving?.vz ?? 0) * dt * left)
      if (t >= first) continue
      const lift = obstacle.base - floorAt(car, seen.ahead, seen.right)
      if (lift + obstacle.top < footprint.bottom || lift + obstacle.bottom > footprint.top) continue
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
