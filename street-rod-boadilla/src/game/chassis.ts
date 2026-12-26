// The car off its wheels: a rigid box that flies, falls, tumbles and slides until it stands again or lies still.
// Part of the simulation: it runs on the 120 Hz tick, reads no clock and no Math.random, and knows nothing about three.js.
// It is made to look right from the chase camera, not to be right.
import type { TrackPoint } from '../track.ts'
import { carPhysics, crestDownforce, type CarModel } from './car-physics.ts'
import { detail } from './random.ts'
import { surfaces } from './surfaces.ts'
import type { Suspension } from './suspension.ts'

// m/s². A little less than on Earth, so that a flight can be read.
export const flightGravity = 9.2

// Body space is that of the model: x to the right, y up from the road under the tyres, and the nose along -z.
// The centre of mass sits on the middle line.
export const centre = .55
// Squares of the radii of gyration about the three axes of the body: pitch, yaw and roll.
const inertia = [1.6, 1.72, .56] as const
const tyre = .34

// What a flight does beyond the plain one. barrel: rolls about its length. flip: nose over tail. corkscrew: both.
// side, roof: comes down on that and slides on it. hero: one whole roll in the air, and it lands on its wheels and drives on.
// teeter: slides to a stop on its side, rocks there and falls, on its wheels or on its roof.
export type Stunt = 'barrel' | 'flip' | 'corkscrew' | 'side' | 'roof' | 'hero' | 'teeter'
export const stunts: readonly Stunt[] = ['barrel', 'flip', 'corkscrew', 'side', 'roof', 'hero', 'teeter']

type Flight = {
  flying: boolean                         // the box is in charge. Otherwise the driving model and the springs are
  roadJump: boolean                       // ordinary takeoff from the road, clear of an impact or a stunt
  asleep: boolean                         // lying still off its wheels
  y: number                               // height of the centre of mass. Its place on the map follows from `point`
  x: number; z: number
  qx: number; qy: number; qz: number; qw: number // attitude, body to world
  wx: number; wy: number; wz: number      // rad/s, in world axes
  age: number                             // seconds since it left the ground model
  still: number                           // seconds of almost no motion
  touching: boolean                       // something other than air held it up on the last tick
  altitude: number                        // metres between the lowest point of the car and the ground
  launches: number                        // how often it took off
  slams: number; slam: number             // how often it struck the ground, and how fast the last time, in m/s
  slamX: number; slamY: number; slamZ: number // where on the car
  rub: number                             // m/s at which bodywork slides over the ground, 0 when none does
  rubX: number; rubY: number; rubZ: number // where on the car
  dug: number                             // metres that the wheels have ploughed sideways through soft ground
  stunt?: Stunt                           // what this flight does
  plan?: Stunt                            // what the next one has to do, for the lab and the tests
  toPitch: number; toRoll: number; toYaw: number // rates that a stunt winds up to while it leaves the ground
  teeter: number                          // seconds that it has rocked on its side, -1 once it has fallen or lies still
  rears: number                           // 1 while its tail or its nose is up from a blow against a wall
  left: number                            // radians that a guided roll still has to turn before it lands
}

export function createFlight(): Flight {
  return {
    flying: false, roadJump: false, asleep: false, x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0,
    age: 0, still: 0, touching: false, altitude: 0, launches: 0,
    slams: 0, slam: 0, slamX: 0, slamY: 0, slamZ: 0, rub: 0, rubX: 0, rubY: 0, rubZ: 0, dug: 0, toPitch: 0, toRoll: 0, toYaw: 0, teeter: 0, rears: 0, left: 0,
  }
}

// What the box shares with the driving model. Both keep the speed of the car in the same three numbers.
export type Vehicle = { seed: number; kerbCount: number; kerbX: number; kerbZ: number; model?: CarModel } & Pick<Suspension, 'ground' | 'terrain' | 'wheels' | 'bodyY' | 'pitch' | 'roll' | 'verticalSpeed' | 'pitchRate' | 'rollRate'
  | 'airborne' | 'flightTime' | 'landingSpeed' | 'landingCount' | 'grip' | 'shovePitch' | 'shoveRoll' | 'shoveUp' | 'sway'> & {
  point: TrackPoint; heading: number; sideslip: number; yawRate: number
  speed: number; forwardSpeed: number; vx: number; vz: number
  flight: Flight
}

// The axes of the body in the world, right, up and back, in the columns of a matrix.
const m = new Float64Array(9)

function turn({ qx, qy, qz, qw }: Flight) {
  m[0] = 1 - 2 * (qy * qy + qz * qz); m[1] = 2 * (qx * qy - qw * qz); m[2] = 2 * (qx * qz + qw * qy)
  m[3] = 2 * (qx * qy + qw * qz); m[4] = 1 - 2 * (qx * qx + qz * qz); m[5] = 2 * (qy * qz - qw * qx)
  m[6] = 2 * (qx * qz - qw * qy); m[7] = 2 * (qy * qz + qw * qx); m[8] = 1 - 2 * (qx * qx + qy * qy)
}

// The attitude of the springs as a quaternion, in the order of turns that the renderer uses.
function attitude(flight: Flight, heading: number, pitch: number, roll: number) {
  const yaw = -Math.PI / 2 - heading
  const c1 = Math.cos(pitch / 2), s1 = Math.sin(pitch / 2), c2 = Math.cos(yaw / 2), s2 = Math.sin(yaw / 2), c3 = Math.cos(roll / 2), s3 = Math.sin(roll / 2)
  flight.qx = s1 * c2 * c3 + c1 * s2 * s3
  flight.qy = c1 * s2 * c3 - s1 * c2 * s3
  flight.qz = c1 * c2 * s3 - s1 * s2 * c3
  flight.qw = c1 * c2 * c3 + s1 * s2 * s3
}

export type Place = { x: number; y: number; z: number }

// Where a point of the car is in the world, whoever is in charge.
export function toWorld(car: Vehicle, x: number, y: number, z: number, out: Place) {
  const { flight } = car
  if (!flight.flying) attitude(flight, car.heading, car.pitch, car.roll)
  turn(flight)
  out.x = car.point[0] + m[0] * x + m[1] * y + m[2] * z
  out.y = car.bodyY + m[3] * x + m[4] * y + m[5] * z
  out.z = car.point[1] + m[6] * x + m[7] * y + m[8] * z
  return out
}

// A direction of the car in the world.
export function toWay(car: Vehicle, x: number, y: number, z: number, out: Place) {
  const { flight } = car
  if (!flight.flying) attitude(flight, car.heading, car.pitch, car.roll)
  turn(flight)
  out.x = m[0] * x + m[1] * y + m[2] * z
  out.y = m[3] * x + m[4] * y + m[5] * z
  out.z = m[6] * x + m[7] * y + m[8] * z
  return out
}

// A place in the world as a point of a flying car, and a direction in the world as one of the car.
export function toCar({ flight }: Vehicle, x: number, y: number, z: number, out: Place) {
  turn(flight)
  const dx = x - flight.x, dy = y - flight.y, dz = z - flight.z
  out.x = m[0] * dx + m[3] * dy + m[6] * dz
  out.y = m[1] * dx + m[4] * dy + m[7] * dz + centre
  out.z = m[2] * dx + m[5] * dy + m[8] * dz
  return out
}

const spin = new Float64Array(3)

// Turn an angular momentum into a rate of turn, in world axes.
function spinOf(lx: number, ly: number, lz: number) {
  const a = (m[0] * lx + m[3] * ly + m[6] * lz) / inertia[0]
  const b = (m[1] * lx + m[4] * ly + m[7] * lz) / inertia[1]
  const c = (m[2] * lx + m[5] * ly + m[8] * lz) / inertia[2]
  spin[0] = m[0] * a + m[1] * b + m[2] * c
  spin[1] = m[3] * a + m[4] * b + m[5] * c
  spin[2] = m[6] * a + m[7] * b + m[8] * c
}

// And back. The axes of the box have to be up to date for both.
function momentumOf(wx: number, wy: number, wz: number) {
  const a = (m[0] * wx + m[3] * wy + m[6] * wz) * inertia[0]
  const b = (m[1] * wx + m[4] * wy + m[7] * wz) * inertia[1]
  const c = (m[2] * wx + m[5] * wy + m[8] * wz) * inertia[2]
  spin[0] = m[0] * a + m[1] * b + m[2] * c
  spin[1] = m[3] * a + m[4] * b + m[5] * c
  spin[2] = m[6] * a + m[7] * b + m[8] * c
}

// Energy of the motion per kilogram, in J.
function motion(car: Vehicle) {
  const { wx, wy, wz } = car.flight
  momentumOf(wx, wy, wz)
  return (car.vx ** 2 + car.verticalSpeed ** 2 + car.vz ** 2 + wx * spin[0] + wy * spin[1] + wz * spin[2]) / 2
}

export function energyOf(car: Vehicle, gravity = flightGravity) {
  turn(car.flight)
  return motion(car) + gravity * car.flight.y
}

// Hand the car from its springs to the box, just as it stands and moves.
export function takeOff(car: Vehicle, roadJump = false) {
  const { flight, heading, pitch, pitchRate, rollRate } = car
  if (flight.flying) return
  attitude(flight, heading, pitch, car.roll)
  turn(flight)
  flight.x = car.point[0] + m[1] * centre
  flight.y = car.bodyY + m[4] * centre
  flight.z = car.point[1] + m[7] * centre
  flight.wx = -Math.sin(heading) * pitchRate + m[2] * rollRate
  flight.wy = -car.yawRate + m[5] * rollRate
  flight.wz = Math.cos(heading) * pitchRate + m[8] * rollRate
  flight.flying = true
  flight.roadJump = roadJump
  flight.asleep = flight.touching = false
  flight.age = flight.still = flight.rub = flight.dug = flight.left = flight.teeter = flight.rears = 0
  flight.stunt = undefined
  flight.launches++
  car.shovePitch = car.shoveRoll = car.shoveUp = car.sway = 0
  car.airborne = true
  car.grip = 0
}

// Give the box the rates of turn that the springs talk about: the rise of the nose, the rise of the right side, and the turn of the heading.
export function setRates(car: Vehicle, pitchRate: number, rollRate: number, yawRate: number) {
  const { flight, heading } = car
  turn(flight)
  flight.wx = -Math.sin(heading) * pitchRate + m[2] * rollRate
  flight.wy = -yawRate + m[5] * rollRate
  flight.wz = Math.cos(heading) * pitchRate + m[8] * rollRate
}

// Throw up the end away from a wall that has stopped the car. `pitchRate` is below 0 when the tail goes up.
// With a `twist` it turns half round on its nose and falls on its roof.
export function rearUp(car: Vehicle, pitchRate: number, yawRate: number, up: number, twist: number) {
  takeOff(car)
  setRates(car, pitchRate, 0, yawRate)
  car.verticalSpeed = Math.max(car.verticalSpeed, up)
  car.flight.toRoll = twist
  car.flight.left = Math.abs(twist) && Math.PI
  car.flight.rears = 1
}

// Lay a flying car over to one side, for the lab and the tests. `roll` is in radians, positive with its right side up.
export function setAttitude(car: Vehicle, roll: number) {
  attitude(car.flight, car.heading, 0, roll)
  Object.assign(car.flight, { wx: 0, wy: 0, wz: 0 })
}

const rollsOn = ({ stunt }: Flight) => stunt === 'barrel' || stunt === 'corkscrew'

// Throw a car that has just taken off into one of the stunts. `side` is 1 when its right side goes up.
export function perform(car: Vehicle, stunt: Stunt, side: number, seed: number) {
  const { flight } = car, vary = .9 + .2 * detail(seed, 0, 40), rate = Math.abs(car.yawRate) > 1 ? Math.sign(car.yawRate) : car.yawRate
  // Thrown sideways it already lies across its way. Otherwise it turns until it does.
  const across = Math.abs(car.vz * Math.cos(car.heading) - car.vx * Math.sin(car.heading)) > .6 * Math.hypot(car.vx, car.vz)
  flight.stunt = stunt
  flight.toPitch = flight.toRoll = flight.toYaw = 0
  const climb = { barrel: 4.7, flip: 5.8, corkscrew: 5.8, side: 3.6, roof: 4.2, hero: 6.4, teeter: 3.6 }[stunt]
  car.verticalSpeed = Math.max(car.verticalSpeed, climb * vary)
  const wind = (pitch: number, roll: number, yaw: number) => {
    flight.toPitch = pitch * vary
    flight.toRoll = roll * vary
    flight.toYaw = yaw
  }
  if (rollsOn(flight)) {
    // One to four rolls, by its speed. Most end on the wheels, some on the roof or a side.
    const rolls = 1 + Math.floor(Math.min(3, car.speed / 13) * (.55 + .45 * detail(seed, 0, 43))), end = detail(seed, 0, 44)
    flight.left = side * 2 * Math.PI * (rolls + (end < .55 ? 0 : end < .85 ? .5 : .25))
  }
  if (stunt === 'flip') flight.left = 1.9 * Math.PI
  if (stunt === 'barrel') wind(across ? 0 : .3, side * 6.2, across ? .2 * rate : side * -1.1)
  // The nose digs in and the tail goes over it, the way the car rolls.
  else if (stunt === 'flip') wind(-Math.sign(car.forwardSpeed || 1) * 5.4, .3 * side, .3 * rate)
  else if (stunt === 'corkscrew') wind(1.7, side * 5.4, side * -1.6)
  else flight.left = side * { side: .5, roof: 1, hero: 2, teeter: .5 }[stunt] * Math.PI
}

// Seconds in which a stunt gathers its spin.
const winding = .3

// Seconds of rocking on its side, and the time that one swing there and back takes.
const rocking = { seconds: 2.2, swing: 1.1 }

// A car that comes to a stop on its side may balance on the edge, rock on it and fall over. Returns whether it does.
function balance(car: Vehicle, dt: number) {
  const { flight } = car
  if (!flight.teeter) {
    const slow = flight.touching && flight.age > 1 && Math.hypot(car.vx, car.verticalSpeed, car.vz) < 1.2 && Math.hypot(flight.wx, flight.wy, flight.wz) < 1
    if (!slow || Math.abs(m[4]) > .45 || Math.abs(m[5]) > .35) return false
    const rocks = flight.stunt === 'teeter' || flight.stunt !== 'side' && detail(car.seed, flight.launches, 47) < .35
    flight.teeter = rocks ? dt : -1
    flight.left = 0
  }
  if (flight.teeter < 0) return false
  flight.teeter += dt
  const side = Math.sign(car.roll), over = detail(car.seed, flight.launches, 48) < .6 ? -1 : 1 // back on its wheels or over on its roof
  const past = flight.teeter - rocking.seconds
  let rate: number
  // Every swing goes a little further, until one goes too far.
  if (past < 0) rate = .8 * (.3 + .7 * flight.teeter / rocking.seconds) * Math.sin(2 * Math.PI * flight.teeter / rocking.swing)
  else {
    const fallen = over < 0 ? Math.abs(car.roll) < .9 : Math.abs(car.roll) > 2.3
    if (fallen || past > 2) {
      flight.teeter = -1
      return false
    }
    rate = Math.min(2.2, .5 + 2 * past)
  }
  setRates(car, .5 * car.pitchRate, side * over * rate, .9 * car.yawRate)
  return true
}

// Radians from the heading to the way it goes.
const wayOff = ({ vx, vz, heading }: Vehicle) => Math.atan2(vz * Math.cos(heading) - vx * Math.sin(heading), vx * Math.cos(heading) + vz * Math.sin(heading))

// How much of the tipping a car is spared at a speed in m/s: all of it up to 130 km/h, and none from 185.
export const steadiness = (pace: number) => Math.max(0, Math.min(1, (185 - pace * 3.6) / 55))

// A car that comes down more or less upright straightens out, so that its wheels take the fall. One that is rolling goes on.
function straighten(car: Vehicle, dt: number) {
  const { flight, pitch, roll } = car
  if (flight.touching || flight.stunt || car.verticalSpeed > 0 || Math.cos(pitch) * Math.cos(roll) < .6 || Math.abs(car.rollRate) > 1 || Math.abs(car.pitchRate) > 2) return
  const share = steadiness(Math.hypot(car.vx, car.vz)) * (1 - Math.exp(-4 * dt))
  // The nose may stay up a little: a vault comes down on its rear wheels first.
  const nose = Math.max(-.05, Math.min(.2, pitch)) - pitch
  setRates(car, car.pitchRate + share * (1.5 * nose - car.pitchRate), car.rollRate - share * (1.5 * roll + car.rollRate), car.yawRate)
}

// Turn a guided roll so that it is through when the car comes down, faster at first.
function guide(car: Vehicle, dt: number, below: number) {
  const { flight } = car
  if (flight.rears) {
    // Turn about its length while it stands steep.
    if (flight.left && (Math.abs(m[5]) > .78 || flight.left < 3)) {
      const more = flight.toRoll - (flight.wx * m[2] + flight.wy * m[5] + flight.wz * m[8])
      flight.wx += more * m[2]
      flight.wy += more * m[5]
      flight.wz += more * m[8]
      flight.left = Math.max(0, flight.left - Math.abs(flight.toRoll) * dt)
      if (!flight.left) flight.toRoll = 0
    }
    return
  }
  if (balance(car, dt)) return
  const rolling = rollsOn(flight)
  if (flight.stunt && flight.toPitch + flight.toRoll && flight.age < winding) {
    // It gathers its spin as it rises, or the low side would never clear the ground.
    const share = 1 - Math.exp(-dt / (.4 * winding))
    setRates(car, car.pitchRate + share * (flight.toPitch - car.pitchRate), car.rollRate + share * (flight.toRoll - car.rollRate), car.yawRate + share * (flight.toYaw - car.yawRate))
  }
  if (rolling && flight.left) {
    // Each time it strikes the ground, its speed keeps it rolling until it has done its turns.
    const side = Math.sign(flight.left), left = Math.abs(flight.left), rate = side * car.rollRate
    if (flight.touching && flight.age > winding) {
      const least = 2 + 3.6 * Math.min(1, left / 5)
      if (left > .7 && rate < least) setRates(car, car.pitchRate * Math.exp(-3 * dt), side * (rate + (least - rate) * (1 - Math.exp(-14 * dt))), car.yawRate)
      else if (left < .4) setRates(car, car.pitchRate, car.rollRate * Math.exp(-9 * dt), car.yawRate * Math.exp(-2 * dt))
    }
    flight.left = Math.max(1e-3, left - rate * dt) * side
    return
  }
  if (flight.stunt === 'flip') {
    // Over the level axis across its way, so that it does not hang on its nose or its tail.
    const pace = Math.hypot(car.vx, car.vz)
    if (pace < 3) return
    const ax = car.vz / pace, az = -car.vx / pace, rate = flight.wx * ax + flight.wz * az
    if (flight.touching && flight.left > .9 && rate < 2.8 && flight.age > winding) {
      const more = (2.8 - rate) * (1 - Math.exp(-9 * dt))
      flight.wx += more * ax
      flight.wz += more * az
    }
    flight.left = Math.max(1e-3, flight.left - rate * dt)
    return
  }
  if (flight.touching && flight.age > winding) {
    // It stays the way it came down and slides.
    if (flight.stunt === 'side' || flight.stunt === 'roof') setRates(car, car.pitchRate, car.rollRate * Math.exp(-7 * dt), car.yawRate * Math.exp(-1.5 * dt))
    flight.left = 0
  }
  if (!flight.left) return straighten(car, dt)
  // The centre of a car on its side or its roof lies higher.
  const drop = flight.y - below - .9, rest = Math.max(.05, (car.verticalSpeed + Math.sqrt(Math.max(0, car.verticalSpeed ** 2 + 2 * flightGravity * drop))) / flightGravity)
  const rate = 1.35 * flight.left / rest
  flight.left -= rate * dt
  // The hero comes down with its nose along its way, so that its tyres catch it.
  const astray = flight.stunt === 'hero' ? wayOff(car) : 0
  setRates(car, -1.35 * car.pitch / Math.max(.2, rest), rate, .94 * car.yawRate + .06 * 1.6 * astray / Math.max(.3, rest))
}

// m/s sideways from which a wheel that catches on something throws the car over it.
const tripping = { kerb: 13, soft: 25 }

// The low outer edge of a car that slides sideways stops, and the rest goes on over it. `aside` is its speed to the right.
function trip(car: Vehicle, aside: number, share: number, seed: number) {
  const { flight } = car, { plan } = flight, side = Math.sign(aside), sin = Math.sin(car.heading), cos = Math.cos(car.heading)
  const stunt = plan ?? (Math.abs(aside) > 22 + 15 * detail(seed, 0, 45) ? 'barrel' : Math.abs(aside) > 19 && detail(seed, 0, 46) < .1 ? 'hero' : undefined)
  takeOff(car)
  const stop = (stunt ? .5 : 1) * share * aside, reach = .8 * side
  push(car, -sin * reach, -.42, cos * reach, sin * stop, 0, -cos * stop)
  car.verticalSpeed += Math.min(2.8, .8 + .09 * Math.abs(aside))
  flight.plan = undefined
  if (stunt) perform(car, stunt, -side, seed)
}

// Look for a cause to roll over while the springs carry the car. `kerbs` is the count before this tick.
export function stumble(car: Vehicle, kerbs: number, dt: number) {
  const { flight } = car, sin = Math.sin(car.heading), cos = Math.cos(car.heading), aside = car.vz * cos - car.vx * sin, pace = Math.abs(aside)
  if (pace < tripping.kerb) {
    flight.dug = 0
    return
  }
  const seed = (car.seed + car.kerbCount * 7919 + flight.launches * 104729) >>> 0
  if (car.kerbCount !== kerbs && (car.kerbX || car.kerbZ)) {
    // Only an edge that lies across the slide holds the wheels.
    const across = Math.abs(car.kerbZ * cos - car.kerbX * sin) / Math.hypot(car.kerbX, car.kerbZ)
    if (pace * across > tripping.kerb) return trip(car, aside, .34 + .14 * detail(seed, 0, 41), seed)
  }
  let loose = 0, digging = 0
  for (const wheel of car.wheels) if (wheel.right * aside > 0 && surfaces[wheel.surface].loose) {
    loose++
    if (wheel.load) digging++
  }
  // Rough ground shakes a wheel off for a moment. The furrow goes on, as long as both wheels run over soft ground.
  flight.dug = loose === 2 && pace > tripping.soft ? flight.dug + pace * dt * digging / 2 : 0
  if (flight.dug > 4 + 5 * detail(seed, 0, 42)) trip(car, aside, .3 + .1 * detail(seed, 0, 41), seed)
}

// Everybody else reads the pose and the motion from the drive. Keep them in step with the box.
function report(car: Vehicle) {
  const { flight } = car, { wx, wy, wz } = flight
  turn(flight)
  car.point = [flight.x - m[1] * centre, flight.z - m[7] * centre]
  car.bodyY = flight.y - m[4] * centre
  const fx = -m[2], fy = -m[5], fz = -m[8]
  // Standing on its nose or tail, the car has no heading. Keep the last one.
  if (Math.hypot(fx, fz) > .05) car.heading += Math.atan2(Math.cos(car.heading) * fz - Math.sin(car.heading) * fx, Math.cos(car.heading) * fx + Math.sin(car.heading) * fz)
  car.pitch = Math.asin(Math.max(-1, Math.min(1, fy)))
  car.roll = Math.atan2(m[3], m[4])
  const cos = Math.cos(car.heading), sin = Math.sin(car.heading), level = Math.max(.2, Math.cos(car.pitch))
  car.pitchRate = wz * cos - wx * sin
  car.rollRate = -(wx * cos + wz * sin) / level
  car.yawRate = -wy + m[5] * car.rollRate
  car.speed = Math.hypot(car.vx, car.vz)
  car.forwardSpeed = car.vx * cos + car.vz * sin
  car.sideslip = 0
}

// Strike the car at a point given from its centre of mass, in world axes, with a change of speed for the whole car.
// `lever` weighs how much of it turns the car.
export function push(car: Vehicle, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number, lever = 1) {
  const { flight } = car
  turn(flight)
  car.vx += jx
  car.verticalSpeed += jy
  car.vz += jz
  spinOf(lever * (ry * jz - rz * jy), lever * (rz * jx - rx * jz), lever * (rx * jy - ry * jx))
  flight.wx += spin[0]
  flight.wy += spin[1]
  flight.wz += spin[2]
  const rate = Math.hypot(flight.wx, flight.wy, flight.wz)
  if (rate > fastestSpin) {
    flight.wx *= fastestSpin / rate
    flight.wy *= fastestSpin / rate
    flight.wz *= fastestSpin / rate
  }
}
// rad/s. Faster than this a car looks like a toy.
const fastestSpin = 7

// How fast the car turns about its width and about its length, in rad/s. Its turn about the upright axis is left out.
export function tiltOf(car: Vehicle, out: { pitch: number; roll: number }) {
  const { flight } = car
  turn(flight)
  out.pitch = m[0] * flight.wx + m[3] * flight.wy + m[6] * flight.wz
  out.roll = m[2] * flight.wx + m[5] * flight.wy + m[8] * flight.wz
  return out
}

// Take some of that away.
export function calmTilt(car: Vehicle, pitch: number, roll: number) {
  const { flight } = car
  turn(flight)
  flight.wx -= pitch * m[0] + roll * m[2]
  flight.wy -= pitch * m[3] + roll * m[5]
  flight.wz -= pitch * m[6] + roll * m[8]
}

// How easily a push along a direction moves a point of the car, compared with its centre of mass, which gives 1.
export function yieldAt(car: Vehicle, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  turn(car.flight)
  return ease(rx, ry, rz, nx, ny, nz)
}

function ease(rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  const lx = ry * nz - rz * ny, ly = rz * nx - rx * nz, lz = rx * ny - ry * nx
  spinOf(lx, ly, lz)
  return 1 + lx * spin[0] + ly * spin[1] + lz * spin[2]
}

// Where the bodywork can touch the ground, in body space: the bumpers, the belt line and the edges of the roof.
const corners: readonly (readonly [number, number, number])[] = [
  [-.84, .32, -2.02], [.84, .32, -2.02], [-.84, .32, 2.02], [.84, .32, 2.02],
  [-.86, .92, -1.9], [.86, .92, -1.9], [-.86, .92, 1.9], [.86, .92, 1.9],
  [-.91, .7, -1.22], [.91, .7, -1.22], [-.91, .7, 1.22], [.91, .7, 1.22],
  [-.7, 1.48, -.38], [.7, 1.48, -.38], [-.7, 1.48, 1.32], [.7, 1.48, 1.32],
]
const wheels = 4, points = wheels + corners.length
// Sheet metal slides and gives nothing back. A tyre rolls forwards and holds on sideways, hard enough to trip the car.
const metal = { friction: .58, bounce: .16 }
const rubber = { friction: 1.5, rolling: .06, bounce: .22 }
// m/s. Anything slower comes to rest without a bounce.
const soft = 1.5
const passes = 6
// Per second, and per metre slid.
const calmer = 1.9, plough = .006
// What each m/s that the ground takes from the fall costs, and the fastest that it can throw the car up, in m/s.
const crush = { spin: .09, speed: .014, rise: 2.2 }

const px = new Float64Array(points), py = new Float64Array(points), pz = new Float64Array(points) // from the centre of mass
const gap = new Float64Array(points), aim = new Float64Array(points)
const held = new Float64Array(points), heldA = new Float64Array(points), heldB = new Float64Array(points)

const missing = -50
function floorAt(car: Vehicle, x: number, z: number, otherwise: number) {
  const height = car.ground(x, z)
  return Number.isFinite(height) && height !== missing ? height : otherwise
}

// The lowest point of each tyre and every corner, from the centre of mass, with their distance to the ground.
function measure(car: Vehicle) {
  const { flight } = car
  turn(flight)
  // A disc on its axle reaches down along the part of the vertical that lies in its plane.
  const flat = Math.sqrt(Math.max(1e-6, 1 - m[3] * m[3]))
  const dx = m[3] * m[0] / flat, dy = (m[3] * m[3] - 1) / flat, dz = m[3] * m[6] / flat
  const below = floorAt(car, flight.x, flight.z, flight.y - centre)
  // A wheel lying down rests on its side.
  const lean = Math.min(1, Math.abs(m[3]))
  let lowest = Infinity
  for (let i = 0; i < points; i++) {
    let x: number, y: number, z: number
    if (i < wheels) {
      const { ahead, right } = car.wheels[i], out = right + Math.sign(right) * .12 * lean
      x = m[0] * out + m[1] * (tyre - centre) - m[2] * ahead + tyre * dx
      y = m[3] * out + m[4] * (tyre - centre) - m[5] * ahead + tyre * dy
      z = m[6] * out + m[7] * (tyre - centre) - m[8] * ahead + tyre * dz
    } else {
      const corner = corners[i - wheels], up = corner[1] - centre
      x = m[0] * corner[0] + m[1] * up + m[2] * corner[2]
      y = m[3] * corner[0] + m[4] * up + m[5] * corner[2]
      z = m[6] * corner[0] + m[7] * up + m[8] * corner[2]
    }
    px[i] = x
    py[i] = y
    pz[i] = z
    // High up nothing needs the exact ground under every corner.
    gap[i] = flight.y + y - (flight.y - below > 6 ? below : floorAt(car, flight.x + x, flight.z + z, below))
    lowest = Math.min(lowest, gap[i])
  }
  flight.altitude = Math.max(0, lowest)
  return below
}

// The slope of the ground under the car, over the span of its wheels.
const normal = { x: 0, y: 1, z: 0 }
function slope(car: Vehicle, below: number) {
  const { x, z } = car.flight, reach = 1.2
  const dx = (floorAt(car, x + reach, z, below) - floorAt(car, x - reach, z, below)) / (2 * reach)
  const dz = (floorAt(car, x, z + reach, below) - floorAt(car, x, z - reach, below)) / (2 * reach)
  const long = Math.hypot(1, dx, dz)
  normal.x = -dx / long
  normal.y = 1 / long
  normal.z = -dz / long
}

// Change the speed of the car by a push at one of the points, without a check of its spin.
function nudge(car: Vehicle, i: number, jx: number, jy: number, jz: number) {
  const { flight } = car
  car.vx += jx
  car.verticalSpeed += jy
  car.vz += jz
  spinOf(py[i] * jz - pz[i] * jy, pz[i] * jx - px[i] * jz, px[i] * jy - py[i] * jx)
  flight.wx += spin[0]
  flight.wy += spin[1]
  flight.wz += spin[2]
}

// Hold every point that reaches the ground within this tick, and rub it. Repeated passes let the points share the load.
function ground(car: Vehicle, dt: number) {
  const { flight } = car, { x: nx, y: ny, z: nz } = normal
  const { rebound } = carPhysics[car.model ?? 'hatch']
  let any = false, hardest = 0, struck = 0
  for (let i = 0; i < points; i++) {
    held[i] = heldA[i] = heldB[i] = 0
    const ux = car.vx + flight.wy * pz[i] - flight.wz * py[i], uy = car.verticalSpeed + flight.wz * px[i] - flight.wx * pz[i], uz = car.vz + flight.wx * py[i] - flight.wy * px[i]
    const along = ux * nx + uy * ny + uz * nz
    aim[i] = NaN
    if (gap[i] * ny + along * dt >= 0) continue
    any = true
    const bounce = (i < wheels ? rubber.bounce : metal.bounce) * rebound
    // It may still close what is left of the gap.
    aim[i] = along < -soft ? -bounce * along : -Math.max(0, gap[i]) / dt
    if (-along > hardest) {
      hardest = -along
      struck = i
    }
  }
  // The way across the ground in which the wheels roll. Lying on its side the car has none.
  const ax = m[3] * nz - m[6] * ny, ay = m[6] * nx - m[0] * nz, az = m[0] * ny - m[3] * nx
  const rolls = Math.hypot(ax, ay, az)
  let rub = 0, rubbing = 0
  if (any) for (let pass = 0; pass < passes; pass++) for (let i = 0; i < points; i++) {
    if (Number.isNaN(aim[i])) continue
    const rx = px[i], ry = py[i], rz = pz[i]
    let ux = car.vx + flight.wy * rz - flight.wz * ry, uy = car.verticalSpeed + flight.wz * rx - flight.wx * rz, uz = car.vz + flight.wx * ry - flight.wy * rx
    const wanted = (aim[i] - (ux * nx + uy * ny + uz * nz)) / ease(rx, ry, rz, nx, ny, nz)
    const total = Math.max(0, held[i] + wanted), step = total - held[i]
    held[i] = total
    if (step) nudge(car, i, step * nx, step * ny, step * nz)
    // Friction along two ways across the ground. A tyre has one that rolls.
    ux = car.vx + flight.wy * rz - flight.wz * ry; uy = car.verticalSpeed + flight.wz * rx - flight.wx * rz; uz = car.vz + flight.wx * ry - flight.wy * rx
    const down = ux * nx + uy * ny + uz * nz
    ux -= down * nx; uy -= down * ny; uz -= down * nz
    const tyred = i < wheels && rolls > .5
    if (tyred) {
      const tx = ax / rolls, ty = ay / rolls, tz = az / rolls
      const sx = ty * nz - tz * ny, sy = tz * nx - tx * nz, sz = tx * ny - ty * nx
      heldA[i] = rubAlong(car, i, tx, ty, tz, ux, uy, uz, rubber.rolling * total, heldA[i])
      heldB[i] = rubAlong(car, i, sx, sy, sz, ux, uy, uz, rubber.friction * total, heldB[i])
    } else {
      const pace = Math.hypot(ux, uy, uz)
      if (pace < 1e-4) continue
      if (pass === passes - 1 && i >= wheels && total > 0 && pace > rub) {
        rub = pace
        rubbing = i
      }
      const most = Math.max(0, metal.friction * total - heldA[i])
      const tx = ux / pace, ty = uy / pace, tz = uz / pace
      const jt = Math.min(most, pace / ease(rx, ry, rz, tx, ty, tz))
      heldA[i] += jt
      nudge(car, i, -jt * tx, -jt * ty, -jt * tz)
    }
  }
  flight.touching = any
  flight.rub = rub
  if (rub) [flight.rubX, flight.rubY, flight.rubZ] = corners[rubbing - wheels]
  blow.speed = hardest > soft ? hardest : 0
  blow.point = struck
  blow.load = 0
  for (let i = 0; i < points; i++) blow.load += i < wheels ? .6 * held[i] : held[i]
}
// The hardest touch of the last tick, and all that the car took from the fall.
const blow = { speed: 0, point: 0, load: 0 }

function rubAlong(car: Vehicle, i: number, tx: number, ty: number, tz: number, ux: number, uy: number, uz: number, most: number, before: number) {
  const wanted = -(ux * tx + uy * ty + uz * tz) / ease(px[i], py[i], pz[i], tx, ty, tz)
  const total = Math.max(-most, Math.min(most, before + wanted)), step = total - before
  if (step) nudge(car, i, step * tx, step * ty, step * tz)
  return total
}

// Move the box along its speed and turn it, keeping its angular momentum.
function advance(car: Vehicle, dt: number) {
  const { flight } = car
  flight.x += car.vx * dt
  flight.y += car.verticalSpeed * dt
  flight.z += car.vz * dt
  const { wx, wy, wz, qx, qy, qz, qw } = flight
  if (!wx && !wy && !wz) return
  turn(flight)
  momentumOf(wx, wy, wz)
  const lx = spin[0], ly = spin[1], lz = spin[2], before = wx * lx + wy * ly + wz * lz
  const h = dt / 2
  let x = qx + h * (wx * qw + wy * qz - wz * qy), y = qy + h * (wy * qw + wz * qx - wx * qz)
  let z = qz + h * (wz * qw + wx * qy - wy * qx), w = qw - h * (wx * qx + wy * qy + wz * qz)
  const long = Math.hypot(x, y, z, w)
  flight.qx = x / long
  flight.qy = y / long
  flight.qz = z / long
  flight.qw = w / long
  turn(flight)
  spinOf(lx, ly, lz)
  const after = spin[0] * lx + spin[1] * ly + spin[2] * lz, keep = after > before ? Math.sqrt(before / after) : 1
  flight.wx = spin[0] * keep
  flight.wy = spin[1] * keep
  flight.wz = spin[2] * keep
}

// Radians from the slope of the ground within which the springs can take the car back, and the rates and the sideways speed that they stand.
const upright = { pitch: .5, roll: .42, spin: 3.2, turn: 5, aside: 36 }
const droop = .12, bump = .09

// A free roll may be under way before the first roof impact.
export function tumbling(car: Vehicle) {
  return car.flight.flying && (!!car.flight.stunt || !!car.flight.rears ||
    Math.abs(car.roll) > upright.roll || Math.abs(car.pitch) > upright.pitch ||
    Math.abs(car.rollRate) > upright.spin || Math.abs(car.pitchRate) > upright.spin)
}

// Whether the car stands, or is about to land, on its wheels.
function lands(car: Vehicle) {
  const { flight } = car
  if (flight.stunt && flight.age < winding) return false
  // It has turns left to do, and the speed for them.
  if (rollsOn(flight) && Math.abs(flight.left) > .8 && Math.hypot(car.vx, car.vz) > 4) return false
  const { x: nx, y: ny, z: nz } = normal
  if (m[1] * nx + m[4] * ny + m[7] * nz < .8) return false
  // How far the nose and the right side point out of the ground.
  const nose = -(m[2] * nx + m[5] * ny + m[8] * nz), right = m[0] * nx + m[3] * ny + m[6] * nz
  // An end that is up comes all the way down first.
  if (flight.rears && (flight.age < winding || Math.abs(nose) > .15)) return false
  if (Math.abs(nose) > Math.sin(upright.pitch) || Math.abs(right) > Math.sin(upright.roll)) return false
  const { wx, wy, wz } = flight
  const pitchRate = m[0] * wx + m[3] * wy + m[6] * wz, rollRate = m[2] * wx + m[5] * wy + m[8] * wz
  if (Math.abs(pitchRate) > upright.spin || Math.abs(rollRate) > upright.spin || Math.abs(wy) > upright.turn) return false
  // It is still rolling away from its wheels.
  if (flight.stunt !== 'hero' && Math.abs(rollRate) > 1.2 && right * rollRate >= 0) return false
  // Sideways at speed, the tyres would trip it.
  if (Math.abs(m[0] * car.vx + m[6] * car.vz) > upright.aside) return false
  for (let i = 0; i < wheels; i++) {
    const { right: across, ahead } = car.wheels[i]
    const y = m[3] * across - m[4] * centre - m[5] * ahead, x = m[0] * across - m[1] * centre - m[2] * ahead, z = m[6] * across - m[7] * centre - m[8] * ahead
    // A wheel on its way up does not land.
    if (car.verticalSpeed + wz * x - wx * z + car.vx * nx + car.vz * nz > 0) continue
    if (flight.y + y - droop * m[4] <= floorAt(car, flight.x + x, flight.z + z, -Infinity)) return true
  }
  return false
}

const widest = 1.4

// Give the car back to its springs and its tyres. They take the fall as the blow of a landing.
function touchDown(car: Vehicle) {
  const { flight, heading } = car, cos = Math.cos(heading), sin = Math.sin(heading)
  report(car)
  const ahead = car.vx * cos + car.vz * sin, right = car.vz * cos - car.vx * sin, sign = ahead < 0 ? -1 : 1
  car.speed = Math.hypot(ahead, right)
  // Almost still, its way means nothing, and it must not turn the car.
  const slip = flight.rears && car.speed < 1 ? 0 : Math.atan2(sign * right, sign * ahead)
  car.sideslip = Math.max(-widest, Math.min(widest, slip))
  if (car.sideslip !== slip) car.speed *= Math.cos(Math.abs(slip) - widest)
  car.forwardSpeed = sign * car.speed * Math.cos(car.sideslip)
  car.vx = sign * car.speed * Math.cos(heading + car.sideslip)
  car.vz = sign * car.speed * Math.sin(heading + car.sideslip)
  for (const wheel of car.wheels) {
    const x = car.point[0] + wheel.ahead * cos - wheel.right * sin, z = car.point[1] + wheel.ahead * sin + wheel.right * cos
    wheel.height = floorAt(car, x, z, car.bodyY)
    wheel.recovering = false
    wheel.kerb = wheel.sink = 0
    wheel.x = x
    wheel.z = z
  }
  flight.flying = flight.asleep = false
  flight.rub = flight.altitude = 0
  car.grip = 0
  car.flightTime = 0
  car.landingCount++
  car.landingSpeed = Math.max(0, -car.verticalSpeed) + .8 * Math.abs(car.pitchRate) + .5 * Math.abs(car.rollRate)
  // Tired springs let a hard landing sink in and rebound.
  car.sway = Math.max(car.sway, Math.min(.75, .12 * Math.max(0, -car.verticalSpeed)) * carPhysics[car.model ?? 'hatch'].rebound)
}

// How the wheels hang: at the end of their travel in the air, and pushed up where they touch.
function hang(car: Vehicle, dt: number) {
  const reach = Math.max(.3, Math.abs(m[4]))
  for (let i = 0; i < wheels; i++) {
    const wheel = car.wheels[i]
    const wanted = m[4] > .3 ? Math.max(-droop, Math.min(bump, -gap[i] / reach)) : -.04
    wheel.offset += Math.max(-1.6 * dt, Math.min(9 * dt, wanted - wheel.offset))
    wheel.contact = false
    wheel.load = wheel.skid = wheel.slip = 0
  }
}

// Give a car that comes down on its wheels back to the driving model, which then takes this tick.
export function landed(car: Vehicle) {
  if (car.flight.asleep) return false
  const below = measure(car)
  if (car.flight.altitude > 1.5) return false
  slope(car, below)
  if (!lands(car)) return false
  touchDown(car)
  return true
}

// A car that stood on one end falls over the way it leans, and it never rests on an edge.
// The crumpled metal under it takes much of its spin, so the fall gets a hand.
function fallOver(car: Vehicle, dt: number, pace: number) {
  const { flight } = car, end = Math.abs(m[5]), lean = Math.hypot(m[2], m[8])
  let ax = 0, ay = 0, az = 0, push = 0, least = 0
  // What is left of its turn would set it upright again.
  if (end > .5) flight.wy *= Math.exp(-5 * dt)
  if (end > .1 && lean <= .02) {
    // In perfect balance it goes over on its roof side.
    ax = m[0]
    az = m[6]
    push = 5
    least = .7
  } else if (end > .1) {
    // Across the way that the high end leans.
    const down = Math.sign(m[5]) / lean
    ax = down * m[8]
    az = -down * m[2]
    push = end > .5 ? 5 : 2.6 * lean
    least = end > .5 ? .7 : 0
  }
  const falling = flight.wx * ax + flight.wz * az
  // It rises first, and this waits for the top.
  if (push && falling > (least ? -.3 : 0) && falling < 2.4) {
    const more = Math.max(least - falling, push * dt)
    flight.wx += more * ax
    flight.wz += more * az
  }
  // Down on an edge, it rolls on to its wheels or its roof. Flat on its side it may stay.
  if (end > .5 || pace > 1 || Math.abs(m[4]) < .2 || Math.abs(m[4]) > .93) return
  const side = -Math.sign(m[4] * m[3])
  ax = side * m[2]
  ay = side * m[5]
  az = side * m[8]
  const rolling = flight.wx * ax + flight.wy * ay + flight.wz * az
  if (rolling < 1.8) {
    const more = Math.max(.6 - rolling, 5 * dt)
    flight.wx += more * ax
    flight.wy += more * ay
    flight.wz += more * az
  }
}

// One tick of the car off its wheels. `steps` cuts its way into pieces, and `meet` looks for obstacles after each.
export function stepFlight(car: Vehicle, dt: number, steps = 1, meet?: (car: Vehicle) => void) {
  const { flight } = car
  if (flight.asleep) return
  flight.age += dt
  car.flightTime += dt
  const below = measure(car)
  slope(car, below)
  guide(car, dt, below)
  const gravity = flightGravity + (flight.roadJump ? crestDownforce(car.model ?? 'hatch', car.speed) : 0)
  const before = energyOf(car, gravity)
  car.verticalSpeed -= gravity * dt
  // The air holds back a car at speed, and its long body turns against it.
  const air = 1 - .0006 * Math.hypot(car.vx, car.verticalSpeed, car.vz) * dt, swirl = Math.exp(-.12 * dt)
  car.vx *= air
  car.verticalSpeed *= air
  car.vz *= air
  // A slow rise of the nose dies away, so a vault comes down on its tyres. A flip keeps going.
  const nose = m[0] * flight.wx + m[3] * flight.wy + m[6] * flight.wz, calm = Math.abs(nose) < 2 && !flight.rears ? 1 - Math.exp(-calmer * dt) : 0
  flight.wx = (flight.wx - calm * nose * m[0]) * swirl
  flight.wy = (flight.wy - calm * nose * m[3]) * swirl
  flight.wz = (flight.wz - calm * nose * m[6]) * swirl
  const lay = flight.touching
  ground(car, dt)
  if (flight.rub) {
    // Bodywork ploughs, the more the faster it slides.
    const drag = 1 - plough * flight.rub * dt
    car.vx *= drag
    car.vz *= drag
  }
  if (flight.rears && flight.touching) {
    // A broken nose digs in, so the car does not roll far from the wall.
    const pace = Math.hypot(car.vx, car.vz), slower = Math.max(0, 1 - 6 * dt / (pace || 1))
    car.vx *= slower
    car.vz *= slower
  }
  if (blow.load > 0) {
    // Sheet metal that gives way swallows spin and speed, and it never throws the car back up like a ball.
    const spun = Math.exp(-crush.spin * blow.load), slowed = Math.exp(-crush.speed * blow.load)
    car.vx *= slowed
    car.vz *= slowed
    flight.wx *= spun
    flight.wy *= spun
    flight.wz *= spun
    if (car.verticalSpeed > crush.rise) car.verticalSpeed = crush.rise + .25 * (car.verticalSpeed - crush.rise)
  }
  if (blow.speed > (lay ? 2.5 : 0)) {
    flight.slams++
    flight.slam = blow.speed
    if (blow.point < wheels) {
      const { ahead, right } = car.wheels[blow.point]
      flight.slamX = right
      flight.slamY = 0
      flight.slamZ = -ahead
    } else [flight.slamX, flight.slamY, flight.slamZ] = corners[blow.point - wheels]
  }
  // What an obstacle does may add, because a stone that is torn out throws the car up.
  let given = 0
  for (let i = 0; i < steps; i++) {
    advance(car, dt / steps)
    if (!meet) continue
    const had = energyOf(car, gravity)
    meet(car)
    given += Math.max(0, energyOf(car, gravity) - had)
  }
  measure(car)
  let deepest = 0
  for (let i = 0; i < points; i++) deepest = Math.min(deepest, gap[i])
  if (deepest < -.012) flight.y += Math.min(-deepest - .012, .8 * dt)
  // Whatever the ground did, it may not add to the motion.
  const height = gravity * flight.y, moving = motion(car)
  if (moving + height > before + given) {
    const keep = Math.sqrt(Math.max(0, before + given - height) / moving)
    car.vx *= keep
    car.verticalSpeed *= keep
    car.vz *= keep
    flight.wx *= keep
    flight.wy *= keep
    flight.wz *= keep
  }
  hang(car, dt)
  report(car)
  // Settle.
  const pace = Math.hypot(car.vx, car.verticalSpeed, car.vz), rate = Math.hypot(flight.wx, flight.wy, flight.wz)
  // A twist that never stood steep enough to begin is off.
  if (flight.rears && flight.touching && (!flight.left || flight.left > 3 && flight.age > 1)) fallOver(car, dt, pace)
  flight.still = flight.touching && pace < .25 && rate < .25 ? flight.still + dt : 0
  if (flight.still > .35) {
    flight.asleep = true
    flight.rub = 0
    car.vx = car.vz = car.verticalSpeed = car.speed = car.forwardSpeed = 0
    car.yawRate = car.pitchRate = car.rollRate = flight.wx = flight.wy = flight.wz = 0
  }
}
