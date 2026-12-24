// Something long that has come out of the ground: a pole, a lamppost or a young tree. It is a stiff rod that tips over in one upright plane,
// strikes the ground with its ends and comes to lie. Part of the simulation, like collision.ts, and as deaf to clocks and to Math.random.
import { toWorld, type Place, type Vehicle } from './chassis.ts'
import type { Loose } from './collision.ts'

// Until when the car carries it, and where: metres from the middle of the car to the middle of the rod, and its attitude as the car sees it.
export type Ride = { seconds: number; ahead: number; right: number; up: number; tip: number; lay: number }

export type Rod = {
  tip: number                             // radians from upright. Its spin turns this
  lay: number                             // the way on the map in which its top leans
  twirl: number                           // rad/s about the upright axis
  foot: number; head: number              // how thick each end is where it can touch the ground: the head of a tree is its crown
  strikes: number                         // how often it has struck the car
  wait: number                            // seconds until it may strike the car, or be heard on the ground, again
  ride?: Ride
}
export type LooseRod = Loose & { rod: Rod }
export const isRod = (body: Loose): body is LooseRod => body.rod !== undefined

const gravity = 9.81
const missing = -50
// What an end gives back, and how it grips the ground.
const end = { bounce: .22, friction: .5, swallow: .86 }
const sliding = 6.5                       // m/s² that the ground takes from one that lies
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

// Keep the collider along the rod. Its band covers the whole of it, so it only counts as an obstacle once it lies.
export function placeRod(body: LooseRod) {
  const { x, y, z, half, radius, rod: { tip, lay } } = body, across = Math.sin(tip) * Math.max(0, half - radius), rise = Math.abs(Math.cos(tip)) * half
  body.ax = x - across * Math.cos(lay)
  body.az = z - across * Math.sin(lay)
  body.bx = x + across * Math.cos(lay)
  body.bz = z + across * Math.sin(lay)
  body.base = y - rise - radius
  body.top = 2 * (rise + radius)
}

type Ground = (x: number, z: number) => number
const floorAt = (ground: Ground, x: number, z: number, otherwise: number) => {
  const height = ground(x, z)
  return Number.isFinite(height) && height !== missing ? height : otherwise
}

// A push of one end up and along the way it leans, in m/s for the whole rod.
function pushEnd(body: LooseRod, side: number, up: number, along: number) {
  const { half, rod } = body, square = half * half / 3
  body.vy += up
  body.vx += along * Math.cos(rod.lay)
  body.vz += along * Math.sin(rod.lay)
  body.spin += side * half * (along * Math.cos(rod.tip) - up * Math.sin(rod.tip)) / square
}

const spot: Place = { x: 0, y: 0, z: 0 }

// The car carries it along until it lets go.
function rideAlong(car: Vehicle, body: LooseRod, dt: number) {
  const { rod } = body, ride = rod.ride!
  ride.seconds -= dt
  toWorld(car, ride.right, ride.up, -ride.ahead, spot)
  Object.assign(body, spot, { vx: car.vx, vy: car.verticalSpeed, vz: car.vz, spin: 0 })
  rod.tip = ride.tip + (Math.cos(ride.lay) < 0 ? 1 : -1) * car.pitch
  rod.lay = car.heading + ride.lay
  if (ride.seconds > 0 && Math.hypot(car.vx, car.vz) > 3 && Math.cos(car.roll) > .5) return
  // It slides off to its side, and the car leaves it behind.
  const side = Math.sign(ride.right) || 1
  body.vx = .62 * car.vx - side * 1.8 * Math.sin(car.heading)
  body.vz = .62 * car.vz + side * 1.8 * Math.cos(car.heading)
  body.vy = 1.2
  body.spin = .6
  rod.twirl = side * 2.4
  rod.wait = .5
  rod.ride = undefined
}

// One tick. `block` keeps it out of walls and other obstacles.
export function stepRod(car: Vehicle, body: LooseRod, dt: number, block: () => void) {
  const { rod, half } = body, ground = car.ground
  rod.wait = Math.max(0, rod.wait - dt)
  if (rod.ride) {
    rideAlong(car, body, dt)
    return placeRod(body)
  }
  if (!body.rolling) {
    body.vy -= gravity * dt
    rod.tip += body.spin * dt
  }
  rod.lay += rod.twirl * dt
  body.x += body.vx * dt
  body.y += body.vy * dt
  body.z += body.vz * dt
  placeRod(body)
  block()
  const sin = Math.sin(rod.tip), dx = sin * Math.cos(rod.lay) * half, dz = sin * Math.sin(rod.lay) * half
  const below = body.y - 1, headFloor = floorAt(ground, body.x + dx, body.z + dz, below) + rod.head, footFloor = floorAt(ground, body.x - dx, body.z - dz, below) + rod.foot
  if (body.rolling) {
    // It lies on both ends and slides until it stops.
    const wanted = Math.acos(clamp((headFloor - footFloor) / (2 * half), -1, 1)) * (Math.sin(rod.tip) < 0 ? -1 : 1), share = 1 - Math.exp(-dt / .06)
    rod.tip += Math.atan2(Math.sin(wanted - rod.tip), Math.cos(wanted - rod.tip)) * share
    body.y += ((headFloor + footFloor) / 2 - body.y) * share
    const pace = Math.hypot(body.vx, body.vz), slower = Math.max(0, pace - sliding * dt)
    body.vx *= slower / (pace || 1)
    body.vz *= slower / (pace || 1)
    rod.twirl *= Math.exp(-dt / .3)
    if (slower < .1 && Math.abs(rod.twirl) < .08 && Math.abs((headFloor + footFloor) / 2 - body.y) < .01) {
      body.resting = true
      body.vx = body.vz = body.vy = rod.twirl = 0
    }
    return placeRod(body)
  }
  let lying = 0
  const square = half * half / 3
  for (const side of [1, -1]) {
    const cos = Math.cos(rod.tip), lean = Math.sin(rod.tip), gap = body.y + side * half * cos - (side > 0 ? headFloor : footFloor)
    if (gap < .04) lying++
    if (gap > 0) continue
    body.y -= gap * (lying > 1 ? .5 : 1)
    const down = body.vy - side * half * lean * body.spin
    if (down >= 0) continue
    const push = -(1 + (down < -.8 ? end.bounce : 0)) * down / (1 + (half * lean) ** 2 / square)
    // The end also drags along the ground.
    const along = body.vx * Math.cos(rod.lay) + body.vz * Math.sin(rod.lay) + side * half * cos * body.spin
    const hold = -clamp(along / (1 + (half * cos) ** 2 / square), -end.friction * push, end.friction * push)
    pushEnd(body, side, push, hold)
    if (down > -1.1 || rod.wait > 0) continue
    body.thud = -down
    body.bounces++
    rod.wait = .07
    body.spin *= end.swallow
    rod.twirl *= .6
  }
  if (lying > 1 && Math.abs(body.vy) < .7 && Math.abs(body.spin) < 1.1) {
    body.rolling = true
    body.vy = body.spin = 0
    body.ghost = 0
  }
  placeRod(body)
}

// The point of the rod, `along` from its foot at -1 to its top at 1, that is nearest to the car and inside its outline, and lower than `lid`.
// Returns how far along it is, or NaN.
export function overlap(body: LooseRod, inside: (x: number, y: number, z: number) => boolean) {
  const { x, y, z, half, rod: { tip, lay } } = body, sin = Math.sin(tip) * half, cos = Math.cos(tip) * half
  for (let i = 0; i <= 12; i++) {
    // From the middle to both ends.
    const along = (i % 2 ? 1 : -1) * Math.ceil(i / 2) / 6
    if (inside(x + along * sin * Math.cos(lay), y + along * cos, z + along * sin * Math.sin(lay))) return along
  }
  return NaN
}

// Strike the rod upwards at a point along it, with the speed at which the car and the point met. Returns nothing.
export function reboundRod(body: LooseRod, along: number, closing: number) {
  const lever = along * body.half * Math.sin(body.rod.tip), square = body.half * body.half / 3, push = 1.15 * closing / (1 + lever * lever / square)
  body.vy += push
  body.spin -= push * lever / square
}

// How fast a point along it comes down.
export const fallOf = ({ vy, spin, half, rod: { tip } }: LooseRod, along: number) => -(vy - along * half * Math.sin(tip) * spin)
