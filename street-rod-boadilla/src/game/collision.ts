// What the car hits, where on the car, how hard, and what that does to both. Part of the simulation:
// it runs on the 120 Hz tick, reads no clock and no Math.random, and knows nothing about three.js.
import { calmTilt, perform, push, rearUp, setRates, steadiness, tiltOf, stepFlight, takeOff, toCar, toWay, toWorld, yieldAt, centre, type Place, type Stunt, type Vehicle } from './chassis.ts'
import { carPhysics } from './car-physics.ts'
import { detail, scramble } from './random.ts'
import { fallOf, isRod, overlap, placeRod, reboundRod, stepRod, type LooseRod, type Ride, type Rod } from './rods.ts'
import { shake } from './suspension.ts'

// Changing the generator, a threshold, a weight or the draw order changes what a recorded drive does and needs a new id.
export const generator = 'srb-crash-1'

export type CrashTier = 'tap' | 'scrape' | 'hit' | 'crash' | 'wreck'
export const tiers: readonly CrashTier[] = ['tap', 'scrape', 'hit', 'crash', 'wreck']
export type Side = 'front' | 'front-left' | 'front-right' | 'left' | 'right' | 'rear-left' | 'rear-right' | 'rear'
// From the air it can also come down on something, or scrape along it upside down.
export type Zone = Side | 'floor' | 'roof'
export const zones: readonly Side[] = ['front-left', 'front', 'front-right', 'left', 'right', 'rear-left', 'rear', 'rear-right']
export type HeightBand = 'under' | 'bumper' | 'body' | 'above'

// The outline of the hatch seen from above, and the heights between which it can touch something.
export const footprint = { length: 2.05, width: .91, bottom: .18, top: 1.5 } // half length and half width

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
// Of a wall: scuff: paint on it. chip: the plaster comes off. crack: it cracks and sheds rubble. breach: a hole.
// cornice: a hole, and a piece of the roof edge comes down a moment later. embed: the car stays stuck in the hole.
// Of a low wall: chunk: a piece breaks off. vault: the car goes over it. Of a hedge: flatten: the car goes through and leaves a gap.
// Of a sign: fold: flat on the ground at its foot. shear: the plate comes off and flies on. hook: the pole hangs on to the car for a while.
// Of a lamp: drop: the pole stands, and the lantern comes down on the car.
export type OutcomeId = 'drop' | 'strip' | 'break' | 'limb' | 'snap' | 'carry' | 'fold' | 'shear' | 'hook' | 'hold' | 'lean' | 'tear' | 'launch' | 'overhead' | 'nudge' | 'scuff' | 'chip' | 'crack' | 'breach' | 'cornice' | 'embed'
  | 'chunk' | 'vault' | 'flatten'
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
  torn?: number                           // kg that the car still has to push away once it has come out, instead of `mass`
  restitution: number                     // of the car against it while it holds
  solid?: boolean                         // it never moves, and the body crumples on it
  post?: boolean                          // it is thin and upright, so the car turns about it and does not lie flat against it
  glance?: number                         // radians by which a corner of the car folds back round it, if more than round a trunk
  friction?: number                       // along it, as a share of the push into it
  soft?: number                           // the share of its speed that the car loses to each piece as it goes through
  jolt?: number                           // how much of a blow rocks the car when it comes out, 1 if left out
  bends?: readonly [number, number]       // degrees by which it leans after the mildest and the hardest blow that it stands
  yields?: number                         // m/s that a car may press on it, over time, before it folds
  falls?: { kind: string; foot: number; head: number; whirl?: number } // what it becomes on the ground, how thick its ends are there, and how briskly it turns over
  heft?: number                           // how much of a blow the bodywork feels, 1 if left out
  lift: number                            // how much of a blow throws the car up as it comes out of the ground, 1 for a bollard under the nose
  outcomes: readonly Outcome[]
}

// km/h. A touch that closes slower than this is a tap. It knocks and rocks, and it marks neither the car nor the obstacle.
export const tapSpeed = 6
// km/h along the bodywork. A faster brush scratches, however softly it presses.
export const tapSlide = 15

const outcome = (index: number, id: OutcomeId, from: number, to: number, weight = 1, rare = false): Outcome =>
  ({ id, index, bit: 1 << index, from, to, weight, rare })

// One row for each kind of thing. A new kind is a new row and its shows.
export const kinds = {
  bollard: {
    mass: 150, restitution: .2, heft: .8, lift: 1, outcomes: [
      outcome(0, 'hold', 0, 20), outcome(1, 'lean', 20, 40), outcome(2, 'tear', 40, Infinity, 8),
      outcome(3, 'launch', 120, Infinity, 1, true), outcome(4, 'overhead', 120, Infinity, 1, true),
    ],
  },
  // A bollard that has left the ground.
  looseBollard: { mass: 150, restitution: .35, heft: .55, lift: .5, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Houses and anything as high as the car.
  wall: {
    mass: Infinity, restitution: .1, solid: true, friction: .35, lift: 0, outcomes: [
      outcome(0, 'scuff', 0, 20), outcome(1, 'chip', 20, 60), outcome(2, 'crack', 60, 120), outcome(3, 'breach', 120, Infinity, 8), outcome(4, 'cornice', 120, Infinity, 1, true), outcome(5, 'embed', 120, Infinity, 1, true),
    ],
  },
  // A piece that came down from one.
  masonry: { mass: 90, restitution: .2, heft: .6, lift: .2, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Low walls. They reach the bumper and the wings, not the glass.
  parapet: {
    mass: Infinity, restitution: .1, solid: true, friction: .35, lift: 0, outcomes: [
      outcome(0, 'scuff', 0, 20), outcome(1, 'chip', 20, 60), outcome(2, 'chunk', 60, Infinity, 8), outcome(3, 'vault', 120, Infinity, 1, true),
    ],
  },
  // The timber of the footbridge.
  railing: { mass: Infinity, restitution: .1, solid: true, friction: .35, lift: 0, outcomes: [outcome(0, 'hold', 0, Infinity)] },
  // Steel tubes with a plate.
  sign: {
    mass: 40, restitution: .05, heft: .5, jolt: .3, lift: 0, bends: [9, 36], yields: 2, falls: { kind: 'fallenSign', foot: .035, head: .06 }, outcomes: [
      outcome(0, 'hold', 0, tapSpeed), outcome(1, 'lean', tapSpeed, 20), outcome(2, 'tear', 20, Infinity, 5), outcome(3, 'fold', 20, Infinity, 4),
      outcome(4, 'shear', 60, Infinity, 1, true), outcome(5, 'hook', 40, Infinity, 1, true),
    ],
  },
  // On the ground, too low for the bumper, and the plate of one on its own.
  fallenSign: { mass: 14, restitution: .1, heft: .2, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  plate: { mass: 4, restitution: .1, heft: .2, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // Cast iron, and the tall steel poles of the roads.
  lamppost: {
    mass: Infinity, torn: 320, restitution: .1, solid: true, post: true, glance: 1.32, friction: .2, jolt: .7, lift: 0, bends: [2.5, 9], falls: { kind: 'fallenPole', foot: .13, head: .19, whirl: .4 },
    outcomes: [outcome(0, 'hold', 0, 20), outcome(1, 'lean', 20, 80), outcome(2, 'tear', 80, Infinity, 9), outcome(3, 'drop', 80, Infinity, 1, true)],
  },
  tallLamp: {
    mass: Infinity, torn: 260, restitution: .1, solid: true, post: true, glance: 1.32, friction: .2, jolt: .7, lift: 0, bends: [3, 11], falls: { kind: 'fallenPole', foot: .12, head: .14, whirl: .36 },
    outcomes: [outcome(0, 'hold', 0, 20), outcome(1, 'lean', 20, 80), outcome(2, 'tear', 80, Infinity, 9), outcome(3, 'drop', 80, Infinity, 1, true)],
  },
  // One on the ground, and a lantern that came down on its own.
  fallenPole: { mass: 170, restitution: .2, heft: .5, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  lantern: { mass: 28, restitution: .2, heft: .6, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  // The pole of a flag, and the block that it stands on.
  mast: { mass: Infinity, restitution: .1, solid: true, post: true, friction: .25, lift: 0, outcomes: [outcome(0, 'hold', 0, Infinity)] },
  plinth: { mass: Infinity, restitution: .1, solid: true, post: true, friction: .35, lift: 0, outcomes: [outcome(0, 'hold', 0, Infinity)] },
  // Of a grown tree: strip: the bark comes off. break: a branch comes down beside the car as well. limb: a big one comes down on it.
  tree: {
    mass: Infinity, restitution: .08, solid: true, post: true, friction: .3, lift: 0,
    outcomes: [outcome(0, 'hold', 0, 20), outcome(1, 'strip', 20, 60), outcome(2, 'break', 60, Infinity, 7), outcome(3, 'limb', 120, Infinity, 1, true)],
  },
  // snap: the trunk breaks and leaves a stump. carry: it stays on the bonnet for a while.
  youngTree: {
    mass: Infinity, torn: 190, restitution: .08, solid: true, post: true, glance: 1.2, friction: .3, jolt: .7, lift: 0, bends: [5, 17], falls: { kind: 'fallenTree', foot: .14, head: .3, whirl: .42 }, outcomes: [
      outcome(0, 'hold', 0, tapSpeed), outcome(1, 'lean', tapSpeed, 50), outcome(2, 'tear', 50, Infinity, 5), outcome(3, 'snap', 50, Infinity, 4), outcome(4, 'carry', 100, Infinity, 1, true),
    ],
  },
  // One on the ground, and a branch.
  fallenTree: { mass: 110, restitution: .1, heft: .4, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  branch: { mass: 30, restitution: .1, heft: .4, lift: 0, outcomes: [outcome(0, 'nudge', 0, Infinity)] },
  hedge: { mass: Infinity, restitution: 0, soft: .05, lift: 0, outcomes: [outcome(0, 'flatten', 0, Infinity)] },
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
  eaves?: number                          // metres above that ground of the edge of the roof, from which a piece can fall
  run?: number                            // the wall that it is a piece of, from `run()`
  crown?: number                          // half the width of the top of a tree
}
export type Obstacle = Shape & { id: number; run: number; kind: KindId; base: number; bottom: number; top: number; eaves?: number; crown?: number }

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
  // A piece of a house waits up there while its age is below 0, and strikes the car at most once.
  drop?: boolean
  rod?: Rod                               // of something long, which falls and lies its own way
  // What stands in the ground and stopped it last, and the unit vector from there to it. 0 once the combos have looked at it.
  met?: number; metX?: number; metZ?: number
  aim?: number                            // the obstacle that the combos let it knock over, which does not stop it
  order?: number                          // that something else than the car knocked it over, and as the how manieth of a row
  judged?: boolean                        // the combos have looked at it
  sure?: boolean                          // it comes down on the car, however far away that is
  perch?: { ahead: number; right: number } // it has come to lie on the roof of the car, there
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
    add({ kind, at: [ax, az], to: [bx, bz] = [ax, az], radius, base, bottom, top, run, eaves, crown }: ObstacleInput) {
      const id = next++, obstacle: Obstacle = { id, run: run ?? id, kind, ax, az, bx, bz, radius, base, bottom, top, eaves, crown }
      all.set(obstacle.id, obstacle)
      covered(obstacle, at => {
        const list = cells.get(at)
        if (list) list.push(obstacle)
        else cells.set(at, [obstacle])
      })
      return obstacle.id
    },
    // A number that ties the pieces of one wall together.
    run() { return next++ },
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

const inTheWay: Obstacle[] = []

// How far one can see from a point to another before a wall gets in the way, 0 to 1. Whatever is lower than the line at that place does not count.
export function lineOfSight(obstacles: Obstacles, clearance = .35) {
  const list = inTheWay
  return (x: number, y: number, z: number, toX: number, toY: number, toZ: number) => {
    const dx = toX - x, dz = toZ - z, long = Math.hypot(dx, dz)
    list.length = 0
    obstacles.near(x + dx / 2, z + dz / 2, long / 2 + 1, list)
    let clear = 1
    for (const { ax, az, bx, bz, base, top, radius, kind } of list) {
      if (kind === 'hedge') continue
      const ex = bx - ax, ez = bz - az, cross = dx * ez - dz * ex
      if (Math.abs(cross) < 1e-6) continue
      const t = ((ax - x) * ez - (az - z) * ex) / cross, u = ((ax - x) * dz - (az - z) * dx) / cross
      const slack = (radius + clearance) / Math.hypot(ex, ez)
      if (t < 0 || u < -slack || u > 1 + slack) continue
      // Stop short of the face, however flat the line meets it.
      const stop = t - (radius + clearance) * Math.hypot(ex, ez) / Math.abs(cross)
      if (stop < clear && base + top > y + (toY - y) * Math.min(1, t)) clear = Math.max(0, stop)
    }
    return clear
  }
}
export type LineOfSight = ReturnType<typeof lineOfSight>

// Everything that a later stage needs to know about one touch. Car space is metres ahead and to the right of the centre.
export type Contact = {
  serial: number                          // 1 for the first contact of the drive
  obstacle: number
  kind: KindId
  ahead: number; right: number            // where it began
  toAhead: number; toRight: number        // where it last touched, once it slid along the car
  up: number                              // how high on the car, in metres above the wheels
  zone: Zone
  band: HeightBand
  bottom: number; top: number             // metres above the wheels that it reaches on the car
  closing: number                         // m/s along the contact normal
  sliding: number                         // m/s along the surface of the car
  incidence: number                       // 0 head-on, 1 glancing
  slideAhead: number; slideRight: number; slideUp: number // unit direction in which the obstacle moves past the car
  normalAhead: number; normalRight: number; normalUp: number // unit vector out of the car, towards the obstacle
  aloft: boolean                          // the car was off its wheels
  tier: CrashTier
  outcome: number                         // bit of the obstacle's outcome
  seed: number                            // every fixed detail of the contact is a hash of it
  // A touch that lasts, in the world: the way out of the obstacle, where on it the car rubs now, and how far it has rubbed along it.
  faceX: number; faceZ: number
  x: number; z: number
  against: number                         // the piece of the wall that it touches now
  rubbed: number
  pressed: number                         // m/s that the obstacle has taken from the car over that way, and a measure of how hard it leans on it
  spanFrom: number; spanTo: number        // the part of the flank, in metres ahead, that has lain against it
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
  touching: number                        // wall or obstacle touched last
  touchAge: number                        // seconds since then
  over: number                            // the wall that it is flying over, 0 for none
  pinned: number                          // seconds for which it has been stuck in a wall, 0 when it is not
  stun: number                            // seconds for which the tyres hardly hold after a hard blow against something solid
}

const nothing = createObstacles()

export function createCrashState(seed: number, obstacles: Obstacles = nothing): CrashState {
  // The same drive seed must not give the crashes the numbers of another generator.
  return { obstacles, crashRng: (seed ^ 0x5C7A54ED) >>> 0, crashPlan: 0, contacts: [], contactCount: 0, gone: [], leaning: [], loose: [], touching: 0, touchAge: Infinity, stun: 0, pinned: 0, over: 0 }
}

export function crashTier(closing: number, sliding = 0): CrashTier {
  const kmh = closing * 3.6
  if (kmh < tapSpeed && sliding * 3.6 < tapSlide) return 'tap'
  return kmh < 20 ? 'scrape' : kmh < 60 ? 'hit' : kmh < 120 ? 'crash' : 'wreck'
}

export function zoneAt(ahead: number, right: number): Side {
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

export function drawOutcome(state: { crashRng: number }, kind: KindId, closing: number, tier?: CrashTier): Outcome {
  // A fast brush is no tap, however softly it presses.
  const kmh = tier === 'scrape' ? Math.max(tapSpeed, closing * 3.6) : closing * 3.6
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
  for (let i = 0; i < 40 && high - low > 1e-7; i++) {
    const a = low + (high - low) / 3, b = high - (high - low) / 3
    if (probePoint(ahead + a * alongAhead, right + a * alongRight, 0, out) <= probePoint(ahead + b * alongAhead, right + b * alongRight, 0, out)) high = b
    else low = a
  }
  const t = (low + high) / 2
  return probePoint(ahead + t * alongAhead, right + t * alongRight, shape.radius, out)
}

// What the driving model has to offer. The rest of the motion stays out of reach.
export type Body = CrashState & Vehicle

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
    body.flight = 2.2 + .2 * chance(5) // high enough for a car that rises too
    body.aimAhead = -4 - .6 * chance(6)
    body.aimRight = side * .9 * chance(7)
    body.spin = 7 + 4 * chance(4)
  }
  if (body.flight) body.vy = gravity * body.flight / 2
  place(body)
  car.gone.push(obstacle.id)
  car.loose.push(body)
}

// Something other than the car knocks an obstacle over the way of the unit vector, at `pace` in m/s. It goes over its foot and lies there,
// as loose as anything that the car tears out. Returns nothing for what is too firm.
export function knockOver(car: Pick<Body, 'gone' | 'leaning' | 'loose'>, obstacle: Obstacle, wayX: number, wayZ: number, pace: number): Loose | undefined {
  const { id, kind, ax, az, base, bottom, top, crown } = obstacle, { falls } = kinds[kind] as Kind, half = (top - bottom) / 2
  if (!falls && kind !== 'bollard' || car.gone.includes(id)) return
  const body: Loose = {
    ...obstacle, kind: falls ? falls.kind as KindId : 'looseBollard', bottom: 0, top: .3, half, x: ax, y: base + bottom + half, z: az, px: ax, py: base + bottom + half, pz: az, vx: 0, vy: 0, vz: 0, spin: 0,
    age: 0, ghost: .35, bounces: 0, thud: 0, knocks: 0, clout: 0, rolling: false, resting: false, flight: 0, aimAhead: 0, aimRight: 0, aimHeading: 0,
  }
  const bent = car.leaning.findIndex(one => one.id === id)
  if (falls) {
    // What leans already goes on that way.
    const { angle, heading } = bent < 0 ? { angle: .06, heading: Math.atan2(wayZ, wayX) } : car.leaning[bent]
    // Its foot stays where it is, so its middle moves with its top.
    body.spin = Math.min(2.6, .9 + .16 * pace) * Math.min(1, 1.6 / half) + .2
    body.vx = half * body.spin * Math.cos(heading)
    body.vz = half * body.spin * Math.sin(heading)
    body.x += half * Math.sin(angle) * Math.cos(heading)
    body.z += half * Math.sin(angle) * Math.sin(heading)
    body.y -= half * (1 - Math.cos(angle))
    body.ghost = Infinity
    if (falls.foot > .1) body.radius = Math.max(.11, body.radius)
    body.rod = { tip: angle, lay: heading, twirl: 0, foot: falls.foot, head: crown ? Math.max(falls.head, .42 * crown) : falls.head, strikes: 0, wait: .3 }
  } else {
    body.radius = .87 * obstacle.radius
    body.top = 2 * body.radius + .05
    body.vx = .42 * pace * wayX
    body.vz = .42 * pace * wayZ
    body.vy = Math.min(3.4, 1.5 + .09 * pace)
    body.spin = 5 + .2 * pace
  }
  if (bent >= 0) car.leaning.splice(bent, 1)
  place(body)
  car.gone.push(id)
  car.loose.push(body)
  return body
}

// Metres of the piece that falls from a house.
const cornice = { half: .85, radius: .22, highest: 6.2 }

// Break a piece off the edge of the roof above the blow. It comes down a moment later.
function crumble(car: Body, { eaves = 0, base, ax, az, bx, bz }: Obstacle, { x, z, faceX, faceZ, seed, serial }: Contact) {
  if (eaves < 2.6) return
  const { half, radius } = cornice, arm = (half - radius) / (Math.hypot(bx - ax, bz - az) || 1), y = base + Math.min(eaves - .1, cornice.highest)
  letFall(car, 'masonry', -serial, { half, radius, x: x + .5 * faceX, y, z: z + .5 * faceZ, acrossX: arm * (bx - ax), acrossZ: arm * (bz - az) }, {
    wait: .6 + .4 * detail(seed, 0, 50), aimAhead: -.7 + 1.1 * detail(seed, 0, 51), aimRight: detail(seed, 0, 52) < .7 ? .5 * detail(seed, 0, 54) : 1.6 + .4 * detail(seed, 0, 54), spin: 1.2 + detail(seed, 0, 53),
  })
}

// Leave something hanging up there that comes down on the car after `wait` seconds.
export function letFall(car: Body, kind: KindId, id: number, { half, radius, x, y, z, acrossX = 0, acrossZ = 0 }: { half: number; radius: number; x: number; y: number; z: number; acrossX?: number; acrossZ?: number },
  { wait, aimAhead, aimRight, spin }: { wait: number; aimAhead: number; aimRight: number; spin: number }) {
  car.loose.push({
    id, run: id, kind, radius, bottom: 0, top: 2 * radius, base: y - radius, half, ax: x - acrossX, az: z - acrossZ, bx: x + acrossX, bz: z + acrossZ,
    x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, spin, age: -wait, ghost: 9, bounces: 0, thud: 0, knocks: 0, clout: 0, rolling: false, resting: false,
    flight: 0, aimAhead, aimRight, aimHeading: 0, drop: true,
  })
}

// The lantern of a lamp that holds comes loose and falls on the car that struck it.
function loseHead(car: Body, { id, ax, az, base, top }: Obstacle, { seed }: Contact) {
  letFall(car, 'lantern', -id, { half: .26, radius: .17, x: ax, y: base + top - .3, z: az },
    { wait: .45 + .35 * detail(seed, 0, 50), aimAhead: .1 + 1.1 * detail(seed, 0, 51), aimRight: .8 * (detail(seed, 0, 52) - .5), spin: 3 + 3 * detail(seed, 0, 53) })
}

// A branch lets go of the tree that the car struck: a big one falls on the car, any other beside it.
function shed(car: Body, { id, ax, az, base, top }: Obstacle, { seed, faceX, faceZ }: Contact, big: boolean) {
  const chance = (slot: number) => detail(seed, 0, slot), half = big ? 1.25 : .8, side = chance(0) < .5 ? -1 : 1
  letFall(car, 'branch', -id, { half, radius: big ? .16 : .11, x: ax + .7 * faceX, y: base + Math.max(3, .5 * top), z: az + .7 * faceZ },
    { wait: .35 + .45 * chance(50), aimAhead: big ? -.2 + 1.2 * chance(51) : .6 + 1.2 * chance(51), aimRight: big ? .7 * (chance(52) - .5) : side * (1.9 + .5 * chance(52)), spin: (big ? 1.6 : 2.6) + 1.5 * chance(53) })
}

// Heights of the bonnet and the roof above the road, and m/s to the side with which a piece slides off them.
const lid = { bonnet: .95, roof: 1.45, off: 1.9 }

// Let the piece go so that it comes down where the car is now, and strike the car with it.
function comeDown(car: Body, body: Loose, dt: number, canStrike: boolean) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  if (body.age <= dt) {
    const fall = Math.sqrt(2 * Math.max(.1, body.y - body.radius - (car.bodyY + 1.2)) / gravity)
    const wx = (car.point[0] + body.aimAhead * cos - body.aimRight * sin - body.x) / fall, wz = (car.point[1] + body.aimAhead * sin + body.aimRight * cos - body.z) / fall
    const slower = body.sure ? 1 : Math.min(1, 4.5 / (Math.hypot(wx, wz) || 1))
    body.vx = wx * slower
    body.vz = wz * slower
  }
  if (!canStrike) return
  if (car.flight.flying) {
    // It meets a car whose tail is still up.
    const { x, y, z } = toCar(car, body.x, body.y, body.z, spot)
    if (Math.abs(x) > footprint.width + .1 || Math.abs(z) > footprint.length || y < box.middle || y - body.radius > lid.roof) return
    const { x: ux, y: uy, z: uz } = toWay(car, 0, 1, 0, way)
    if (uy > .2) return dent(car, body, -z, x, lid.roof, () => push(car, ux * .3, uy * .3, uz * .3, 0, body.vy * .1, 0))
    return
  }
  const ox = body.x - car.point[0], oz = body.z - car.point[1], ahead = ox * cos + oz * sin, right = oz * cos - ox * sin
  if (Math.abs(ahead) > footprint.length || Math.abs(right) > footprint.width + .1) return
  const top = lidAt(ahead)
  if (body.y - body.radius > car.bodyY + Math.tan(car.pitch) * ahead + Math.tan(car.roll) * right + top) return
  dent(car, body, ahead, right, top, closing => {
    // The springs go down under it.
    car.verticalSpeed -= .16 * closing
    car.pitchRate -= .09 * closing * ahead
    car.rollRate -= .16 * closing * right
  })
}

// The piece strikes the roof or the bonnet, and slides off to the side.
function dent(car: Body, body: Loose, ahead: number, right: number, top: number, give: (closing: number) => void) {
  const closing = Math.max(0, car.verticalSpeed - body.vy), side = Math.sign(right) || 1
  record(car, body, {
    ahead, right: clamp(right, -.8, .8), up: top, zone: 'roof', bottom: top, top: top + .2, closing, sliding: 0, slideAhead: 0, slideRight: side, slideUp: 0,
    normalAhead: 0, normalRight: 0, normalUp: 1, aloft: true, tier: crashTier(closing), faceX: 0, faceZ: 0, x: body.x, z: body.z,
  })
  give(closing)
  body.drop = false
  body.ghost = .8
  body.vy = .16 * closing
  body.vx = -side * lid.off * Math.sin(car.heading)
  body.vz = side * lid.off * Math.cos(car.heading)
  body.spin = 5
}

// Throw something long out of its foundation, or hand it to the car to carry.
function fell(car: Body, obstacle: Obstacle, { closing, seed, right, normalAhead }: Contact, id: OutcomeId, alongX: number, alongZ: number) {
  const { falls } = kinds[obstacle.kind] as Kind
  if (!falls) return false
  const chance = (slot: number) => detail(seed, 0, slot), half = (obstacle.top - obstacle.bottom) / 2, side = Math.abs(right) > .2 ? Math.sign(right) : chance(0) < .5 ? -1 : 1, whirl = falls.whirl ?? 1
  car.gone.push(obstacle.id)
  // What stays bent at its foot lies the way it was pushed.
  const bend = (angle: number) => {
    const heading = Math.atan2(alongZ, alongX) + .5 * (chance(1) - .5), bent = car.leaning.find(({ id }) => id === obstacle.id)
    if (bent) Object.assign(bent, { angle, heading })
    else car.leaning.push({ id: obstacle.id, angle, heading })
  }
  if (id === 'fold' || id === 'shear') bend(1.5)
  if (id === 'fold') return true
  const x = obstacle.ax, z = obstacle.az, y = obstacle.base + obstacle.bottom + half
  const loose: Loose = {
    ...obstacle, kind: falls.kind as KindId, bottom: 0, top: .3, half, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, spin: 0,
    age: 0, ghost: Infinity, bounces: 0, thud: 0, knocks: 0, clout: 0, rolling: false, resting: false, flight: 0, aimAhead: 0, aimRight: 0, aimHeading: car.heading + car.sideslip,
  }
  if (id === 'shear') {
    // The plate sails on ahead of the car, where the driver sees it come down.
    Object.assign(loose, { id: -obstacle.id, run: -obstacle.id, kind: 'plate', half: .29, radius: .03, top: .06, y: y + half - .3, flight: 1.7 + .5 * chance(5), aimAhead: 9 + 4 * chance(6), aimRight: side * (1 + 1.4 * chance(7)), spin: 16 })
    loose.py = loose.y
    loose.vy = gravity * loose.flight / 2
    place(loose)
    car.loose.push(loose)
    return true
  }
  const wide = Math.abs(normalAhead) > .7 ? side * (1.7 + .07 * closing) * (.8 + .4 * chance(1)) * (.4 + .6 * whirl) : 0, pace = closing * (.7 + .2 * chance(2))
  // The bumper sweeps its foot away, so the top comes back over the car.
  loose.vx = alongX * pace - wide * Math.sin(car.heading)
  loose.vz = alongZ * pace + wide * Math.cos(car.heading)
  loose.vy = (2.4 + .07 * closing) * (.85 + .3 * chance(3)) * (.3 + .7 * whirl)
  loose.spin = -(3.4 + .2 * closing) * (.8 + .4 * chance(4)) * whirl
  loose.rod = { tip: 0, lay: Math.atan2(alongZ, alongX), twirl: side * (1 + 2.5 * chance(5)) * whirl, foot: falls.foot, head: obstacle.crown ? Math.max(falls.head, .42 * obstacle.crown) : falls.head, strikes: 0, wait: .3 }
  if (id === 'hook') {
    // Its foot is caught below the bumper, and the plate drags behind the car.
    const ride: Ride = { seconds: 2.6 + 1.6 * chance(6), ahead: -.75 - half * .97, right: side * (.35 + .2 * chance(7)), up: .19, tip: 1.63, lay: Math.PI - side * .12 }
    loose.rod.ride = ride
  }
  if (id === 'carry') {
    // It lies across the bonnet, and its crown sticks out on one side.
    loose.rod.ride = { seconds: 1.5 + 1.1 * chance(6), ahead: 1.45, right: side * .75, up: 1.1, tip: 1.5, lay: side * Math.PI / 2 }
  }
  // As thick as it takes for a car to notice it on the road.
  if (falls.foot > .1) loose.radius = Math.max(.11, loose.radius)
  placeRod(loose as LooseRod)
  car.loose.push(loose)
  return true
}

// A rod that comes down on the car, or that the car drives into while it still falls.
function comeAcross(car: Body, body: LooseRod) {
  const { rod } = body, { point, flight } = car
  if (rod.wait > 0 || rod.strikes > 3 || Math.hypot(body.x - point[0], body.z - point[1]) > body.half + reach) return
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  const inside = (x: number, y: number, z: number) => {
    if (flight.flying) toCar(car, x, y, z, spot)
    else {
      const dx = x - point[0], dz = z - point[1], ahead = dx * cos + dz * sin, right = dz * cos - dx * sin
      spot.x = right
      spot.y = y - floorAt(car, ahead, right)
      spot.z = -ahead
    }
    return Math.abs(spot.x) < footprint.width && Math.abs(spot.z) < footprint.length && spot.y > .3 && spot.y - body.radius < lidAt(-spot.z)
  }
  const along = overlap(body, inside)
  if (Number.isNaN(along)) return
  const { x, z } = spot, top = lidAt(-z), closing = Math.max(0, fallOf(body, along) + car.verticalSpeed)
  rod.strikes++
  rod.wait = .22
  if (closing < .5) return
  // What drops on to it slides along it, as fast as the car goes under it.
  const past = Math.hypot(car.vx - body.vx, car.vz - body.vz)
  const weight = (kinds[body.kind] as Kind).mass / carPhysics[car.model ?? 'hatch'].collisionMass
  record(car, body, {
    ahead: -z, right: x, up: top, zone: 'roof', bottom: top, top: top + .2, closing, sliding: past, slideAhead: -1, slideRight: 0, slideUp: 0,
    normalAhead: 0, normalRight: 0, normalUp: 1, aloft: true, tier: crashTier(closing, past), faceX: 0, faceZ: 0, x: body.x, z: body.z,
  })
  reboundRod(body, along, closing)
  const blow = closing * weight / (1 + weight)
  if (flight.flying) {
    const { x: ux, y: uy, z: uz } = toWay(car, 0, 1, 0, way)
    push(car, ux * .3, uy * .3, uz * .3, 0, -blow, 0)
  } else {
    car.verticalSpeed -= 1.2 * blow
    car.pitchRate += .5 * blow * z
    car.rollRate -= .8 * blow * x
  }
}

const lidAt = (ahead: number) => ahead > .95 || ahead < -1.6 ? lid.bonnet : lid.roof

// Lay the collider across the way it moves.
function place(body: Loose) {
  if (isRod(body)) return placeRod(body)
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
  if (isRod(body)) return body.base < top && body.base + body.top > bottom
  const tall = body.rolling ? body.radius : .7 * body.half
  return body.y - tall < top && body.y + tall > bottom
}

// What the combos send somewhere, or let fall, does not mind the other loose ones on its way.
const isFalling = ({ aim, order, rod, rolling }: Loose) => Boolean(aim) || order !== undefined && rod !== undefined && !rolling

// Stop a loose body at what stands or lies in its way. It moves up to half a metre in a tick, so the way is walked in short steps.
function block(car: Pick<Body, 'loose' | 'obstacles' | 'gone'>, body: Loose) {
  const wayX = body.x - body.px, wayZ = body.z - body.pz, way = Math.hypot(wayX, wayZ)
  around.length = 0
  car.obstacles.near(body.x, body.z, body.half + way + .3, around)
  if (!isFalling(body)) for (const other of car.loose) if (other !== body && !isFalling(other) && Math.hypot(other.x - body.x, other.z - body.z) < 1.5 + way + (body.rod ? body.half : 0) + (other.rod ? other.half : 0)) around.push(other)
  if (!around.length) return
  const steps = Math.max(1, Math.ceil(way / .12))
  for (let i = 1; i <= steps; i++) {
    body.x = body.px + wayX * i / steps
    body.z = body.pz + wayZ * i / steps
    place(body)
    for (const obstacle of around) {
      const other = 'spin' in obstacle ? obstacle as Loose : undefined
      if (!other && (soft(obstacle) || obstacle.id === body.aim || car.gone.includes(obstacle.id))) continue
      if (!level(body, obstacle.base + obstacle.bottom, obstacle.base + obstacle.top) || gapBetween(body, obstacle, between).gap >= 0) continue
      const { gap, x, z } = between
      if (!other) {
        body.met = obstacle.id
        body.metX = x
        body.metZ = z
      }
      const vx = body.vx - (other?.vx ?? 0), vz = body.vz - (other?.vz ?? 0), closing = -(vx * x + vz * z)
      body.x -= gap * x
      body.z -= gap * z
      if (closing > 0) {
        // Two loose ones share the blow. What stands in the ground gives nothing.
        const push = (1 + ring) * closing * (other ? .5 : 1), slide = other ? 1 : scour
        body.vx = slide * (body.vx + closing * x) + (push - closing) * x
        body.vz = slide * (body.vz + closing * z) + (push - closing) * z
        if (!body.rod) body.spin *= .6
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

// It goes where the roof goes, until the car lies on it.
function ride(car: Body, body: Loose, { ahead, right }: { ahead: number; right: number }) {
  if (toWay(car, 0, 1, 0, way).y < .5) {
    body.perch = undefined
    body.ghost = .5
    body.resting = false
    return
  }
  Object.assign(body, toWorld(car, right, lid.roof + body.radius, -ahead, spot))
  place(body)
}

// Move everything that is loose through one tick. At rest it costs nothing.
export function stepLoose(car: Pick<Body, 'loose' | 'ground' | 'point' | 'vx' | 'vz' | 'obstacles' | 'gone'> & { collisionGrace?: number }, dt: number) {
  const canStrike = (car.collisionGrace ?? 0) <= 0
  for (const body of car.loose) {
    if (body.ghost > 0) body.ghost -= dt
    body.px = body.x
    body.py = body.y
    body.pz = body.z
    if (body.perch) {
      ride(car as Body, body, body.perch)
      continue
    }
    if (body.resting) continue
    body.age += dt
    if (body.age < 0) continue
    if (isRod(body)) {
      stepRod(car as Body, body, dt, () => block(car, body))
      if (canStrike && !body.rolling && !body.rod.ride) comeAcross(car as Body, body)
      continue
    }
    if (body.drop) comeDown(car as Body, body, dt, canStrike)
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
        if (body.drop) body.ghost = .3
        body.drop = false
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
        const pace = Math.hypot(body.vx, body.vz), slower = Math.max(0, pace - (body.kind === 'looseBollard' ? 5 : 14) * dt)
        body.vx *= slower / (pace || 1)
        body.vz *= slower / (pace || 1)
        body.resting = slower < .12
        if (body.resting) body.vx = body.vz = 0
      }
    }
    place(body)
  }
}

export function outcomeOf({ kind, outcome }: Pick<Contact, 'kind' | 'outcome'>): OutcomeId {
  return (kinds[kind] as Kind).outcomes.find(({ bit }) => bit === outcome)!.id
}

// Whether it leaves its place, so that the car goes on.
export const gave = (id: OutcomeId) => id === 'tear' || id === 'launch' || id === 'overhead' || id === 'fold' || id === 'shear' || id === 'hook' || id === 'snap' || id === 'carry'

// The same touch goes on. Only a tap that turns into something harder starts anew, or it would leave no mark.
// Round a corner of a building begins another wall.
function goesOn({ contacts, touchAge }: Body, tier: CrashTier, faceX: number, faceZ: number) {
  const last = contacts[contacts.length - 1]
  if (!last) return false
  const { solid, post } = kinds[last.kind] as Kind
  if (solid && !post && last.faceX * faceX + last.faceZ * faceZ < .9) return false
  return touchAge < separate && (tier === 'tap' || tier === 'scrape' && last.tier !== 'tap')
}

// Note a new contact and draw what the obstacle does.
function record(car: Body, obstacle: Obstacle, at: Omit<Contact, 'serial' | 'obstacle' | 'kind' | 'toAhead' | 'toRight' | 'band' | 'incidence' | 'outcome' | 'seed' | 'against' | 'rubbed' | 'pressed' | 'spanFrom' | 'spanTo'>) {
  const { closing, sliding, bottom, top, ahead, right, tier } = at
  const plan = (kinds[obstacle.kind].outcomes as readonly Outcome[]).find(({ bit }) => bit === car.crashPlan)
  // A bollard that already leans gives way sooner.
  const weak = car.leaning.some(({ id }) => id === obstacle.id)
  const drawn = drawOutcome(car, obstacle.kind, weak ? Math.max(closing, Math.min(1.4 * closing, 119 / 3.6)) : closing, tier)
  const seed = (nextRandom(car) * 4294967296) >>> 0
  car.crashPlan = 0
  const contact: Contact = {
    ...at, serial: ++car.contactCount, obstacle: obstacle.id, kind: obstacle.kind, toAhead: ahead, toRight: right,
    band: at.zone === 'floor' ? 'under' : at.zone === 'roof' ? 'above' : heightBand(bottom, top),
    incidence: sliding / (Math.hypot(sliding, closing) || 1), outcome: (plan ?? drawn).bit, seed,
    against: obstacle.id, rubbed: 0, pressed: closing, spanFrom: ahead, spanTo: ahead,
  }
  car.contacts.push(contact)
  if (car.contacts.length > longestList) car.contacts.shift()
  return contact
}

// The harder the blow, the sooner the stone leaves the bumper, and the less of its weight the car feels.
const feltShare = (closing: number) => .92 - .42 * clamp((closing * 3.6 - 40) / 120)

// What tears out of the ground under the nose throws it up. In m/s for the whole car: nothing at 40 km/h, 2.4 at 90 and 3.8 at 150.
export function liftOf(closing: number) { return 5.2 * (1 - Math.exp(-Math.max(0, closing - 11) / 23)) }
// A car that already rises takes less from the next one.
const highest = 6.2
const raise = (car: Body, amount: number) => amount * clamp(1 - Math.max(0, car.verticalSpeed) / highest)
// From this much on the springs no longer hold it.
const launching = 1

// What the blows of this tick still have to throw up, in m/s and rad/s.
const toss = { up: 0, pitch: 0, roll: 0, seed: 0, stunt: undefined as Stunt | undefined, side: 1 }

// Now and then a wreck does more than its blow asks for: nose over tail from a blow in the middle, a corkscrew from one under a corner.
// Pushed sideways hard enough, it always rolls.
function drawStunt({ closing, right, normalAhead, seed }: Contact): Stunt | undefined {
  const chance = detail(seed, 0, 21), kmh = closing * 3.6
  if (Math.abs(normalAhead) < .7) return kmh > 137 + 68 * chance ? 'barrel' : undefined
  if (Math.abs(right) < .55) return kmh > 205 && chance < .14 ? 'flip' : undefined
  if (kmh > 190 && chance < .22) return 'corkscrew'
  // The rarest one rolls once and drives on.
  if (kmh > 175 && chance > .93) return 'hero'
  // The harder the blow, the surer it rolls away from that corner.
  return kmh > 155 + 60 * chance ? 'barrel' : undefined
}

function throwUp(car: Body, contact: Contact, lift: number) {
  if (!lift) return
  const { closing, ahead, right, normalAhead, normalRight, seed } = contact
  const up = raise(car, lift * liftOf(closing) * Math.abs(normalAhead))
  const corner = clamp(right / .8, -1, 1)
  toss.up += up
  toss.seed = seed
  toss.stunt = car.flight.plan ?? (lift === 1 ? drawStunt(contact) : undefined)
  toss.side = Math.abs(normalAhead) > .7 ? Math.sign(right) || 1 : -Math.sign(normalRight)
  // The struck end leaves first, and the car turns about the other one.
  toss.pitch += Math.sign(ahead) * 1.7 * (1 - Math.exp(-up / 1.3))
  // A blow under a corner also rolls the car away from it.
  toss.roll += corner * (.22 * up + .11 * Math.max(0, closing - 51)) * (.85 + .3 * detail(seed, 0, 20))
  // A car that is pushed sideways into something low trips over it.
  const over = lift * Math.abs(normalRight) * Math.max(0, closing - 31)
  if (!over) return
  toss.up += raise(car, .5 + .07 * over)
  toss.roll -= Math.sign(normalRight) * Math.min(5, 1.5 + .13 * over) * (.85 + .3 * detail(seed, 0, 20))
}

// Sheet metal springs back from a nudge. The harder the blow, the more of it goes into crumpling.
const spring = { more: .2, fades: 8 } // on top of the restitution of the kind, and the m/s over which it fades
// A hard blow at an angle deflects off a corner of the car, which crushes less than a flat nose, so the car bounces off instead of running along the wall.
const deflect = { more: .25, from: 5, over: 5 } // from 45 degrees down, and the m/s from which it builds up
const bounceOf = ({ restitution, solid }: Kind, closing: number, sliding: number) => solid
  ? restitution + spring.more * Math.exp(-closing / spring.fades) + deflect.more * clamp((closing - deflect.from) / deflect.over) * clamp(2 * sliding / closing - .8)
  : restitution

// The share of its lever with which a corner that crumples on a wall turns the car. The rest throws the whole car off.
// A car that goes on rubbing gets the full lever, which presses its flank flat.
const cornering = .5
// Metres off the middle of the nose within which a post stops the car, and those over which it turns the car round itself instead.
const centred = { full: .3, none: .78 }
// The metal next to a corner folds back and lets the post slip past. Metres off the middle from which it begins, metres to the end of it, metres from which it folds at all and the least share it then folds, and radians that the blow then turns to the side. The less of the post lies in the way of the car, the further it turns.
const corner = { from: .7, over: .12, starts: .73, least: .48, turn: 1.05, most: 1.46 }

function foldCorner(at: Probe, turn = corner.turn) {
  const flank = Math.abs(at.normalAhead) < .1, off = Math.abs(at.right), along = flank || off < corner.starts ? 0 : Math.max(corner.least, clamp((off - corner.from) / corner.over))
  if (!along) return
  const past = Math.abs(at.normalRight)
  const angle = Math.max(Math.atan2(Math.abs(at.normalRight), Math.abs(at.normalAhead)), (turn + (corner.most - turn) * past) * along)
  at.normalAhead = Math.sign(at.normalAhead) * Math.cos(angle)
  at.normalRight = Math.sign(at.right) * Math.sin(angle)
}

// Metres by which a flank or an end may miss lying flat and still take the blow along its whole length. A hard blow crushes more.
const crumple = { least: .03, more: .012 }

// A flank that lies along a wall, or a flat nose, is held along all of it and not at one end, or the car would rattle along the wall.
function spread(car: Body, obstacle: Obstacle, at: Probe) {
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), [x, z] = car.point
  const flank = Math.abs(at.normalRight) > Math.abs(at.normalAhead), astray = Math.abs(flank ? at.normalAhead : at.normalRight)
  const half = flank ? footprint.length : footprint.width
  if (astray > .3) return
  const along = (px: number, pz: number) => flank ? (px - x) * cos + (pz - z) * sin : (pz - z) * cos - (px - x) * sin
  const a = along(obstacle.ax, obstacle.az), b = along(obstacle.bx, obstacle.bz)
  const from = Math.max(-half, Math.min(a, b)), to = Math.min(half, Math.max(a, b))
  if (to - from < .05) return
  const cosine = cos * at.normalAhead - sin * at.normalRight, sine = sin * at.normalAhead + cos * at.normalRight
  const vx = car.vx, vz = car.vz, closing = Math.max(0, vx * cosine + vz * sine)
  const flat = Math.exp(-2 * half * astray / (crumple.least + crumple.more * closing))
  const middle = (from + to) / 2
  if (flank) {
    at.ahead += flat * (middle - at.ahead)
    if (astray < .035) laid.from = from, laid.to = to
  } else at.right += flat * (middle - at.right)
}
const laid = { from: 0, to: 0 }

const breach = kinds.wall.outcomes.find(({ id }) => id === 'breach')!.bit

// How the free end goes up when a wall stops the car, in rad/s and m/s.
const tumble = { pitch: 0, twist: 0, yaw: 0, up: 0 }

const chunk = kinds.parapet.outcomes.find(({ id }) => id === 'chunk')!.bit

// Over a low wall. Its broken top throws the nose up, and the car keeps half its speed.
const leap = { run: 0, up: 0, nose: 0, roll: 0, along: 0 }
function hurdle({ closing, seed, right }: Contact, { run, top }: Obstacle) {
  Object.assign(leap, { run, along: .55 * closing, up: 3.9 + 1.6 * top + .5 * detail(seed, 0, 70), nose: .75 + .3 * detail(seed, 0, 71), roll: -.6 * right })
}

// A blow square on lifts the other end. From 120 km/h the car may stand on its nose, turn over from there, or spin away.
function topple({ kind, closing, sliding, normalAhead, right, seed }: Contact) {
  const { post } = kinds[kind] as Kind, middle = post ? clamp((centred.none - Math.abs(right)) / (centred.none - centred.full)) : 1
  const kmh = closing * 3.6, square = middle * clamp((Math.abs(normalAhead) - .8) / .15) * clamp(1.6 - 2 * sliding / closing)
  if (kmh < 55 || !square) return
  const chance = detail(seed, 0, 60), vary = .92 + .16 * detail(seed, 0, 61), side = Math.abs(right) > .25 ? Math.sign(right) : detail(seed, 0, 62) < .5 ? -1 : 1
  // Faster than this it would go past the upright and lean on the wall.
  const stands = kmh > 120 && normalAhead > 0 && chance < .45
  let rate = 1 + .55 * clamp((kmh - 55) / 65) + .75 * clamp((kmh - 120) / 80)
  tumble.twist = tumble.yaw = 0
  if (stands) rate = 2.6
  if (stands && chance < .2) tumble.twist = side * 3.8
  else if (!stands && kmh > 120 && normalAhead > 0 && chance < .7) tumble.yaw = side * 3
  rate *= (stands ? Math.min(1, vary) : vary) * square
  tumble.pitch = -Math.sign(normalAhead) * rate
  tumble.up = 1.9 * rate
}

// A blow against something solid leaves the tyres sliding for a while, by how hard it was.
const dazed = { from: 3, full: 24, longest: 1.1 } // m/s, m/s and seconds

function strike(car: Body, obstacle: Obstacle | Loose, at: Probe) {
  const mass = carPhysics[car.model ?? 'hatch'].collisionMass
  const kind: Kind = kinds[obstacle.kind]
  laid.from = laid.to = NaN
  if (kind.post) foldCorner(at, kind.glance)
  else if (kind.solid) spread(car, obstacle, at)
  const { ahead, right, normalAhead, normalRight } = at
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading)
  // From the obstacle to the car.
  const nx = normalRight * sin - normalAhead * cos, nz = -normalAhead * sin - normalRight * cos
  const rx = ahead * cos - right * sin, rz = ahead * sin + right * cos
  const moving = 'spin' in obstacle ? obstacle : undefined
  const vx = car.vx - car.yawRate * rz - (moving?.vx ?? 0), vz = car.vz + car.yawRate * rx - (moving?.vz ?? 0)
  const normal = vx * nx + vz * nz, closing = Math.max(0, -normal)
  const slideX = vx - normal * nx, slideZ = vz - normal * nz, sliding = Math.hypot(slideX, slideZ)
  // Whatever leans on something thin long enough pushes it over.
  const last = car.contacts[car.contacts.length - 1], pushed = kind.yields !== undefined && last?.obstacle === obstacle.id && car.touchAge < separate && last.pressed - last.closing > kind.yields
  const tier = pushed ? 'scrape' : crashTier(closing, sliding)
  if (pushed) car.crashPlan = (kind.outcomes.find(({ id }) => id === 'fold') ?? kind.outcomes.find(({ id }) => id === 'tear'))!.bit

  const again = !pushed && car.touching === obstacle.run && !moving && goesOn(car, tier, nx, nz), since = car.touchAge
  car.touching = obstacle.run
  car.touchAge = 0
  let contact: Contact
  if (again) {
    contact = car.contacts[car.contacts.length - 1]
    contact.toAhead = ahead
    contact.toRight = right
    contact.sliding = sliding
    contact.against = obstacle.id
    contact.x = car.point[0] + rx
    contact.z = car.point[1] + rz
    contact.rubbed += sliding * Math.min(since, .1)
    contact.pressed += closing
  } else {
    const lift = obstacle.base - floorAt(car, ahead, right), top = lift + obstacle.top
    // The obstacle passes the car in the opposite direction to the car's own.
    const pace = sliding || 1
    contact = record(car, obstacle, {
      ahead, right, up: clamp(top - .1, .25, .6), zone: zoneAt(ahead, right), bottom: lift + obstacle.bottom, top, closing, sliding,
      slideAhead: -(slideX * cos + slideZ * sin) / pace, slideRight: -(slideZ * cos - slideX * sin) / pace,
      slideUp: 0, normalAhead, normalRight, normalUp: 0, aloft: false, tier,
      faceX: nx, faceZ: nz, x: car.point[0] + rx, z: car.point[1] + rz,
    })
  }
  if (kind.solid && Math.abs(normalRight) > .7) {
    contact.spanFrom = Math.min(contact.spanFrom, ahead, laid.from || ahead)
    contact.spanTo = Math.max(contact.spanTo, ahead, laid.to || ahead)
  }
  // Only a car that goes in straight gets stuck.
  if (!again && outcomeOf(contact) === 'embed' && (normalAhead < .9 || contact.incidence > .3 || obstacle.top < 1.2)) contact.outcome = breach
  if (!again && outcomeOf(contact) === 'vault' && (normalAhead < .9 || contact.incidence > .3)) contact.outcome = chunk
  const done = again ? 'hold' : outcomeOf(contact)

  const before = car.speed
  const lever = rx * nz - rz * nx
  const gives = gave(done)
  // A gentle push does not bounce, or a car at rest against a stone would tremble.
  const bounce = closing > .6 && !gives ? bounceOf(kind, closing, sliding) : 0
  const loose = gives ? 1 / (kind.torn ?? kind.mass) : moving ? 1 / kind.mass : 0
  const felt = gives ? feltShare(closing) : 1
  const twist = kind.solid && !kind.post && !again ? cornering : 1
  const impulse = felt * (1 + bounce) * closing / (1 / mass + twist * lever ** 2 / (mass * gyration) + loose)
  const rub = sliding > 0 ? Math.min((kind.friction ?? friction) * impulse / mass, sliding) / sliding : 0
  // The tyres catch the car within a tenth of a second, so the kick has to be sharp to show.
  const kick = gives ? 2.6 : twist
  car.yawRate = clamp(car.yawRate + kick * impulse * lever / (mass * gyration), -fastestTurn, fastestTurn)
  setVelocity(car, car.vx + impulse * nx / mass - rub * slideX, car.vz + impulse * nz / mass - rub * slideZ, before, -normalAhead)
  if (!again && closing > .25) {
    const before = toss.up
    if (gives || moving) throwUp(car, contact, kind.lift)
    // What throws the car up does not make it dive.
    shake(car, contact, (moving ? .4 : gives ? kind.jolt ?? 1 : 1) * clamp(1 - (toss.up - before) / launching))
    // The tyres lose their hold for a moment.
    if (closing > 1) car.grip = Math.min(car.grip, 1 - .75 * Math.min(1, impulse / mass / 8))
    if (kind.solid && !gives) car.stun = Math.max(car.stun, dazed.longest * clamp((closing - dazed.from) / (dazed.full - dazed.from)))
  }

  if (done === 'cornice') crumble(car, obstacle, contact)
  if (done === 'embed') {
    setVelocity(car, 0, 0, 0, 0)
    car.yawRate = car.stun = 0
    car.pinned = 1e-6
  } else if (done === 'vault') hurdle(contact, obstacle)
  else if (kind.solid && !again && !gives) topple(contact)
  if (done === 'drop') loseHead(car, obstacle, contact)
  if (done === 'break' || done === 'limb') shed(car, obstacle, contact, done === 'limb')
  if (gives) fell(car, obstacle, contact, done, -nx, -nz) || uproot(car, obstacle, contact, done, -nx, -nz, slideX, slideZ)
  else if (done === 'lean') {
    const bent = car.leaning.find(({ id }) => id === obstacle.id)
    const { from, to } = kind.outcomes.find(({ id }) => id === 'lean')!, [least, most] = kind.bends ?? [8, 25]
    const angle = (least + (most - least) * clamp((closing * 3.6 - from) / (to - from))) * radians, heading = Math.atan2(-nz, -nx)
    if (bent) Object.assign(bent, { heading, angle: Math.min(most * radians, bent.angle * .5 + angle) })
    else car.leaning.push({ id: obstacle.id, angle, heading })
  } else if (moving) {
    knock(car, moving, impulse / kind.mass, -nx, -nz, right, normalRight, closing, contact.seed)
  }
}

// Knock a loose one along, a little up and out of the way of the car. `alongX` and `alongZ` point out of the car.
function knock({ heading }: Body, body: Loose, push: number, alongX: number, alongZ: number, right: number, normalRight: number, closing: number, seed: number) {
  const side = Math.abs(right) > .1 ? Math.sign(right) : detail(seed, 0, 0) < .5 ? -1 : 1
  const wide = Math.abs(normalRight) < .7 ? side * Math.min(2.2, .5 + .12 * closing) : 0
  body.vx += alongX * push - wide * Math.sin(heading)
  body.vz += alongZ * push + wide * Math.cos(heading)
  if (body.rod) {
    // It slides along the ground and turns.
    body.rod.twirl += side * (.8 + .08 * closing)
    body.ghost = .25
    body.resting = false
    return
  }
  body.vy = Math.max(body.vy, Math.min(4, .1 * closing))
  body.spin = 3 + .4 * closing
  body.ghost = .25
  body.age = body.flight = 0
  body.resting = body.rolling = false
}

// An obstacle that this very tick has torn out or knocked away.
function struckOut(car: Body, obstacle: Obstacle) {
  return 'spin' in obstacle ? (obstacle as Loose).ghost > 0 : car.gone.length > 0 && car.gone.includes(obstacle.id)
}

// The box of the car in the air: half its height, and how high its middle is above the wheels.
const box = { half: (footprint.top - footprint.bottom) / 2, middle: (footprint.top + footprint.bottom) / 2 }
const hub = { height: .34, reach: .27 }

type Touch = { gap: number; x: number; y: number; z: number; nx: number; ny: number; nz: number } // in the space of the model
const touch: Touch = { gap: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 }
const low: Place = { x: 0, y: 0, z: 0 }, high: Place = { x: 0, y: 0, z: 0 }, way: Place = { x: 0, y: 0, z: 0 }, spot: Place = { x: 0, y: 0, z: 0 }

// How far the point at `t` of the line from `low` to `high` is from the box, with the nearest point of the box and the way out of it.
function boxGap(t: number, radius: number) {
  const x = low.x + t * (high.x - low.x), y = low.y + t * (high.y - low.y) - box.middle, z = low.z + t * (high.z - low.z)
  const ox = Math.abs(x) - footprint.width, oy = Math.abs(y) - box.half, oz = Math.abs(z) - footprint.length
  const sx = x < 0 ? -1 : 1, sy = y < 0 ? -1 : 1, sz = z < 0 ? -1 : 1
  touch.x = clamp(x, -footprint.width, footprint.width)
  touch.y = clamp(y, -box.half, box.half) + box.middle
  touch.z = clamp(z, -footprint.length, footprint.length)
  if (ox > 0 || oy > 0 || oz > 0) {
    const ex = Math.max(0, ox), ey = Math.max(0, oy), ez = Math.max(0, oz), distance = Math.hypot(ex, ey, ez)
    touch.nx = sx * ex / distance
    touch.ny = sy * ey / distance
    touch.nz = sz * ez / distance
    return touch.gap = distance - radius
  }
  // Inside already. Leave by the nearest side.
  const deepest = Math.max(ox, oy, oz)
  touch.nx = touch.ny = touch.nz = 0
  if (deepest === oy) {
    touch.ny = sy
    touch.y = sy * box.half + box.middle
  } else if (deepest === ox) {
    touch.nx = sx
    touch.x = sx * footprint.width
  } else {
    touch.nz = sz
    touch.z = sz * footprint.length
  }
  return touch.gap = deepest - radius
}

// Whether the flying car overlaps an obstacle. The answer is in `touch`.
function meets(car: Body, obstacle: Obstacle) {
  const { flight } = car, { ax, az, bx, bz, base, bottom, top, radius } = obstacle
  // Of something long, the piece next to the car is enough.
  const dx = bx - ax, dz = bz - az, t = clamp(((flight.x - ax) * dx + (flight.z - az) * dz) / (dx * dx + dz * dz || 1))
  const x = ax + t * dx, z = az + t * dz
  // The rounding of the line must not make it taller than it is.
  const from = base + bottom + Math.min(radius, (top - bottom) / 2), to = Math.max(from, base + top - radius)
  toCar(car, x, from, z, low)
  toCar(car, x, to, z, high)
  // The distance to a box is convex along a line.
  let a = 0, b = 1
  for (let i = 0; i < 18; i++) {
    const c = a + (b - a) / 3, d = b - (b - a) / 3
    if (boxGap(c, radius) <= boxGap(d, radius)) b = d
    else a = c
  }
  if (boxGap((a + b) / 2, radius) < 0) return true
  // The wheels hang out below the box.
  const lx = high.x - low.x, ly = high.y - low.y, lz = high.z - low.z, long = lx * lx + ly * ly + lz * lz || 1
  for (const wheel of car.wheels) {
    const wy = hub.height + wheel.offset, wz = -wheel.ahead
    const s = clamp(((wheel.right - low.x) * lx + (wy - low.y) * ly + (wz - low.z) * lz) / long)
    const ox = low.x + s * lx - wheel.right, oy = low.y + s * ly - wy, oz = low.z + s * lz - wz, distance = Math.hypot(ox, oy, oz)
    if (distance > hub.reach + radius || distance < 1e-6) continue
    touch.gap = distance - hub.reach - radius
    touch.nx = ox / distance
    touch.ny = oy / distance
    touch.nz = oz / distance
    touch.x = wheel.right + hub.reach * touch.nx
    touch.y = wy + hub.reach * touch.ny
    touch.z = wz + hub.reach * touch.nz
    return true
  }
  return false
}

// How far below its top a car in the air takes the lantern off a lamp.
const lanternHigh = 1

// What a car in the air cannot do, it does another way. Returns whether it only clips the lantern off a lamp.
function settleAloft(contact: Contact, { kind, base, top }: Obstacle, y: number) {
  const outcomes = kinds[kind].outcomes as readonly Outcome[], bitOf = (id: OutcomeId) => outcomes.find(outcome => outcome.id === id)?.bit, done = outcomeOf(contact)
  // A pole does not hang on to a car that flies, no tree rides along, and no lantern waits for it.
  if (done === 'hook' || done === 'carry') contact.outcome = bitOf('tear')!
  // Struck near its plate, a sign folds.
  if (kind === 'sign' && gave(outcomeOf(contact)) && y - base > .5 * top) contact.outcome = bitOf('fold')!
  const head = bitOf('drop')
  if (!head || contact.tier === 'tap') return false
  if (y - base < top - lanternHigh) {
    if (done === 'drop') contact.outcome = bitOf('tear')!
    return false
  }
  contact.outcome = head
  return true
}

// The lantern flies on with the car that took it.
function clipHead(car: Body, { id, ax, az, base, top }: Obstacle, { closing, seed }: Contact) {
  const chance = (slot: number) => detail(seed, 0, slot), x = ax, y = base + top - .3, z = az, half = .26, radius = .17
  const body: Loose = {
    id: -id, run: -id, kind: 'lantern', radius, bottom: 0, top: 2 * radius, base: y - radius, half, ax: x, az: z, bx: x, bz: z, x, y, z, px: x, py: y, pz: z,
    vx: (1.05 + .2 * chance(1)) * car.vx + 3 * (chance(2) - .5), vy: 1.5 + .06 * closing, vz: (1.05 + .2 * chance(1)) * car.vz + 3 * (chance(3) - .5), spin: 7 + 5 * chance(4),
    age: 0, ghost: .5, bounces: 0, thud: 0, knocks: 0, clout: 0, rolling: false, resting: false, flight: 0, aimAhead: 0, aimRight: 0, aimHeading: 0,
  }
  place(body)
  car.loose.push(body)
}

// A blow against the car in the air, wherever it lands.
function strikeAloft(car: Body, obstacle: Obstacle | Loose) {
  const mass = carPhysics[car.model ?? 'hatch'].collisionMass
  const { flight } = car, { gap, x, y, z, nx: ox, ny: oy, nz: oz } = touch
  const moving = 'spin' in obstacle ? obstacle : undefined
  const { x: nx, y: ny, z: nz } = toWay(car, ox, oy, oz, way), { x: rx, y: ry, z: rz } = toWay(car, x, y - centre, z, spot)
  const vx = car.vx + flight.wy * rz - flight.wz * ry - (moving?.vx ?? 0)
  const vy = car.verticalSpeed + flight.wz * rx - flight.wx * rz - (moving?.vy ?? 0)
  const vz = car.vz + flight.wx * ry - flight.wy * rx - (moving?.vz ?? 0)
  const closing = Math.max(0, vx * nx + vy * ny + vz * nz)
  const slideX = vx - closing * nx, slideY = vy - closing * ny, slideZ = vz - closing * nz, sliding = Math.hypot(slideX, slideY, slideZ)
  const kind: Kind = kinds[obstacle.kind], tier = crashTier(closing, sliding), ahead = -z
  const again = car.touching === obstacle.run && !moving && goesOn(car, tier, -nx, -nz)
  car.touching = obstacle.run
  car.touchAge = 0
  let done: OutcomeId = 'hold', seed = 0, clips = false
  if (again) {
    const contact = car.contacts[car.contacts.length - 1]
    contact.toAhead = ahead
    contact.toRight = x
    contact.sliding = sliding
  } else {
    const pace = sliding || 1, reach = obstacle.radius
    // The heights on the car that the stone covers beside the point of contact.
    const bottom = Math.max(Math.min(low.y, high.y) - reach, y - .35), top = Math.min(Math.max(low.y, high.y) + reach, y + .35)
    toCarWay(car, slideX, slideY, slideZ)
    const contact = record(car, obstacle, {
      ahead, right: x, up: y, zone: oy > .7 ? 'roof' : oy < -.7 ? 'floor' : zoneAt(ahead, x), bottom, top, closing, sliding,
      slideAhead: aside.z / pace, slideRight: -aside.x / pace, slideUp: -aside.y / pace, normalAhead: -oz, normalRight: ox, normalUp: oy, aloft: true, tier,
      faceX: -nx, faceZ: -nz, x: flight.x + rx, z: flight.z + rz,
    })
    clips = settleAloft(contact, obstacle, flight.y + ry)
    done = outcomeOf(contact)
    seed = contact.seed
    if (clips) {
      clipHead(car, obstacle, contact)
      // The bare end of the pole is too thin to hold it.
      car.over = obstacle.run
    }
    else if (gave(done)) {
      // It leaves the way the car goes. What is hit from above is swept along.
      const along = Math.hypot(nx, nz) > .3 ? Math.hypot(nx, nz) : 0, pace = Math.hypot(car.vx, car.vz) || 1
      const wayX = along ? nx / along : car.vx / pace, wayZ = along ? nz / along : car.vz / pace
      fell(car, obstacle, contact, done, wayX, wayZ) || uproot(car, obstacle, contact, done, wayX, wayZ, slideX, slideZ)
    } else if (done === 'drop') loseHead(car, obstacle, contact)
    else if (done === 'break' || done === 'limb') shed(car, obstacle, contact, done === 'limb')
  }
  const gives = gave(done) || clips
  const bounce = closing > .6 && !gives ? bounceOf(kind, closing, sliding) : 0
  const loose = clips ? mass / kinds.lantern.mass : gives ? mass / (kind.torn ?? kind.mass) : moving ? mass / kind.mass : 0
  const blow = (gives ? feltShare(closing) : 1) * (1 + bounce) * closing / (yieldAt(car, rx, ry, rz, nx, ny, nz) + loose)
  const rub = sliding > 0 ? Math.min((kind.friction ?? friction) * blow, sliding) / sliding : 0
  // The stone goes away under the car. It must not work like a ramp.
  const pace = Math.hypot(vx, vz), rise = -blow * ny - rub * slideY, light = gives || moving
  const { pitch, roll } = tiltOf(car, tilt)
  push(car, rx, ry, rz, -blow * nx - rub * slideX, light ? Math.min(rise, liftOf(.8 * pace)) : rise, -blow * nz - rub * slideZ, light ? .25 : 1)
  if (!again && light) {
    // Coming out of the ground it heaves up whatever is above it.
    const up = raise(car, kind.lift * liftOf(Math.max(closing, .6 * pace))) * (ry < .2 ? 1 : .3)
    push(car, rx, ry, rz, 0, up, 0, .16 * (.8 + .4 * detail(seed, 0, 20)))
  }
  // Below the speed of a rollover, a stone under an upright car lifts it and hardly tips it.
  if (!flight.stunt && Math.cos(car.pitch) * Math.cos(car.roll) > .7) {
    const share = steadiness(pace)
    tiltOf(car, tilt)
    calmTilt(car, share * (tilt.pitch - pitch), share * (tilt.roll - roll))
  }
  if (moving) knock(car, moving, blow * mass / kind.mass, nx, nz, x, ox, closing, seed)
  // What holds pushes the car out.
  if (!gives && !moving && gap < 0) {
    flight.x += gap * nx
    flight.y += gap * ny
    flight.z += gap * nz
  }
}

const aside: Place = { x: 0, y: 0, z: 0 }
const tilt = { pitch: 0, roll: 0 }
// A direction in the world as the car sees it.
function toCarWay(car: Body, x: number, y: number, z: number) {
  const { flight } = car
  toCar(car, flight.x + x, flight.y + y, flight.z + z, aside)
  aside.y -= centre
}

// Look for everything that the flying car runs into where it is now.
function meetAloft(car: Vehicle) {
  const body = car as Body
  for (const obstacle of near) {
    if (struckOut(body, obstacle) || obstacle.run === body.over || !meets(body, obstacle)) continue
    if (soft(obstacle)) plough(body, obstacle)
    else strikeAloft(body, obstacle)
  }
}

// Move the car through one tick off its wheels. It covers its way in steps so short that no edge of it can jump over a stone.
export function fly(car: Body, dt: number) {
  car.touchAge += dt
  const { flight } = car
  if (flight.asleep) return
  const way = Math.hypot(car.vx, car.verticalSpeed, car.vz) * dt, margin = 2.6 + way
  near.length = 0
  car.obstacles.near(flight.x, flight.z, margin, near)
  // A rare flight keeps clear of the car until it lands.
  for (const body of car.loose) if (body.ghost <= 0 && !body.flight && Math.hypot(body.x - flight.x, body.z - flight.z) < margin + Math.max(1, body.half)) near.push(body)
  if (near.length) stepFlight(car, dt, Math.max(1, Math.ceil(way / .1)), meetAloft)
  else stepFlight(car, dt)
}

// Move the car through one tick of its own motion, from `x`, `z` and `from` to where the driving model wants it.
export function collide(car: Body, x: number, z: number, from: number, dt: number) {
  meetGround(car, x, z, from, dt)
  if (car.stun > 0) reel(car, dt)
}

// m/s² that tyres lose while they slide sideways, and a broken nose as the car rolls back from a wall, and the most that the tyres hold.
const reeling = { scrub: 6.5, back: 3, hold: .16 }

// The car slides on after a hard blow, whatever way it points, until its tyres catch it.
function reel(car: Body, dt: number) {
  car.stun = Math.max(0, car.stun - dt)
  car.grip = Math.min(car.grip, reeling.hold)
  if (car.flight.flying) return
  // Past a right angle it travels the other way round.
  if (Math.abs(car.sideslip) > Math.PI / 2) {
    car.sideslip -= Math.sign(car.sideslip) * Math.PI
    car.forwardSpeed *= -1
  }
  const sign = car.forwardSpeed < 0 ? -1 : 1
  car.speed = Math.max(0, car.speed - (reeling.scrub * Math.abs(Math.sin(car.sideslip)) + (sign < 0 ? reeling.back : 0)) * dt)
  car.forwardSpeed = sign * Math.abs(car.speed * Math.cos(car.sideslip))
  car.vx = sign * car.speed * Math.cos(car.heading + car.sideslip)
  car.vz = sign * car.speed * Math.sin(car.heading + car.sideslip)
}

const soft = ({ kind }: Obstacle) => (kinds[kind] as Kind).soft

// m/s that every piece takes on top of its share, and the slowest that it leaves the car.
const thicket = { drag: .3, least: 1.5 }

// Go through a piece of hedge. It is gone, and the car is a little slower.
function plough(car: Body, obstacle: Obstacle) {
  car.gone.push(obstacle.id)
  const pace = Math.hypot(car.vx, car.vz), keep = pace > thicket.least ? Math.max(thicket.least, pace * (1 - soft(obstacle)!) - thicket.drag) / pace : 1
  if (car.flight.flying) {
    car.vx *= keep
    car.vz *= keep
  } else setVelocity(car, car.vx * keep, car.vz * keep, car.speed, 0)
}

// The pieces of hedge that the car stands in.
function brush(car: Body) {
  for (const obstacle of near) {
    if (!soft(obstacle) || car.gone.includes(obstacle.id) || beyond(obstacle, car.point[0], car.point[1], reach)) continue
    const lift = obstacle.base - floorAt(car, 0, 0)
    if (lift + obstacle.top < footprint.bottom || lift + obstacle.bottom > footprint.top) continue
    if (probe(car.point[0], car.point[1], car.heading, obstacle, seen) < 0) plough(car, obstacle)
  }
}

// Whether a long obstacle is too far away for this tick. Everything short is worth a look.
function beyond({ ax, az, bx, bz, radius }: Obstacle, x: number, z: number, margin: number) {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))
  return Math.hypot(ax + t * dx - x, az + t * dz - z) > margin + radius
}

const stuck = { deep: .8 } // metres

function meetGround(car: Body, x: number, z: number, from: number, dt: number) {
  car.touchAge += dt
  car.over = 0
  let dx = car.point[0] - x, dz = car.point[1] - z, turn = car.heading - from
  near.length = 0
  const margin = reach + Math.hypot(dx, dz) + .1
  car.obstacles.near(x, z, margin, near)
  for (const body of car.loose) if (body.ghost <= 0 && Math.hypot(body.x - x, body.z - z) < margin + Math.max(1, body.half)) near.push(body)
  if (!near.length) return
  tumble.pitch = leap.run = 0
  let heading = from, left = 1, touched = false, last: Obstacle | undefined
  toss.up = toss.pitch = toss.roll = 0
  toss.stunt = undefined
  // The world keeps the direction of travel while the heading changes under it.
  const face = (angle: number) => {
    car.sideslip += car.heading - angle
    car.heading = angle
  }
  for (let pass = 0; pass < 4 && left > 0; pass++) {
    let first = 2, struck: Obstacle | undefined
    for (const obstacle of near) {
      if (struckOut(car, obstacle) || soft(obstacle)) continue
      const moving = 'spin' in obstacle ? obstacle as Loose : undefined
      if (!moving && beyond(obstacle, x, z, margin)) continue
      const t = sweep(x, z, heading, dx, dz, turn, obstacle, seen, (moving?.vx ?? 0) * dt * left, (moving?.vz ?? 0) * dt * left)
      if (t >= first) continue
      const lift = obstacle.base - floorAt(car, seen.ahead, seen.right)
      if (lift + obstacle.top < footprint.bottom || lift + obstacle.bottom > footprint.top) continue
      first = t
      struck = obstacle
      Object.assign(best, seen)
    }
    last = struck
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
    car.point[0] = x
    car.point[1] = z
    strike(car, struck, best)
    if (car.pinned || leap.run) break
    left *= 1 - first
    dx = car.vx * dt * left
    dz = car.vz * dt * left
    turn = car.yawRate * dt * left
  }
  if (!touched) return brush(car)
  face(heading)
  if (car.pinned) {
    // The nose goes in.
    car.point = [x + stuck.deep * Math.cos(heading), z + stuck.deep * Math.sin(heading)]
    return
  }
  // A flank pressed against a wall touches it at every turn of the car. Without this last slide it would use up the tick on the spot.
  if (left > 1e-6 && last) {
    const cos = Math.cos(heading), sin = Math.sin(heading)
    const nx = best.normalAhead * cos - best.normalRight * sin, nz = best.normalAhead * sin + best.normalRight * cos, into = Math.max(0, dx * nx + dz * nz)
    dx -= into * nx
    dz -= into * nz
    let free = 1
    for (const obstacle of near) {
      if (obstacle === last || struckOut(car, obstacle) || soft(obstacle) || 'spin' in obstacle || beyond(obstacle, x, z, margin)) continue
      const lift = obstacle.base - floorAt(car, 0, 0)
      if (lift + obstacle.top >= footprint.bottom && lift + obstacle.bottom <= footprint.top) free = Math.min(free, sweep(x, z, heading, dx, dz, 0, obstacle, seen))
    }
    x += dx * free
    z += dz * free
  }
  car.point = [x, z]
  car.forwardSpeed = Math.sign(car.forwardSpeed) * car.speed * Math.cos(car.sideslip)
  if (leap.run) {
    car.over = leap.run
    setVelocity(car, leap.along * Math.cos(heading), leap.along * Math.sin(heading), 99, 0)
    takeOff(car)
    car.verticalSpeed = Math.max(car.verticalSpeed, leap.up)
    setRates(car, leap.nose, leap.roll, .3 * car.yawRate)
    leap.run = 0
    return
  }
  if (tumble.pitch) {
    rearUp(car, tumble.pitch, car.yawRate + tumble.yaw, tumble.up, tumble.twist)
    tumble.pitch = 0
    return
  }
  if (!toss.up) return
  car.verticalSpeed += toss.up
  car.pitchRate += toss.pitch
  car.rollRate += toss.roll
  if (toss.up <= launching && Math.abs(toss.roll) < 2 && !toss.stunt) return
  takeOff(car)
  if (toss.stunt) perform(car, toss.stunt, toss.side, toss.seed)
  car.flight.plan = undefined
}
