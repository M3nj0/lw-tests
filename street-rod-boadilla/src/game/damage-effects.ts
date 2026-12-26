// Shows what the car has suffered: its shape, its lamps and its windows. Presentation only. It watches the drive and never writes it.
import * as THREE from 'three'
import type { Crush } from '../car-bodywork.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import type { Drive } from './course.ts'
import { lamps, panes, type Dent, type LampState } from './damage.ts'
import type { Debris } from './debris.ts'
import type { GlassPebbles } from './glass-pebbles.ts'
import type { createLimpingWheels } from './limping-wheels.ts'
import type { createLooseParts } from './loose-parts.ts'
import type { createRadiatorSteam } from './radiator-steam.ts'
import type { Particles } from './particles.ts'

export type DamagedCar = {
  dent(dent: Dent): void
  crush(crush: Crush): void
  beat(): void
  skin: { poses: THREE.Matrix4[]; looks: THREE.Vector4[] }
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  group: THREE.Object3D
}

export type DamageSound = {
  glass(level: number): void
  shatter(level: number): void
  tick(level: number): void
}

type Corner = readonly [number, number, number]
// The corners of each window, in the space of the model, and the way out of the car through it.
const frames = panes.map((name): { corners: readonly Corner[]; out: Corner; count: number } => {
  if (name === 'windscreen') return { corners: [[-.75, .93, -1.05], [.75, .93, -1.05], [.62, 1.37, -.46], [-.62, 1.37, -.46]], out: [0, .5, -.87], count: 90 }
  if (name === 'rearWindow') return { corners: [[-.75, .93, 1.77], [.75, .93, 1.77], [.62, 1.37, 1.36], [-.62, 1.37, 1.36]], out: [0, .5, .87], count: 80 }
  const s = name.startsWith('left') ? -1 : 1, z = name.endsWith('Front') ? [-.95, -.36, .42] : [.51, 1.63, 1.25]
  return { corners: name.endsWith('Front') ? [[s * .81, .95, z[0]], [s * .7, 1.37, z[1]], [s * .7, 1.37, z[2]], [s * .81, .95, z[2]]] : [[s * .81, .95, z[0]], [s * .7, 1.37, z[0]], [s * .7, 1.37, z[2]], [s * .81, .95, z[1]]], out: [s, .15, 0], count: 65 }
})

const lampStates: readonly LampState[] = ['whole', 'cracked', 'broken', 'hanging']
// Where the wire of each lamp comes out of the body, and how long it is.
const sockets = lamps.map((name, i) => ({ x: (i % 2 ? 1 : -1) * (i < 2 ? .56 : .58), y: .733, z: i < 2 ? -1.975 : 1.975, end: i < 2 ? -1 : 1, spot: i < 2 ? name.replace('head', 'spot') as Piece : undefined }))
const wire = .23

export function createDamageEffects({ car, particles, debris, pebbles, loose, wheels, steam, sound, random = Math.random }: {
  car: DamagedCar
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  pebbles: Pick<GlassPebbles, 'throw' | 'update' | 'clear'>
  loose: Pick<ReturnType<typeof createLooseParts>, 'observe' | 'render' | 'reset'>
  wheels: Pick<ReturnType<typeof createLimpingWheels>, 'observe' | 'render' | 'reset'>
  steam: Pick<ReturnType<typeof createRadiatorSteam>, 'render' | 'reset'>
  sound: DamageSound
  random?: () => number
}) {
  let dents = 0, crushed = 0, clean = true
  let shown: LampState[] = lamps.map(() => 'whole')
  const cracked = panes.map(() => 0)
  // How each hanging lamp swings, along the car and across it, in radians and rad/s.
  const swings = lamps.map(() => ({ along: 0, across: 0, alongRate: 0, acrossRate: 0 }))
  const spot = new THREE.Vector3(), out = new THREE.Vector3(), step = new THREE.Matrix4(), turn = new THREE.Euler()
  let quiet = 0, before = 0
  const spread = (reach: number) => (random() * 2 - 1) * reach

  function glint(x: number, y: number, z: number, vx: number, vy: number, vz: number, r = 1, g = 1, b = .95) {
    particles.emit({ x, y, z, vx, vy, vz, shape: 1, glow: 1, r, g, b, alpha: .9, size: .028, grow: .02, life: .25 + .35 * random(), drag: .8, lift: -9 })
  }

  // The pane leaves its frame as a shower of lumps, out of the car and on with it.
  function shower(drive: Drive, index: number) {
    const { corners: [a, b, c, d], out: way, count } = frames[index]
    out.set(...way).transformDirection(car.group.matrixWorld)
    for (let i = 0; i < count; i++) {
      const u = random(), v = random(), corner = (k: 0 | 1 | 2) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v
      const { x, y, z } = car.anchor([corner(0), corner(1), corner(2)], spot)
      const burst = 1 + 4.5 * random() ** 2, keep = .55 + .35 * random()
      const vx = keep * drive.vx + burst * out.x + spread(1), vy = .6 * drive.verticalSpeed + burst * out.y + 1.6 * random(), vz = keep * drive.vz + burst * out.z + spread(1)
      pebbles.throw(x, y, z, vx, vy, vz)
      if (i % 3 === 0) glint(x, y, z, 1.3 * vx, vy + 1, 1.3 * vz)
      if (i % 9 === 0) particles.emit({ x, y, z, vx: vx * .8, vy: .4, vz: vz * .8, r: .9, g: .95, b: .95, alpha: .35, size: .25, grow: .9, life: .5 + .4 * random(), drag: 2.5 })
    }
    if (quiet > 0) return sound.glass(.6)
    quiet = .05
    sound.shatter(1)
  }

  function showLamp(drive: Drive, lamp: number, state: LampState) {
    const name = lamps[lamp], { x, y, z, spot: round } = sockets[lamp], look = car.skin.looks[pieceIndex[name]], level = lampStates.indexOf(state)
    const crack = level ? 1 : 0, dark = state === 'broken' ? 1 : 0
    look.set(crack, dark, x + .05, y + .02)
    if (round) car.skin.looks[pieceIndex[round]].set(crack, dark, .42 * x, .62)
    Object.assign(swings[lamp], { along: .5, across: spread(.6), alongRate: 5, acrossRate: spread(4) })
    if (state === 'whole') return
    if (state === 'cracked') return sound.tick(1)
    sound.glass(.75)
    const place = car.anchor([x, y, 1.07 * z], spot)
    const tail = lamp > 1
    for (let i = 0; i < 9; i++) glint(place.x, place.y, place.z, .8 * drive.vx + spread(3), 1 + 2 * random(), .8 * drive.vz + spread(3), 1, tail ? .25 : .95, tail ? .12 : .75)
    for (let i = 0; i < 4; i++) debris.throw({ x: place.x + spread(.12), y: place.y, z: place.z + spread(.12), vx: .7 * drive.vx + spread(1.6), vy: 1 + 1.4 * random(), vz: .7 * drive.vz + spread(1.6), part: tail ? 'redShard' : 'glassShard', spin: 14, life: 14 })
  }

  // The unit hangs from its socket on its wire and swings with the car.
  function dangle(drive: Drive, lamp: number, seconds: number, push: number) {
    const { x, y, z, end } = sockets[lamp], swing = swings[lamp]
    const lateral = Math.max(-12, Math.min(12, drive.yawRate * drive.forwardSpeed)), rattle = Math.min(1, drive.speed / 25)
    for (let left = Math.min(seconds, .1); left > 0; left -= .01) {
      const dt = Math.min(.01, left)
      swing.alongRate += (-34 * swing.along - 1.6 * swing.alongRate + end * push * 1.4 + spread(60) * rattle) * dt
      swing.acrossRate += (-34 * swing.across - 1.6 * swing.acrossRate - 3 * lateral + spread(60) * rattle) * dt
      swing.along += swing.alongRate * dt
      swing.across += swing.acrossRate * dt
    }
    swing.along = Math.max(-.5, Math.min(1.1, swing.along))
    swing.across = Math.max(-1, Math.min(1, swing.across))
    const inward = end < 0 ? drive.harm.noseCrush : drive.harm.tailCrush, at = z - end * .95 * inward
    // The wire bends down over the edge of the socket.
    car.skin.poses[pieceIndex[lamps[lamp]]].makeTranslation(x, y - .04, at + end * .02)
      .multiply(step.makeRotationFromEuler(turn.set(end * (1.28 - swing.along), 0, swing.across, 'ZXY')))
      .multiply(step.makeTranslation(-x, -y, -(at - end * wire)))
  }

  function reset() {
    if (dents || crushed) car.beat()
    dents = crushed = quiet = before = 0
    if (clean) return
    clean = true
    loose.reset()
    wheels.reset()
    steam.reset()
    shown = lamps.map(() => 'whole')
    cracked.fill(0)
    for (const name of lamps) car.skin.poses[pieceIndex[name]].identity()
    for (const look of car.skin.looks) look.set(0, 0, 0, 0)
    pebbles.clear()
  }

  return {
    reset,
    // Once per tick.
    observe(drive: Drive) {
      const { harm } = drive
      if (harm.dentCount < dents) reset()
      if (harm.dentCount !== dents) {
        for (const dent of harm.dents.slice(-Math.min(harm.dents.length, harm.dentCount - dents))) car.dent(dent)
        dents = harm.dentCount
      }
      const sum = harm.noseCrush + harm.tailCrush + harm.roofLeft + harm.roofRight
      if (sum !== crushed) car.crush(harm)
      crushed = sum
      if (!harm.outcomes && clean && !harm.slams && !drive.wreck?.rest) return
      clean = false
      for (let i = 0; i < shown.length; i++) if (harm.lamps[i] !== shown[i]) {
        shown[i] = harm.lamps[i]
        showLamp(drive, i, shown[i])
      }
      for (let i = 0; i < cracked.length; i++) {
        const pane = harm.panes[i], amount = pane.burst ? 2 : pane.crack
        if (amount === cracked[i]) continue
        cracked[i] = amount
        car.skin.looks[pieceIndex[panes[i]]].set(amount, 0, i < 2 ? pane.right : -pane.ahead, Math.max(.95, Math.min(1.3, pane.up + .3)))
        if (pane.burst) shower(drive, i)
        else sound.glass(.45)
      }
      loose.observe(drive)
      wheels.observe(drive)
    },
    render(drive: Drive, seconds: number) {
      quiet -= seconds
      pebbles.update(seconds)
      if (clean || seconds <= 0) return
      const push = Math.max(-20, Math.min(20, (drive.forwardSpeed - before) / seconds))
      before = drive.forwardSpeed
      for (let i = 0; i < shown.length; i++) if (shown[i] === 'hanging') dangle(drive, i, seconds, push)
      loose.render(drive, seconds)
      wheels.render(drive, seconds)
      steam.render(drive, seconds)
    },
  }
}
