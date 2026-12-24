// The fires and the explosions of a wreck. Presentation only: what burns, and when it explodes, comes from the simulation.
// It is built from the generic blocks and knows none of the shows of an engine failure.
import * as THREE from 'three'
import type { Beat } from './chase.ts'
import { kinds, type Kind, type Obstacle } from './collision.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { endingBit, endings } from './endings.ts'
import type { Ball } from './fireball.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { Particles } from './particles.ts'
import { detail } from './random.ts'
import type { SootMarks } from './soot-marks.ts'

type Spot = readonly [number, number, number]
export type BurningCar = {
  group: THREE.Object3D
  char(nose: number, all: number): void
  anchor(point: Spot, target: THREE.Vector3): THREE.Vector3
}
export type FireSound = {
  boom(strength: number): void
  bang(levels: { crack: number; thump: number; decay: number }): void
  fire(level: number): void
  tick(level: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<typeof endings[number]['id'], number>
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const ramp = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

// Where it burns, in the space of the car, and how far the flames spread to each side.
const seats: Record<'bay' | 'cabin' | 'tail', { at: Spot; wide: number; long: number }> = {
  bay: { at: [0, .82, -1.45], wide: .55, long: .4 }, cabin: { at: [0, .95, .2], wide: .6, long: .7 }, tail: { at: [0, .5, 1.6], wide: .6, long: .35 },
}
const places = Object.keys(seats) as (keyof typeof seats)[]

// Seconds after the fuel begins to drip: the spark, and the flames at the car. The trail is this long, in metres.
const spark = 2.7, arrives = 3.9, trail = 4.6, puddles = 7
const forever = 1e5

export function createWreckFire({ car, scene, view, ground, particles, decals, lights, fireballs, flash, debris, soot, front = () => undefined, sound, camera, random = Math.random }: {
  car: BurningCar
  scene: THREE.Object3D
  view: THREE.Vector3                     // where the camera is
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  decals: Pick<GroundDecals, 'stamp'>     // the marks that stay
  lights: Pick<GroundDecals, 'stamp'>     // the ones that do not
  fireballs: { ignite(ball: Ball): void; advance(seconds: number): void; clear(): void }
  flash: { flash(strength: number): void }
  debris: Pick<Debris, 'throw'>
  soot: SootMarks
  front?(wall: number): number | undefined // metres from the line of a wall to its face
  sound: FireSound
  camera: { direct(beat: Beat): void }
  random?: () => number
}) {
  scene.add(soot.group)
  const spot = new THREE.Vector3(), tank = new THREE.Vector3(), way = new THREE.Vector3()
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const heat = { bay: 0, cabin: 0, tail: 0 }
  let blasts = 0, since = Infinity, touched = false, loud = 0, black = 0, tarred = false, scorched = false, dripping = false, lit = false, drops = 0
  // What a slow frame still owes, by the thing that burns.
  const owed = { flames: 0, smoke: 0, sparks: 0 }

  // Flames and embers from one place, with a strength of 0 to about 1.3.
  function flames(x: number, y: number, z: number, wide: number, long: number, force: number, seconds: number, { vx, vz }: Drive) {
    owed.flames += 130 * force * seconds
    for (; owed.flames >= 1; owed.flames--) {
      const past = random() * seconds, tall = .55 + .45 * force
      particles.emit({
        x: x + spread(wide) - vx * past, y: y + spread(.12), z: z + spread(long) - vz * past, vx: .75 * vx + spread(.5), vy: (1.4 + 2.6 * random()) * tall, vz: .75 * vz + spread(.5), age: past,
        glow: 1, r: 1, g: .24 + .28 * random(), b: .04, alpha: .8, size: .24 + .22 * force, grow: (.6 + .6 * random()) * tall, life: .3 + .42 * random(), drag: 1.2, lift: 3, spin: spread(2),
      })
    }
    owed.sparks += 5 * force * seconds
    for (; owed.sparks >= 1; owed.sparks--) particles.emit({
      x: x + spread(wide), y, z: z + spread(long), vx: .4 * vx + spread(1.6), vy: 2.4 + 2 * random(), vz: .4 * vz + spread(1.6),
      shape: 1, glow: 1, r: 1, g: .6, b: .2, alpha: 1, size: .02, grow: .02, life: 1 + random(), drag: .8, lift: -1.6,
    })
  }

  function smoke(x: number, y: number, z: number, wide: number, force: number, thick: number, seconds: number, { vx, vz, speed }: Drive) {
    owed.smoke += (6 + 20 * force) * seconds * (1 + speed / 14)
    for (; owed.smoke >= 1; owed.smoke--) {
      const grey = thick * (.8 + .4 * random())
      particles.emit({
        x: x + spread(wide), y: y + .2 * random(), z: z + spread(wide), vx: .4 * vx + .35 + spread(.3), vy: 1.3 + 1.2 * force + .7 * random(), vz: .4 * vz + spread(.3),
        r: grey, g: grey, b: 1.05 * grey, alpha: .3 + .42 * force, size: .35 + .3 * force, grow: 2.2 + 1.6 * random() + force, life: 2.8 + 1.6 * random(), drag: 1, lift: .85, spin: spread(.5),
      })
    }
  }

  // The wall, the trunk or the pole beside it takes the soot.
  const near: Obstacle[] = []
  function scorch({ obstacles, gone, ground: floor }: Drive) {
    const { x, z } = car.group.position
    let beside: Obstacle | undefined, least = Infinity
    near.length = 0
    for (const one of obstacles.near(x, z, 5, near)) {
      if (!(kinds[one.kind] as Kind).solid || gone.includes(one.id)) continue
      const dx = one.bx - one.ax, dz = one.bz - one.az, share = clamp(((x - one.ax) * dx + (z - one.az) * dz) / (dx * dx + dz * dz || 1)), far = Math.hypot(x - one.ax - share * dx, z - one.az - share * dz)
      if (far < least) [beside, least] = [one, far]
    }
    if (!beside) return
    const { ax, az, bx, bz, radius, kind, base, top } = beside
    if ((kinds[kind] as Kind).post) {
      if (kind !== 'bollard' && Math.hypot(x - ax, z - az) < 4.6) soot.post(ax, base, az, radius + .02, Math.min(3.4, top))
      return
    }
    const dx = bx - ax, dz = bz - az, long = Math.hypot(dx, dz)
    if (long < 1 || kind === 'hedge') return
    const along = clamp(((x - ax) * dx + (z - az) * dz) / long, 1, long - 1), side = (x - ax) * -dz + (z - az) * dx > 0 ? 1 : -1, outX = -dz / long * side, outZ = dx / long * side
    const px = ax + dx / long * along, pz = az + dz / long * along
    if (Math.hypot(x - px, z - pz) > 5) return
    const face = front(beside.id), out = face === undefined || Number.isNaN(face) ? radius : face, floorAt = floor(px + .4 * outX, pz + .4 * outZ), foot = Number.isFinite(floorAt) ? floorAt : base
    soot.wall(px + out * outX, foot, pz + out * outZ, outX, outZ, Math.min(7.6, long), Math.min(base + top - foot, 6))
  }

  function explode(drive: Drive) {
    const { vx, vz, wreck } = drive, big = wreck.blasts > 1 ? .8 : 1
    since = 0
    sound.boom(2)
    flash.flash(1)
    camera.direct({ shake: 1.3, shakeHold: .35, push: -2.4, fov: 5, attack: .05, hold: .4, release: 1.4 })
    const { x, y, z } = car.anchor(seats.tail.at, tank), floor = ground(x, z), foot = Number.isFinite(floor) ? floor : y
    const middle = car.anchor(seats.cabin.at, spot)
    fireballs.ignite({ x, y: y + .5, z, radius: 2.1 * big, life: 1.5, rise: 2.6, vx: .6 * vx, vz: .6 * vz })
    fireballs.ignite({ x: middle.x, y: middle.y + .6, z: middle.z, radius: 1.7 * big, life: 1.25, rise: 3.4, vx: .6 * vx + spread(1), vz: .6 * vz + spread(1) })
    fireballs.ignite({ x: x + spread(.5), y: Math.max(y, foot + 1) + 1.6, z: z + spread(.5), radius: 1.5 * big, life: 1.9, rise: 5, vx: .4 * vx, vz: .4 * vz })
    decals.stamp('scorch', middle.x, middle.z, 4 * big, forever)
    lights.stamp('glow', x, z, 9, .3)
    lights.stamp('ring', x, z, 10, .4)
    for (let i = 0; i < 70; i++) {
      const a = 2 * Math.PI * random(), out = 3 + 9 * random()
      particles.emit({ x, y: y + .3, z, vx: vx + Math.sin(a) * out, vy: 2 + 8 * random(), vz: vz + Math.cos(a) * out, shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .05, grow: .04, life: .5 + .8 * random(), drag: .6, lift: -9.8 })
    }
    // Lumps of burning fuel in high arcs, each with a tail of flame.
    for (let i = 0; i < 9; i++) {
      const a = 2 * Math.PI * (i + random()) / 9, out = 3.5 + 4 * random(), rise = 5 + 4 * random(), life = 1.1 + .5 * random()
      for (let k = 0; k < 7; k++) particles.emit({ x, y: y + .4, z, vx: .7 * vx + Math.sin(a) * out * (1 - .035 * k), vy: rise * (1 - .035 * k), vz: .7 * vz + Math.cos(a) * out * (1 - .035 * k), glow: 1, r: 1, g: .5 - .04 * k, b: .08, alpha: 1 - .1 * k, size: .4 - .035 * k, grow: .1, life: life - .05 * k, lift: -9.8 })
    }
    for (let i = 0; i < 22; i++) {
      const dark = .02 + .03 * random()
      particles.emit({ x: x + spread(.9), y: y + .5, z: z + spread(.9), vx: .5 * vx + spread(1.6), vy: 2.4 + 3 * random(), vz: .5 * vz + spread(1.6), r: dark, g: dark, b: dark, alpha: .8, size: 1.1, grow: 4.2, life: 3.4 + 2 * random(), drag: .9, lift: .9, spin: spread(.5) })
    }
    // A skirt of dust along the ground.
    for (let i = 0; i < 18; i++) {
      const a = 2 * Math.PI * i / 18, out = 9 + 3 * random()
      particles.emit({ x: middle.x + Math.sin(a), y: foot + .2, z: middle.z + Math.cos(a), vx: Math.sin(a) * out, vy: .4, vz: Math.cos(a) * out, r: .5, g: .44, b: .36, alpha: .42, size: .6, grow: 2.2, life: .9 + .5 * random(), drag: 3.6 })
    }
    const inside: readonly ('steeringWheel' | 'seat' | 'panelShard')[] = wreck.blasts > 1 ? [] : ['steeringWheel', 'seat', 'seat']
    for (const part of [...inside, ...Array.from({ length: 10 }, () => 'panelShard' as const)]) {
      const a = 2 * Math.PI * random(), sheet = part === 'panelShard', out = sheet ? 3 + 6 * random() : 2 + 2.5 * random()
      debris.throw({ x: middle.x, y: middle.y + .4, z: middle.z, vx: .7 * vx + Math.sin(a) * out, vy: sheet ? 3 + 6 * random() : 7.5 + 3 * random(), vz: .7 * vz + Math.cos(a) * out, part, spin: 5 + 9 * random(), life: 60 })
    }
    scorch(drive)
    scorched = true
    black = Math.max(black, .72)
  }

  // Fuel that runs out behind the car, away from it, and the fire that comes back along it.
  function fuel(drive: Drive, age: number, seconds: number) {
    if (!dripping) {
      dripping = true
      car.anchor(seats.tail.at, tank)
      // Across the picture, so that the flames are seen running.
      const towards = Math.atan2(view.z - tank.z, view.x - tank.x), turn = detail(drive.wreck.seed, 95, 0) < .5 ? 1 : -1
      way.set(Math.cos(towards + 1.15 * turn), 0, Math.sin(towards + 1.15 * turn))
      decals.stamp('pool', tank.x, tank.z, 1.5, forever)
      for (let i = 1; i < puddles; i++) decals.stamp('pool', ...along(i / (puddles - 1)), .95 + .25 * detail(drive.wreck.seed, 95, i), forever)
    }
    if (drive.wreck.blasts) return
    if (age < spark) {
      drops += seconds * 9
      const { x, y, z } = car.anchor(seats.tail.at, spot)
      for (; drops >= 1; drops--) {
        particles.emit({ x: x + spread(.25), y: Math.max(y - .15, .3), z: z + spread(.15), vx: spread(.1), vy: -.4, vz: spread(.1), shape: 1, r: .05, g: .04, b: .03, alpha: .9, size: .035, grow: .03, life: .32, lift: -9.8 })
        if (random() < .4) sound.tick(.4)
      }
      return
    }
    if (!lit) {
      lit = true
      const [x, z] = along(1), y = ground(x, z)
      sound.bang({ crack: .1, thump: .5, decay: .3 })
      for (let i = 0; i < 26; i++) particles.emit({ x, y: y + .05, z, vx: spread(3), vy: 1 + 3 * random(), vz: spread(3), shape: 1, glow: 1, r: 1, g: .8, b: .4, alpha: 1, size: .035, grow: .02, life: .3 + .4 * random(), lift: -9.8 })
    }
    // It runs faster and faster towards the car, and what it has passed burns on.
    const reach = clamp((age - spark) / (arrives - spark)) ** 1.35, step = 9
    for (let i = 0; i <= step; i++) {
      const share = 1 - i / step
      if (1 - share > reach) break
      const [x, z] = along(share), head = clamp(1 - Math.abs(1 - share - reach) * step)
      flames(x, ground(x, z) + .12, z, .3, .3, .2 + .45 * head, seconds, drive)
    }
  }
  const along = (share: number): [number, number] => [tank.x + way.x * trail * share + .45 * Math.sin(4 * share) * way.z, tank.z + way.z * trail * share - .45 * Math.sin(4 * share) * way.x]

  return {
    reset() {
      if (!touched) return
      if (loud) sound.fire(0)
      soot.clear()
      fireballs.clear()
      car.char(0, 0)
      touched = tarred = scorched = dripping = lit = false
      blasts = loud = black = drops = owed.flames = owed.smoke = owed.sparks = 0
      since = Infinity
    },
    dispose() { soot.dispose() },
    // Once per tick.
    observe(drive: Drive) {
      if (drive.wreck.blasts === blasts) return
      blasts = drive.wreck.blasts
      touched = true
      explode(drive)
    },
    render(drive: Drive, seconds: number) {
      const { endings: now, ages } = drive.wreck
      if (!(now & (endingBit.bonnetFire | endingBit.fuelFire | endingBit.rollingFire | endingBit.burntShell)) && !blasts) return
      touched = true
      since += seconds
      fireballs.advance(seconds)
      const small = now & endingBit.bonnetFire ? ages[at.bonnetFire] : -1, rolling = now & endingBit.rollingFire ? ages[at.rollingFire] : -1, shell = now & endingBit.burntShell ? ages[at.burntShell] : -1, leaking = now & endingBit.fuelFire ? ages[at.fuelFire] : -1
      if (leaking >= 0) fuel(drive, leaking, seconds)
      // A burnt-out shell has burnt everywhere first.
      const consumed = shell < 0 ? 0 : ramp(shell, 0, 3) * (1 - ramp(shell, 8, 17)), blown = blasts ? 1 - ramp(since, 5, 14) : 0
      const nose = small < 0 ? 0 : (.1 + .9 * ramp(small, .3, 7)) * (1 - ramp(small, 9, 12.5)), carried = rolling < 0 ? 0 : (.35 + .75 * ramp(rolling, 0, 3)) * (1 - ramp(rolling, 13, 20))
      heat.bay = Math.max(nose, carried, consumed, .75 * blown)
      heat.cabin = Math.max(.9 * consumed, blown, .5 * carried)
      heat.tail = Math.max(.6 * consumed, blown, leaking < 0 || blasts ? 0 : .9 * ramp(leaking, arrives, arrives + .5))
      let hot = 0
      for (const name of places) {
        const force = heat[name], { at: seat, wide, long } = seats[name]
        hot = Math.max(hot, force)
        if (force < .02) continue
        const { x, y, z } = car.anchor(seat, spot), floor = ground(x, z)
        flames(x, Math.max(y, Number.isFinite(floor) ? floor + .15 : y), z, wide, long, force, seconds, drive)
      }
      // The car as it cools: black, and it smokes for good.
      const over = Math.max(blasts ? ramp(since, 4, 12) : 0, ramp(shell, 3, 10), .5 * ramp(small, 9, 12), .5 * ramp(rolling, 13, 18)), dull = .3 * over, smoking = Math.max(hot, dull)
      if (smoking > .02) {
        const { x, y, z } = car.anchor(heat.bay > heat.cabin ? seats.bay.at : seats.cabin.at, spot)
        smoke(x, y + .4 + .5 * hot, z, .45, smoking, hot > .25 ? .028 : .028 + .14 * (1 - hot / .25) * over, seconds, drive)
        if (hot > .15) particles.emit({ x, y: y + .3, z, vx: drive.vx, vy: 0, vz: drive.vz, shape: 2, glow: 1, r: 1, g: .5, b: .15, alpha: .13 * hot * (.8 + .4 * random()), size: 3.4, grow: 3.4, life: .05 })
      }
      const level = Math.min(1, 1.1 * hot + (lit && !blasts ? .4 : 0))
      if (level || loud) sound.fire(level)
      loud = level
      // In steps, so that a frame rarely repaints the car.
      const sixteenth = (value: number) => Math.round(16 * value) / 16
      if (blasts) black = Math.max(black, .72 + .28 * ramp(since, 0, 6))
      black = Math.max(black, ramp(shell, 0, 6))
      car.char(sixteenth(Math.max(black, ramp(small, 2, 8), ramp(rolling, 1, 8))), sixteenth(black))
      if (shell > 1.5 && !tarred) {
        tarred = true
        if (!blasts) {
          const { x, z } = car.anchor(seats.cabin.at, spot)
          decals.stamp('scorch', x, z, 3.2, forever)
        }
        if (!scorched) scorch(drive)
      }
      if (tarred || scorched) soot.darken(Math.max(blasts ? .5 + .4 * ramp(since, 0, 6) : 0, .9 * ramp(shell, 1.5, 9)))
    },
  }
}
