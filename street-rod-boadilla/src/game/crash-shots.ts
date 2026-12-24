// The angles from which the director shows a crash, and whether one can see the car from there. They follow the picture, not the simulation.
import { kinds, type Kind, type Obstacle, type Obstacles } from './collision.ts'
import type { Cause } from './endings.ts'

export type AngleId = 'tracking' | 'ahead' | 'object' | 'overhead' | 'wheel' | 'orbit'
export type Point = { x: number; y: number; z: number }

// What the camera looks at: the middle of the car, its nose as a unit vector, and what it struck.
export type Subject = {
  x: number; y: number; z: number
  noseX: number; noseY: number; noseZ: number
  speed: number
  struck: boolean; post: boolean; gave: boolean; hitX: number; hitZ: number // a blow against something that stood there, whether it came out, and its place
  run: number                             // the obstacle that it struck, which may stand in the picture
}

// The place of one shot. Everything is measured from where the car was at the cut, along the way it went and to one side of it.
export type Setup = { angle: AngleId; side: -1 | 1; far: number; x: number; y: number; z: number; wayX: number; wayZ: number; turn: number } // `turn`: radians at which an orbit begins, or metres ahead of the car

type Angle = {
  lens: number                            // degrees, the narrowest. It widens to keep the car and what it hits in the picture
  fits: Partial<Record<Cause, number>>    // its weight on the blow, by the cause of the crash
  later: number                           // its weight on the beats after that
  sides: readonly number[]                // multiples of its distance that are tried in turn
  eye(setup: Setup, now: Subject, age: number, out: Point): void
}

const place = ({ x, z, wayX, wayZ }: Setup, along: number, aside: number, y: number, out: Point) => {
  out.x = x + along * wayX - aside * wayZ
  out.z = z + along * wayZ + aside * wayX
  out.y = y
}
const past = ({ x, z, wayX, wayZ }: Setup, now: Point) => (now.x - x) * wayX + (now.z - z) * wayZ
const across = ({ x, z, wayX, wayZ }: Setup, now: Point) => (now.z - z) * wayX - (now.x - x) * wayZ

export const angles: Record<AngleId, Angle> = {
  // Beside the car, on rails along its way.
  tracking: {
    lens: 44, fits: { square: 3, embed: 2, stunt: 3, rolled: 3, lostWheel: 2, radiator: 2 }, later: 2, sides: [1, .78, 1.3],
    eye: (setup, now, age, out) => place(setup, past(setup, now) - .6, setup.side * (6.6 * setup.far - .2 * Math.min(age, 3)) + .5 * across(setup, now), now.y + .55, out),
  },
  // Low and in front of it, looking back as it comes.
  ahead: {
    lens: 30, fits: { square: 1.5, stunt: 3, rolled: 2, lostWheel: 3, radiator: 3 }, later: 1.5, sides: [1, .7, 1.4],
    eye: (setup, _, age, out) => place(setup, setup.far * setup.turn, setup.side * 3.1, setup.y + .12 - .05 * Math.min(2, age), out),
  },
  // From what it hits: along the face of a wall, or past the post into the windscreen.
  object: {
    lens: 50, fits: { square: 4, embed: 4 }, later: 0, sides: [1, .75, 1.35],
    eye(setup, now, _, out) {
      const along = (now.hitX - setup.x) * setup.wayX + (now.hitZ - setup.z) * setup.wayZ, aside = (now.hitZ - setup.z) * setup.wayX - (now.hitX - setup.x) * setup.wayZ
      if (now.post) place(setup, along + 3.1 * setup.far, aside + setup.side * (now.gave ? 2.3 : 1.5), setup.y + .75, out)
      else place(setup, along - 1.15, aside + setup.side * (4.3 * setup.far), setup.y + .85, out)
    },
  },
  overhead: {
    lens: 46, fits: { square: .7, embed: .6, stunt: 1.2, rolled: 1.5, lostWheel: 1, radiator: .8 }, later: 1.5, sides: [1, .75, 1.25],
    eye: (setup, now, age, out) => place(setup, past(setup, now) - 3.4, across(setup, now) + setup.side * 1.6, setup.y + 10.5 * setup.far + .35 * Math.min(age, 4), out),
  },
  // On the ground beside the slide, close to the wheels.
  wheel: {
    lens: 62, fits: { stunt: 2, rolled: 2.5, lostWheel: 4, radiator: .8 }, later: 1.5, sides: [1, 1.35],
    eye: (setup, now, _, out) => place(setup, past(setup, now) + 2.5, across(setup, now) + setup.side * 3.1 * setup.far, setup.y - .12, out),
  },
  // Slowly round a car that tumbles or lies there.
  orbit: {
    lens: 44, fits: {}, later: 4, sides: [1, .8, 1.25],
    eye(setup, now, age, out) {
      const around = setup.turn + setup.side * .42 * age, reach = 6.3 * setup.far
      out.x = now.x + reach * Math.cos(around)
      out.z = now.z + reach * Math.sin(around)
      out.y = now.y + 1.5
    },
  },
}
export const angleIds = Object.keys(angles) as AngleId[]

// Metres: the room around the camera, and how far above the ground it stays.
const room = { wall: .45, trunk: .35, floor: .32 }
// Part of the height of a tree at which its leaves begin, and the share of its width that they fill. A fir or a cypress is slim and has them down to the ground.
const leaves = { from: .3, wide: .95 }, needles = { slim: .3, from: .06, wide: 1.25 }
// A post hides the car from this share of its distance to the camera on.
const thick = .055
const found: Obstacle[] = []

// Whether one sees a point from another: no wall, trunk, top of a tree, hedge or hill in between, and the eye itself stands free.
// `run` is the obstacle that the car struck. A post may stand in the picture then, and only its trunk may not fill it.
export function clearView({ obstacles, gone, ground }: { obstacles: Obstacles; gone: readonly number[]; ground: (x: number, z: number) => number }, eye: Point, x: number, y: number, z: number, run = 0) {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, long = Math.hypot(dx, dz) || 1e-6
  const floor = ground(eye.x, eye.z)
  if (Number.isFinite(floor) && eye.y < floor + room.floor - .02) return false
  for (let i = 1; i < 6; i++) if (ground(eye.x + dx * i / 6, eye.z + dz * i / 6) > eye.y + dy * i / 6 - .05) return false
  found.length = 0
  obstacles.near((eye.x + x) / 2, (eye.z + z) / 2, long / 2 + 7.5, found)
  for (const { id, run: whole, kind, ax, az, bx, bz, base, bottom, top, radius, crown = 0 } of found) {
    if (gone.length && gone.includes(id)) continue
    const low = base + bottom, high = base + top, ex = bx - ax, ez = bz - az, wide = Math.hypot(ex, ez)
    if (wide < .01) {
      const t = Math.max(0, Math.min(1, ((ax - eye.x) * dx + (az - eye.z) * dz) / (long * long)))
      const off = Math.hypot(ax - eye.x - t * dx, az - eye.z - t * dz), height = eye.y + t * dy
      const near = Math.hypot(ax - eye.x, az - eye.z)
      if (near < radius + room.trunk && eye.y < high) return false
      // What stands right behind or before the point that one looks at does not hide it.
      if (off < radius && height > low && height < high && t * long < long - 1 && (whole === run ? near < 6 * radius : radius / Math.max(.1, near) > thick)) return false
      if (crown) {
        const { from, wide } = crown < needles.slim * top ? needles : leaves, under = base + from * top, reach = wide * crown
        if (near < reach + .3 && eye.y > under - .2 && eye.y < high + .3) return false
        if (off < reach && height > under && height < high) return false
      }
      continue
    }
    // How near the eye stands to it.
    const s = Math.max(0, Math.min(1, ((eye.x - ax) * ex + (eye.z - az) * ez) / (wide * wide)))
    if (eye.y < high + .2 && Math.hypot(ax + s * ex - eye.x, az + s * ez - eye.z) < radius + (kind === 'hedge' ? .3 : room.wall)) return false
    const cross = dx * ez - dz * ex
    if (Math.abs(cross) < 1e-9) continue
    const t = ((ax - eye.x) * ez - (az - eye.z) * ex) / cross, u = ((ax - eye.x) * dz - (az - eye.z) * dx) / cross, slack = (radius + .2) / wide
    // The car may lie against it or stick in it.
    if (t < 0 || t > 1 - (whole === run ? 1.2 : .3) / long || u < -slack || u > 1 + slack) continue
    const height = eye.y + t * dy
    if (height < high + .1 && height > low - .1) return false
  }
  return true
}

export const isPost = (kind: Obstacle['kind']) => (kinds[kind] as Kind).post === true
