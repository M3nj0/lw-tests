import * as THREE from 'three'
import { anchors, type SootArea } from '../rally-car.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { Drive } from './course.ts'
import { blastParts, looseParts, lowerParts, topParts, type EnginePart } from './engine-parts.ts'
import { emitSparks } from './exhaust.ts'
import { bit, broadsideThrow, catalogue, engineLife, failureMoment, failureParam, outcomesIn, type Outcome, type OutcomeId } from './failure.ts'
import type { Fireballs } from './fireball.ts'
import type { Flash } from './flash.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { GroundRibbon } from './ground-ribbon.ts'
import type { Particle, Particles } from './particles.ts'
import type { Flight, Flying, Props } from './props.ts'
import type { BangLevels } from './sound.ts'

type FailureSound = {
  bang(levels: BangLevels): void
  boom(strength: number): void
  pop(strength: number): void
  clang(level: number): void
  steam(level: number): void
  tick(level: number): void
  whistle(level: number): void
  scrape(level: number): void
  fire(level: number): void
}
type CarPart = 'bonnet' | 'engine' | 'rearBumper'
type FailureCar = {
  tailpipe(index: number, position: THREE.Vector3, backward: THREE.Vector3): void
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  setExhaustHeat(level: number): void
  setBonnet(angle: number): void
  detach(part: CarPart): THREE.Mesh | undefined
  setExhaustDrop(angle: number): void
  setSoot(area: SootArea): void
  restore(): void
}

type FailureCamera = { direct(beat: Beat, scale?: number): void }

export type ShowContext = {
  drive: Drive
  severity: number
  param(slot: number): number            // fixed detail of this outcome, 0 to 1
  particles: Pick<Particles, 'emit'>     // bursts
  stream: Pick<Particles, 'emit'>        // lasting smoke and fire, thinned out when the picture is full
  burnt: Map<unknown, number>            // how strongly each place already burns in this frame
  debris: Pick<Debris, 'throw'>
  oil: Pick<GroundRibbon, 'lay' | 'lift'>
  fire: Pick<GroundRibbon, 'lay' | 'lift'>
  fireballs: Pick<Fireballs, 'ignite'>
  decals: Pick<GroundDecals, 'stamp'>
  flash: Pick<Flash, 'flash'>
  props: Pick<Props, 'launch'>
  scene: THREE.Object3D                  // where parts that leave the car go
  ground(x: number, z: number): number
  sound: FailureSound
  car: FailureCar
  outlets: readonly [THREE.Vector3, THREE.Vector3]
  backward: THREE.Vector3
  reduced: boolean
  random(): number
  beat(beat: Beat): void                 // move the camera, by an amount that grows with the severity
  shake(amount: number, hold?: number): void // shake the camera, whatever the severity
  side: -1 | 1                           // fixed direction for lateral moves of this outcome
}

export type Show = {
  start?(context: ShowContext): void
  // Runs every frame until it returns false. `age` is the end of the frame.
  frame?(context: ShowContext, age: number, seconds: number): boolean
}

// Whether a moment of the show falls inside this frame.
function reached(moment: number, age: number, seconds: number) {
  return moment >= age - seconds && moment < age
}

// How many of a steady stream are born in this frame, between two moments of the show.
function born(rate: number, from: number, to: number, age: number, seconds: number) {
  const count = (time: number) => Math.floor(rate * (Math.max(from, Math.min(to, time)) - from))
  return count(age) - count(age - seconds)
}

// Births of a stream that thins out evenly from one rate to another over its duration.
function thinning(first: number, last: number, duration: number, age: number, seconds: number) {
  const count = (time: number) => {
    const t = Math.max(0, Math.min(duration, time))
    return Math.floor(first * t - (first - last) / (2 * duration) * t * t)
  }
  return count(age) - count(age - seconds)
}

type Vec = { x: number; y: number; z: number }
type Puff = Omit<Particle, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>

// Send a particle out of a pipe. `carried` is the share of the car's speed it keeps.
function exhale({ drive, particles, backward, random }: Pick<ShowContext, 'drive' | 'particles' | 'backward' | 'random'>, outlet: THREE.Vector3,
  carried: number, push: number, jitter: number, look: Puff, age = 0, rise = 0) {
  const spread = () => (random() * 2 - 1) * jitter
  if (age >= look.life) return
  particles.emit({
    ...look, age,
    x: outlet.x - drive.vx * age, y: outlet.y, z: outlet.z - drive.vz * age,
    vx: carried * drive.vx + backward.x * push + spread(),
    vy: backward.y * push + rise + spread(),
    vz: carried * drive.vz + backward.z * push + spread(),
  })
}

function smokeBall(context: ShowContext) {
  const { outlets, random } = context
  for (const outlet of outlets) for (let i = 0; i < 6; i++) {
    exhale(context, outlet, .25, 2.5 + 1.5 * random(), .5, {
      r: .02, g: .02, b: .02, alpha: .7, size: .25, grow: 1.1 + .3 * random(), life: 2.2 + .5 * random(), drag: 2.5, lift: .5,
    }, 0, .6 + .4 * random())
  }
}

// Every outcome that blows something up goes through here, so none goes off without
// its boom and a shake of the camera. `move` adds the outcome's own camera move.
export function explode({ sound, beat, shake }: Pick<ShowContext, 'sound' | 'beat' | 'shake'>, strength: number, move: Omit<Beat, 'shake' | 'shakeHold'> = {}) {
  sound.boom(strength)
  shake(.7 + .3 * strength, .25 * Math.max(0, strength - 1))
  beat(move)
}

const puff: Show = {
  start({ sound, beat }) {
    sound.bang({ crack: 0, thump: .5, decay: .09 })
    beat({ push: .4, hold: .5, attack: .25, release: 1.2 })
  },
  frame(context, age, seconds) {
    for (const moment of [0, .12, .26]) if (reached(moment, age, seconds)) smokeBall(context)
    for (let i = born(4, .4, 5.4, age, seconds); i > 0; i--) for (const outlet of context.outlets) {
      exhale(context, outlet, .2, 1, 0, { r: .6, g: .6, b: .6, alpha: .3, size: .14, grow: .5, life: 1.5, drag: 3, lift: .35 })
    }
    return age < 5.4
  },
}

// The lasting look of a limping engine belongs to the exhaust.
const limp: Show = {
  start(context) {
    const { drive, sound, particles, outlets, backward, random } = context
    sound.bang({ crack: .6, thump: .5, decay: .06 })
    explode(context, .45, { rise: -.15, hold: .4, release: .8 })
    smokeBall(context)
    for (const outlet of outlets) emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 8)
  },
}

// A long flame out of a pipe.
function flameJet(context: ShowContext, outlet: THREE.Vector3, count: number, seconds: number) {
  const { severity, random } = context
  for (let i = 0; i < count; i++) exhale(context, outlet, 1, (10 + 8 * random()) * (.8 + .4 * severity), 1, {
    glow: 1, r: 1, g: .5 + .3 * random(), b: .12, alpha: 1, size: .16, grow: .5 + .2 * random(), life: .12 + .1 * random(),
  }, random() * seconds)
}

const backfireBlast: Show = {
  start(context) {
    const { drive, sound, car, particles, outlets, backward, reduced, random } = context
    sound.bang({ crack: 1.1, thump: .9, decay: .12, hold: .03 })
    explode(context, .8, { push: -.5, fov: 2, hold: .15, attack: .04, release: .5 })
    car.setExhaustHeat(1)
    for (const outlet of outlets) {
      emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 15)
      if (!reduced) particles.emit({
        x: outlet.x, y: outlet.y, z: outlet.z, vx: drive.vx, vy: 0, vz: drive.vz,
        shape: 2, glow: 1, r: 1, g: .6, b: .25, alpha: .5, size: 3.2, grow: 3.2, life: .12,
      })
    }
  },
  frame(context, age, seconds) {
    const { drive, param, sound, car, particles, outlets, backward, random } = context
    const jet = born(110, 0, .35, age, seconds), afterburn = born(20, .35, 1.85, age, seconds)
    for (const outlet of outlets) {
      flameJet(context, outlet, jet, seconds)
      for (let i = 0; i < afterburn; i++) {
        exhale(context, outlet, 1, 3, 0, {
          glow: 1, r: 1, g: .5 + .3 * random(), b: .12, alpha: 1, size: .06, grow: .16, life: .1,
        }, random() * seconds)
      }
      for (const moment of [.1, .3]) {
        if (!reached(moment, age, seconds)) continue
        // A ring across the pipe. Its two axes are level and square to the pipe.
        const level = Math.hypot(backward.x, backward.z) || 1
        const sx = -backward.z / level, sz = backward.x / level
        for (let i = 0; i < 10; i++) {
          const angle = i * Math.PI / 5, side = Math.cos(angle), up = Math.sin(angle)
          const dx = sx * side - sz * backward.y * up, dy = level * up, dz = sz * side + sx * backward.y * up
          particles.emit({
            x: outlet.x + dx * .25, y: outlet.y + dy * .25, z: outlet.z + dz * .25,
            vx: .2 * drive.vx + backward.x * 3 + dx * 1.5, vy: backward.y * 3 + dy * 1.5,
            vz: .2 * drive.vz + backward.z * 3 + dz * 1.5,
            r: .025, g: .025, b: .025, alpha: .6, size: .2, grow: .8, life: 1.6, drag: 2,
          })
        }
      }
    }
    for (let i = 0; i < 3; i++) if (reached(.35 + 1.5 * param(i), age, seconds)) sound.pop(.3)
    car.setExhaustHeat(Math.max(0, 1 - age / 4))
    return age < 4
  },
}

const spot = new THREE.Vector3()

// A velocity in car axes on top of a share of the car's own.
function launch({ vx, vz, heading }: Drive, carried: number, aside: number, up: number, ahead: number) {
  const dx = Math.cos(heading), dz = Math.sin(heading)
  return { vx: carried * vx + dx * ahead - dz * aside, vy: up, vz: carried * vz + dz * ahead + dx * aside }
}

// Metal scraping under the car.
function sparks(drive: Drive, particles: ShowContext['particles'], random: () => number,
  at: { x: number; y: number; z: number }, count: number) {
  for (let i = 0; i < count; i++) particles.emit({
    ...at, ...launch(drive, .8, (random() * 2 - 1) * 3, 2 * random(), 0),
    shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .03, grow: .03, life: .3 + .4 * random(), drag: .6, lift: -9.8,
  })
}

// Smoke from sliding tyres. The puffs follow the distance covered, so that they join into a trail at any speed.
function tyreSmoke({ drive, car, stream: particles, random }: ShowContext, contacts: readonly (readonly [number, number, number])[], carried: number, seconds: number) {
  const jitter = () => (random() * 2 - 1) * .4
  const count = Math.floor(Math.min(110, 30 + 2.5 * drive.speed) * seconds + random())
  for (let i = 0; i < count; i++) for (const contact of contacts) {
    const { x, y, z } = car.anchor(contact, spot)
    const past = random() * seconds
    particles.emit({
      x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
      vx: carried * drive.vx + jitter(), vy: .5 + jitter(), vz: carried * drive.vz + jitter(),
      r: .8, g: .8, b: .8, alpha: .3, size: .45, grow: 1.6 + .6 * random(), life: 1.2 + .6 * random(), drag: 2, lift: .4,
    })
  }
}

// The blow of an engine that locks solid.
function lockUp(context: ShowContext, move: Parameters<typeof explode>[2]) {
  const { drive, sound, car, particles, random } = context
  sound.bang({ crack: .3, thump: 1, decay: .1 })
  explode(context, .5, move)
  const { x, y, z } = car.anchor(anchors.sump, spot)
  sparks(drive, particles, random, { x, y, z }, 20)
}

// The front tyres smoke for as long as they stay locked. The marks and the squeal follow from the drive itself.
const seize: Show = {
  start(context) { lockUp(context, { push: 1.2, rise: -.2, hold: .35, attack: .1, release: .8 }) },
  frame(context, _age, seconds) {
    const { drive } = context
    if (drive.seized && drive.speed > 2) tyreSmoke(context, anchors.frontContacts, .3, seconds)
    return true
  },
}

const bonnetPop: Show = {
  start(context) {
    const { drive, severity, sound, car, particles, debris, random, side } = context
    sound.bang({ crack: .9, thump: .8, decay: .1 })
    sound.clang(1)
    sound.steam(1)
    explode(context, 1, { push: .8, look: .4, roll: .03 * side, hold: .3, release: .9 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    for (const part of looseParts.slice(0, Math.round(10 + 14 * severity))) debris.throw({
      x, y, z, ...launch(drive, .85, spread(2.5), 6 + 5 * random(), spread(1.5)), part, spin: 5 + 7 * random(),
    })
    for (let i = 0; i < 20; i++) particles.emit({
      x, y, z, ...launch(drive, .85, spread(1.5), 3 + 3 * random() + spread(1.5), spread(1.5)),
      r: .9, g: .9, b: .9, alpha: .5, size: .4, grow: 2.2, life: 1.6 + .8 * random(), drag: 1.5, lift: .6,
    })
    for (let i = 0; i < 40; i++) particles.emit({
      x, y, z, ...launch(drive, .9, spread(2.5), 5 + 5 * random(), 0),
      shape: 1, r: .02, g: .015, b: .01, alpha: .9, size: .05, grow: .05, life: 1.2 + .6 * random(), drag: .3, lift: -9.8,
    })
  },
  frame({ drive, car, sound, stream: particles, reduced, random }, age, seconds) {
    // It springs against its stops, then shakes in the wind.
    const judder = reduced ? 0 : .07 * Math.sin(31 * age) * Math.min(1, drive.speed / 30)
    car.setBonnet(1.257 * (1 - Math.exp(-age / .05) * Math.cos(22 * age)) + judder)
    if (age - seconds >= 12) return true
    sound.steam(Math.max(0, 1 - age / 12))
    // Speed adds more puffs, so that they still join into a stream.
    const thicker = 1 + drive.speed / 12
    const { x, y, z } = car.anchor(anchors.engine, spot)
    for (let i = thinning(14 * thicker, 3 * thicker, 12, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past, ...launch(drive, .9, 0, 2.2 + drive.speed / 25, 0),
        r: .9, g: .9, b: .9, alpha: .4, size: .3, grow: 1.6, life: 1.4, drag: 1.5, lift: .5,
      })
    }
    return true
  },
}

// How long the pipes pour. The engine may have died at once from another outcome.
function pouring({ failures, failureSeed }: Drive) {
  return outcomesIn(failures).some(({ ends }) => ends === 'now') ? 4 : engineLife(failures, failureSeed)
}

const smokeScreen: Show = {
  start({ drive, sound, beat }) {
    sound.bang({ crack: .2, thump: .3, decay: .05 })
    beat({ rise: .6, push: -.8, attack: .8, hold: pouring(drive), release: 2 })
  },
  frame(context, age, seconds) {
    const { drive, sound, outlets, stream, backward, random } = context
    const thin = { drive, particles: stream, backward, random }
    const end = pouring(drive)
    // At speed the car drags its smoke along. Otherwise the camera would pass it before it spreads.
    const fast = Math.min(1, drive.speed / 15)
    const carried = .2 + .7 * fast
    const white = { r: .92, g: .92, b: .92, size: .3 + .6 * fast, life: 3.2, drag: 2 - fast, lift: .25 }
    for (const outlet of outlets) {
      for (let i = born(45, 0, end, age, seconds); i > 0; i--) {
        exhale(thin, outlet, carried, 2 + 2 * random(), 0, { ...white, alpha: .5, grow: 2.6 + 1.2 * fast + .6 * random() }, random() * seconds, .4 + .8 * fast)
      }
      for (let i = born(6, end, end + 8, age, seconds); i > 0; i--) {
        exhale(thin, outlet, carried, 2 + 2 * random(), 0, { ...white, alpha: .35, grow: 1.2 }, random() * seconds, .4 + .8 * fast)
      }
    }
    sound.steam(.5 * Math.max(0, Math.min(1, 1 - (age - end) / 8)))
    return age < end + 8
  },
}

const geyser: Show = {
  start(context) {
    const { sound } = context
    sound.bang({ crack: .5, thump: .4, decay: .05 })
    sound.whistle(1)
    explode(context, .5, { push: -1, look: 1.2, attack: .3, hold: 2.5, release: 1.5 })
  },
  frame({ drive, car, particles, stream, random }, age, seconds) {
    const spread = (reach: number) => (random() * 2 - 1) * reach
    // Where the anchor was at a random moment of the frame.
    function from(point: readonly [number, number, number]) {
      const { x, y, z } = car.anchor(point, spot)
      const past = random() * seconds
      return { x: x - drive.vx * past, y, z: z - drive.vz * past, age: past }
    }
    const pressure = Math.max(0, 1 - age / 3.5)
    for (let i = born(50, 0, 2.5, age, seconds); i > 0; i--) particles.emit({
      ...from(anchors.nose), ...launch(drive, .85, spread(.8), (7 + 2.5 * random()) * pressure + spread(.8), spread(.8)),
      r: .95, g: .95, b: .95, alpha: .55, size: .25, grow: 1.8 + .8 * random(), life: 1.3 + .5 * random(), drag: 1.6, lift: .3,
    })
    for (let i = born(30, 0, 2.5, age, seconds); i > 0; i--) particles.emit({
      ...from(anchors.nose), ...launch(drive, .8, spread(1.5), 8 + 3 * random(), 0),
      shape: 1, r: .8, g: .9, b: 1, alpha: .6, size: .04, grow: .04, life: 1.4, drag: .2, lift: -9.8,
    })
    const thicker = 1 + drive.speed / 12
    for (let i = thinning(8 * thicker, 2 * thicker, 19.5, age - 2.5, seconds); i > 0; i--) stream.emit({
      ...from(anchors.grille), ...launch(drive, .9, 0, 1.5 + drive.speed / 20, 0),
      r: .95, g: .95, b: .95, alpha: .35, size: .25, grow: 1.4, life: 1.4, drag: 1.6, lift: .3,
    })
    return age < 22
  },
}

// Lay one cross-section of a strip on the road. Where there is no road, the strip breaks.
function paint(ribbon: ShowContext['oil'], track: number, ground: ShowContext['ground'], heading: number,
  x: number, z: number, half: number, strength: number) {
  const wx = -Math.sin(heading) * half, wz = Math.cos(heading) * half
  const left = ground(x - wx, z - wz), right = ground(x + wx, z + wz)
  if (!Number.isFinite(left + right) || left === -50 || right === -50) ribbon.lift(track)
  else ribbon.lay(track, x - wx, left + .014, z - wz, x + wx, right + .014, z + wz, strength)
}

// Paint oil between the last two places of the sump, in steps short enough to join at any speed.
function drip({ drive, car, oil, ground }: ShowContext, age: number, seconds: number) {
  const { x, z } = car.anchor(anchors.sump, spot)
  const steps = Math.max(1, Math.ceil(drive.speed * seconds / .6))
  for (let i = steps - 1; i >= 0; i--) {
    const past = seconds * i / steps, time = age - past
    const pouring = time < 1.2, dripping = !pouring && time < 21 && (time - 1.2) % .25 < .05
    const track = pouring ? 0 : 1
    const half = pouring ? .25 : .04
    if (drive.speed <= 1 || !(pouring || dripping)) oil.lift(track)
    else paint(oil, track, ground, drive.heading, x - drive.vx * past, z - drive.vz * past, half, pouring ? 1 : .8)
  }
}

// What falls through the hole in the block.
const rodParts = ['rod', 'piston', 'valve', 'rod', 'valve', 'piston', 'valve', 'valve'] as const

const rodThrow: Show = {
  start(context) {
    const { drive, severity, sound, car, particles, debris, random, side } = context
    sound.bang({ crack: 1, thump: .7, decay: .07 })
    explode(context, .9, { roll: .05 * side, rise: -.3, hold: 1.5, release: 1.2 })
    const { x, y, z } = car.anchor(anchors.sump, spot)
    for (const part of rodParts.slice(0, Math.round(4 + 4 * severity))) {
      const aside = (3 + 3 * random()) * (random() < .5 ? -1 : 1)
      debris.throw({ x, y, z, ...launch(drive, .9, aside, 1.5 * random(), 0), part })
    }
    sparks(drive, particles, random, { x, y, z }, 15)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream: particles, random } = context
    // The broken rod clatters slower and slower.
    let moment = 0
    for (let i = 0, gap = .03; i < 10; i++, gap *= 1.25) {
      moment += gap
      if (reached(moment, age, seconds)) sound.tick(.8)
    }
    drip(context, age, seconds)
    const jitter = () => (random() * 2 - 1) * .5
    const { x, z } = car.anchor(anchors.sump, spot), y = spot.y - .05
    // Thinner puffs at speed leave the oil on the road in sight.
    const thicker = 1 + drive.speed / 20, carried = .25 + .45 * Math.min(1, drive.speed / 40)
    for (let i = born(40 * thicker, 0, 3, age, seconds) + born(10 * thicker, 3, 18, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past, ...launch(drive, carried, jitter(), jitter(), jitter()),
        r: .42, g: .45, b: .52, alpha: .7 / thicker, size: .4, grow: 2, life: 1.8, drag: 2.5, lift: .5,
      })
    }
    return age < 21
  },
}

// A steady fan of sparks from metal that drags along the road.
function grind({ drive, particles, random }: ShowContext, { x, y, z }: Vec, rate: number, seconds: number) {
  for (let i = Math.floor(rate * seconds + random()); i > 0; i--) {
    const past = random() * seconds
    particles.emit({
      x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
      ...launch(drive, .8, (random() * 2 - 1) * 3, 1 + 3.5 * random(), 0),
      shape: 1, glow: 1, r: 1, g: .75, b: .35, alpha: 1, size: .035, grow: .035, life: .35 + .5 * random(), drag: .5, lift: -9.8,
    })
  }
}

const exhaustDrop: Show = {
  start({ sound, beat, shake }) {
    sound.clang(.7)
    sound.bang({ crack: .3, thump: .4, decay: .05 })
    shake(.5)
    beat({ rise: -.5, push: .6, attack: .25, hold: 1.2, release: 1.5 })
  },
  frame(context, age, seconds) {
    const { drive, car, sound, particles, outlets, reduced } = context
    const bounce = .43 * (1 - Math.exp(-age / .06) * Math.cos(18 * age))
    car.setExhaustDrop(Math.min(.47, bounce + .03 * Math.sin(40 * age) * Math.min(1, drive.speed / 20)))
    const dragging = drive.speed > 3 && !drive.airborne
    sound.scrape(dragging ? Math.min(1, drive.speed / 25) : 0)
    if (!dragging) return true
    for (const { x, y, z } of outlets) {
      grind(context, { x, y, z }, 40 + 110 * Math.min(1, drive.speed / 30), seconds)
      // A steady light where the metal touches the road.
      if (!reduced) particles.emit({
        x, y, z, vx: drive.vx, vy: 0, vz: drive.vz,
        shape: 2, glow: 1, r: 1, g: .6, b: .25, alpha: .2, size: .4, grow: .4, life: .05,
      })
    }
    return true
  },
}

// A lasting fire. The first source gives half of the flames and all of the smoke.
function burn({ drive, severity, car, stream: particles, burnt, reduced, random }: ShowContext, wanted: number, seconds: number,
  sources: readonly (readonly [number, number, number])[]) {
  // Two shows that burn in the same place give the stronger fire, not the sum.
  const already = burnt.get(sources[0]) ?? 0
  const intensity = Math.max(0, wanted - already)
  burnt.set(sources[0], already + intensity)
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const births = (rate: number) => Math.floor(rate * intensity * seconds + random())
  // Fire spreads across the width of its source.
  function from([across, up, along]: readonly [number, number, number], raised = 0, width = 0) {
    const { x, y, z } = car.anchor([across + spread(width), up, along], spot)
    const past = random() * seconds
    return { x: x - drive.vx * past, y: y + raised, z: z - drive.vz * past, age: past }
  }
  const [main, ...others] = sources
  const source = () => !others.length || random() < .5 ? main : others[Math.floor(random() * others.length)]
  const fast = Math.min(1, drive.speed / 15), thicker = 1 + drive.speed / 12
  for (let i = births(150); i > 0; i--) particles.emit({
    ...from(source(), 0, .35), ...launch(drive, .85 + .1 * fast, spread(.5), 2.2 + 2.6 * random(), spread(.5)),
    glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .4, grow: (.7 + .5 * random()) * (.7 + .4 * severity),
    life: .3 + .4 * random(), drag: 1.2, lift: 3,
  })
  for (let i = births(25 * Math.min(3, thicker)); i > 0; i--) particles.emit({
    ...from(main, .5, .4), ...launch(drive, .3 + .6 * fast, 0, 2 + random() + drive.speed / 12, 0),
    r: .025, g: .025, b: .025, alpha: .7, size: .5 + .4 * fast, grow: 3 + random(), life: 3.5 - 1.7 * fast + random(), drag: 1.2, lift: .8,
  })
  for (let i = births(6); i > 0; i--) particles.emit({
    ...from(source()), ...launch(drive, .5, spread(2), 3 + 2 * random(), spread(2)),
    shape: 1, glow: 1, r: 1, g: .6, b: .2, alpha: 1, size: .02, grow: .02, life: 1 + random(), drag: .8, lift: -2,
  })
  if (!reduced && intensity > 0) particles.emit({
    ...from(main), vx: drive.vx, vy: 0, vz: drive.vz, age: 0,
    shape: 2, glow: 1, r: 1, g: .5, b: .15, alpha: .12 * intensity, size: 2.5, grow: 2.5, life: .05,
  })
}

// It builds for 3 s, burns until 25 s and settles to a smoulder.
export function fireIntensity(age: number) {
  if (age < 3) return Math.max(0, age / 3)
  return Math.max(.12, 1 - .88 * Math.max(0, age - 25) / 6)
}

const engineFire: Show = {
  start(context) {
    context.sound.bang({ crack: 0, thump: .6, decay: .25 })
    explode(context, .6, { yaw: .35 * context.side, push: -.5, attack: 1.2, hold: 4, release: 2 })
  },
  frame(context, age, seconds) {
    const intensity = fireIntensity(age)
    burn(context, intensity, seconds, [anchors.cowl, ...anchors.arches])
    context.sound.fire(intensity)
    if (reached(2, age, seconds)) context.car.setSoot('front')
    return true
  },
}

// Parts, sparks and shreds of fire in every upward direction.
function shower({ drive, particles, debris, random }: ShowContext, { x, y, z }: Vec,
  parts: readonly EnginePart[], sparkCount: number, fireCount: number) {
  const angle = () => random() * 2 * Math.PI
  parts.forEach((part, i) => {
    const a = angle(), out = 3 + 6 * random()
    // The big parts that everybody knows go highest, so they are seen above the roof.
    const rise = i < 4 ? 8 + 3 * random() : 4 + 6 * random()
    debris.throw({ x, y, z, ...launch(drive, .85, Math.sin(a) * out, rise, Math.cos(a) * out), part, spin: 6 + 14 * random() })
  })
  for (let i = 0; i < sparkCount; i++) {
    const a = angle(), climb = random(), out = Math.sqrt(1 - climb ** 2), speed = 8 + 10 * random()
    particles.emit({
      x, y, z, ...launch(drive, .85, Math.sin(a) * out * speed, climb * speed, Math.cos(a) * out * speed),
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .045, grow: .045, life: .5 + .6 * random(), drag: .6, lift: -9.8,
    })
  }
  for (let i = 0; i < fireCount; i++) {
    const a = angle(), out = 5 * random()
    particles.emit({
      x, y, z, ...launch(drive, .8, Math.sin(a) * out, 1 + 4 * random(), Math.cos(a) * out),
      glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .6, grow: 1.8, life: .4 + .3 * random(), drag: 1,
    })
  }
}

// A black column that keeps climbing out of an explosion.
function mushroom({ drive, particles, random }: ShowContext, { x, y, z }: Vec, count: number) {
  for (let i = 0; i < count; i++) particles.emit({
    x: x + random() - .5, y, z: z + random() - .5, ...launch(drive, .8, random() - .5, 2 + 1.5 * random(), random() - .5),
    r: .025, g: .025, b: .025, alpha: .75, size: 1, grow: 4, life: 3 + 1.5 * random(), drag: 1, lift: .9,
  })
}

const hollywood: Show = {
  frame(context, age, seconds) {
    const { drive, severity, car, particles, fireballs, decals, flash, sound, random, side } = context
    const start = failureMoment(drive.failures, drive.failureSeed, 'hollywood'), blast = start + .05
    const { x, z } = car.anchor(anchors.sump, spot), y = spot.y + .3
    const now = (moment: number) => reached(moment, age, seconds)
    if (now(start)) {
      sound.bang({ crack: .6, thump: .3, decay: .03 })
      for (let i = 0; i < 6; i++) particles.emit({
        x, y, z, ...launch(drive, .9, random() * 4 - 2, random(), random() * 2),
        r: .6, g: .6, b: .6, alpha: .5, size: .3, grow: 1.2, life: .6, drag: 2,
      })
    }
    if (now(blast)) {
      explode(context, 2, { fov: 5, push: -2, look: 1.5, roll: .08 * side, attack: .05, hold: 1.2, release: 1.5 })
      // Ahead of the engine, so the flying car shows in front of the fire.
      const ahead = { x: x + Math.cos(drive.heading), z: z + Math.sin(drive.heading) }
      fireballs.ignite({ ...ahead, y, radius: 2 + severity, vx: drive.vx, vz: drive.vz })
      flash.flash(1)
      decals.stamp('scorch', x, z, 3, 600)
      decals.stamp('glow', x, z, 8, .25)
      decals.stamp('ring', x, z, 9, .35)
      car.setSoot('front')
      shower(context, { x, y, z }, drive.failures & (bit.bonnetBlast | bit.engineEject) ? lowerParts : blastParts, 60, 30)
      fling(context, 'bonnet', { vy: 9, spin: [7, 1, 2], radius: .4 }, 3.4, 1.5 * side)
    }
    if (now(start + .17)) {
      const { x, z } = car.anchor([anchors.sump[0], anchors.sump[1], anchors.sump[2] - 1], spot)
      fireballs.ignite({ x, y: spot.y + 1.3, z, radius: 1.4, vx: drive.vx, vz: drive.vz })
      sound.boom(.5)
    }
    mushroom(context, { x, y: y + 1, z }, born(33, start + .2, start + 1.4, age, seconds))
    if (age > start + .3) {
      const heat = age < start + 20 ? .6 : .12
      burn(context, heat, seconds, [anchors.cowl, ...anchors.arches])
      sound.fire(heat)
    }
    return true
  },
}

// The bonnet goes straight up with the top of the engine, and the front wheels fold outward.
const bonnetBlast: Show = {
  start(context) {
    const { drive, sound, car, particles, debris, fireballs, decals, random, side, param } = context
    sound.clang(1)
    explode(context, 1.4, { look: 2, push: -1, roll: .05 * side, attack: .15, hold: .8, release: 1.8 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    fireballs.ignite({ x, y: y + .4, z, radius: 1.4, life: .9, vx: drive.vx, vz: drive.vz })
    decals.stamp('glow', x, z, 5, .2)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    topParts.forEach((part, i) => debris.throw({
      x, y, z, ...launch(drive, .9, spread(2.5), i < 3 ? 9 + 3 * random() : 6 + 5 * random(), spread(1.5)), part, spin: 5 + 7 * random(),
    }))
    for (let i = 0; i < 30; i++) particles.emit({
      x, y, z, ...launch(drive, .85, spread(6), 4 + 8 * random(), spread(4)),
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .04, grow: .04, life: .5 + .5 * random(), drag: .6, lift: -9.8,
    })
    fling(context, 'bonnet', { vy: 12 + 4 * param(0), spin: [9, 1, 2], radius: .4 }, 3.4, .8 * side)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream: particles, random } = context
    const thicker = 1 + drive.speed / 12
    const { x, y, z } = car.anchor(anchors.engine, spot)
    for (let i = born(10 * thicker, 0, 12, age, seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past, ...launch(drive, .9, 0, 2 + drive.speed / 12, 0),
        r: .025, g: .025, b: .025, alpha: .5, size: .4, grow: 2, life: 2, drag: 1.2, lift: .6,
      })
    }
    const dragging = drive.frontDrop > 0 && drive.speed > 2 && !drive.airborne
    sound.scrape(dragging ? Math.min(1, drive.speed / 25) : 0)
    // The car hides its own nose, so the sparks come from the folded wheels on both sides.
    if (dragging) for (const across of [-1.6, 1.6]) grind(context, car.anchor([across, .05, -1.3], spot), 60, seconds)
    return true
  },
}

// Fire and smoke on a piece that has left the car.
function torch({ stream: particles, random }: ShowContext, { at, velocity, landed }: Flying, flames: number, smoke: number, seconds: number) {
  const births = (rate: number) => Math.floor(rate * seconds + random())
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const place = () => {
    const past = random() * seconds
    return { x: at.x + spread(.2) - velocity.x * past, y: at.y + spread(.15) - velocity.y * past, z: at.z + spread(.2) - velocity.z * past, age: past }
  }
  const carried = landed ? 0 : .8
  for (let i = births(flames); i > 0; i--) particles.emit({
    ...place(), vx: carried * velocity.x + spread(.4), vy: carried * velocity.y + 1.5 + random(), vz: carried * velocity.z + spread(.4),
    glow: 1, r: 1, g: .25 + .3 * random(), b: .04, alpha: .8, size: .35, grow: .9, life: .3 + .4 * random(), drag: 1.2, lift: 3,
  })
  for (let i = births(smoke); i > 0; i--) particles.emit({
    ...place(), vx: carried * velocity.x, vy: carried * velocity.y + 1.5, vz: carried * velocity.z,
    r: .025, g: .025, b: .025, alpha: .7, size: .4, grow: 2, life: 1.8 + random(), drag: 1.2, lift: .8,
  })
}

// The engine leaves the car, burning, and sheds its top on the way.
function engineEject(): Show {
  let engine: Flying | undefined, landedAt = Infinity
  return {
    frame(context, age, seconds) {
      const { drive, sound, car, particles, debris, decals, random, side, param, beat, shake } = context
      const start = failureMoment(drive.failures, drive.failureSeed, 'engineEject')
      const now = (moment: number) => reached(moment, age, seconds)
      const spread = (reach: number) => (random() * 2 - 1) * reach
      if (now(start)) {
        explode(context, 1.5, { push: -1.5, look: 2.5, attack: .2, hold: 1.5, release: 1.5 })
        const { x, y, z } = car.anchor(anchors.engine, spot)
        context.fireballs.ignite({ x, y: y + .3, z, radius: 1.1, life: .8, vx: drive.vx, vz: drive.vz })
        sparks(drive, particles, random, { x, y, z }, 20)
        for (const part of ['sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve'] as const) debris.throw({
          x, y, z, ...launch(drive, .9, spread(4), 4 + 5 * random(), spread(3)), part, spin: 8 + 8 * random(),
        })
        fling(context, 'bonnet', { vy: 7, spin: [5, 2, 3], radius: .4 }, 3, 2 * side)
        engine = fling(context, 'engine', { vy: 10 + 2 * param(0), spin: [3, 4, 1], radius: .3 }, 3.6, -.8 * side)
      }
      if (engine) {
        if (engine.landed && landedAt === Infinity) {
          landedAt = age
          const { x, y, z } = engine.at
          decals.stamp('scorch', x, z, 1, 600)
          shake(.5)
          beat({ rise: -.3, hold: .3, release: .8 })
          for (const part of ['piston', 'rod', 'piston', 'rod'] as const) debris.throw({
            x, y, z, vx: .9 * engine.velocity.x + spread(3), vy: 2 + 2 * random(), vz: .9 * engine.velocity.z + spread(3), part,
          })
        }
        if (!engine.landed) {
          torch(context, engine, 160, 35, seconds)
          // The explosion under the bonnet would already have taken these.
          if (!(drive.failures & bit.bonnetBlast)) (['rockerCover', 'carburettor', 'airFilter'] as const).forEach((part, i) => {
            if (!now(start + .4 * (i + 1))) return
            const { at: { x, y, z }, velocity } = engine!
            const aside = (2 + random()) * (i % 2 ? -1 : 1)
            debris.throw({ x, y, z, ...launch(drive, .9, aside, velocity.y, 0), part })
          })
        } else if (age < landedAt + 15) torch(context, engine, 40, 14, seconds)
      }
      if (age > start + .2) {
        const heat = age < start + 10 ? .3 : .08
        burn(context, heat, seconds, [anchors.engine])
        sound.fire(heat)
      }
      return true
    },
  }
}

// Fuel burns in two lines behind the rear tyres.
function fireTrails(): Show {
  const laid: { x: number; y: number; z: number; age: number }[] = []
  return {
    start(context) {
      explode(context, 1.2, { rise: 1.2, push: -1.5, fov: 3, attack: .5, hold: 3 + 2 * context.param(0), release: 2 })
    },
    frame(context, age, seconds) {
      const { drive, sound, car, stream: particles, fire, ground, outlets, random, param } = context
      const end = 3 + 2 * param(0)
      const spread = (reach: number) => (random() * 2 - 1) * reach
      const births = (rate: number) => Math.floor(rate * seconds + random())
      const pouring = age < end && drive.speed > 1 && !drive.airborne
      anchors.rearContacts.forEach((contact, track) => {
        if (!pouring) return fire.lift(track)
        const { x, y, z } = car.anchor(contact, spot)
        const steps = Math.max(1, Math.ceil(drive.speed * seconds / .6))
        for (let i = steps - 1; i >= 0; i--) {
          const past = seconds * i / steps
          paint(fire, track, ground, Math.atan2(drive.vz, drive.vx), x - drive.vx * past, z - drive.vz * past, .3, 1)
        }
        laid.push({ x, y, z, age })
        if (laid.length > 128) laid.shift()
        // Most of the road on fire is behind the camera at speed, so the flames gather at the tyres.
        for (let i = births(110); i > 0; i--) {
          const past = random() * seconds
          particles.emit({
            x: x - drive.vx * past + spread(.12), y, z: z - drive.vz * past + spread(.12), age: past,
            ...launch(drive, .9, spread(.4), 1.6 + 1.8 * random(), 0),
            glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .35, grow: .8, life: .3 + .35 * random(), drag: 1, lift: 3,
          })
        }
      })
      if (age < end) for (const outlet of outlets) flameJet(context, outlet, births(80), seconds)
      const burning = laid.filter(point => age - point.age < 5)
      if (burning.length) {
        const place = () => {
          const { x, y, z } = burning[Math.floor(random() * burning.length)]
          return { x: x + spread(.2), y, z: z + spread(.2) }
        }
        for (let i = births(60); i > 0; i--) particles.emit({
          ...place(), vx: 0, vy: 1.5 + random(), vz: 0,
          glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .35, grow: .9, life: .3 + .3 * random(), lift: 3,
        })
        for (let i = births(10); i > 0; i--) particles.emit({
          ...place(), vx: 0, vy: 1.2, vz: 0, r: .025, g: .025, b: .025, alpha: .5, size: .4, grow: 2, life: 2.5, drag: 1, lift: .6,
        })
        sound.fire(.25)
      } else sound.fire(0)
      // The hot tyres smoke on.
      for (let i = born(10, end, end + 10, age, seconds); i > 0; i--) for (const contact of anchors.rearContacts) {
        const { x, y, z } = car.anchor(contact, spot)
        particles.emit({
          x, y, z, ...launch(drive, .8, 0, .5, 0), r: .7, g: .7, b: .7, alpha: .4, size: .45, grow: 1.6, life: 1.5, drag: 2, lift: .4,
        })
      }
      return age < end + 10
    },
  }
}

// The drivetrain locks and throws the car sideways. The slide itself belongs to the drive.
const broadside: Show = {
  start(context) {
    const { side, seconds } = broadsideThrow(context.drive.failureSeed)
    lockUp(context, { yaw: -.25 * side, roll: .07 * side, push: .8, attack: .3, hold: seconds, release: 1.2 })
  },
  frame(context, _age, seconds) {
    const { drive } = context
    if (Math.abs(drive.sideslip) > .3 && drive.speed > 3) tyreSmoke(context, [...anchors.frontContacts, ...anchors.rearContacts], .8, seconds)
    else if (drive.seized && drive.speed > 2) tyreSmoke(context, anchors.frontContacts, .3, seconds)
    return true
  },
}

// Fire creeps back under the car to the fuel tank, which goes off in front of the camera.
const tankBlast: Show = {
  start(context) {
    const fuse = failureMoment(context.drive.failures, context.drive.failureSeed, 'tankBlast')
    context.beat({ push: 1.5, attack: fuse, hold: fuse, release: .3 })
  },
  frame(context, age, seconds) {
    const { drive, severity, sound, car, particles, fireballs, decals, flash, random, side } = context
    const blast = failureMoment(drive.failures, drive.failureSeed, 'tankBlast')
    if (age < blast) {
      const along = age / blast
      const [, low, front] = anchors.sump, [, high, back] = anchors.tank
      burn(context, .2, seconds, [[0, low + (high - low) * along, front + (back - front) * along]])
      burn(context, .3 * along, seconds, [anchors.tank])
      sound.steam(along)
      sound.fire(.5 * along)
      return true
    }
    if (reached(blast, age, seconds)) {
      sound.steam(0)
      explode(context, 2, { push: -2.5, fov: 5, roll: .1 * side, attack: .05, hold: .4, release: 1.5 })
      flash.flash(1)
      const { x, y, z } = car.anchor(anchors.tank, spot)
      fireballs.ignite({ x, y: y + .4, z, radius: 1.5 + .5 * severity, life: 1.2, vx: drive.vx, vz: drive.vz })
      decals.stamp('scorch', x, z, 2.5, 600)
      decals.stamp('glow', x, z, 7, .25)
      decals.stamp('ring', x, z, 8, .35)
      for (let i = 0; i < 40; i++) {
        const a = (random() - .5) * Math.PI, out = 4 + 6 * random()
        particles.emit({
          x, y, z, ...launch(drive, .9, Math.sin(a) * out, 3 + 5 * random(), -Math.cos(a) * out),
          shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .045, grow: .045, life: .5 + .6 * random(), drag: .6, lift: -9.8,
        })
      }
      car.setSoot('rear')
      car.setExhaustDrop(.43)
      const bumper = car.detach('rearBumper')
      if (bumper) context.props.launch(bumper, context.scene, { ...launch(drive, 1, 1.2 * side, 5, -6), spin: [8, 3, 2], radius: .15 })
    }
    if (age > blast + .2) {
      const heat = age < blast + 15 ? .7 : .12
      burn(context, heat, seconds, [anchors.tank, ...anchors.rearArches])
      sound.fire(heat)
    }
    return true
  },
}

// Send a part of the car flying. It comes down behind the car, in view. Nothing happens if the car has already lost it.
function fling(context: ShowContext, part: CarPart, flight: Omit<Flight, 'guide'>, back: number, side: number) {
  const mesh = context.car.detach(part)
  return mesh && context.props.launch(mesh, context.scene, {
    ...flight, guide: { back, side, carrier: () => {
      const { point: [x, z], heading, vx, vz } = context.drive
      return { x, z, heading, vx, vz }
    } },
  })
}

export const shows: Partial<Record<OutcomeId, Show>> = {
  puff, limp, backfireBlast, smokeScreen, geyser, bonnetPop, seize, rodThrow, exhaustDrop, engineFire, hollywood, bonnetBlast, broadside, tankBlast,
  // These remember what they left on the road, so every failure gets its own.
  get engineEject() { return engineEject() },
  get fireTrails() { return fireTrails() },
}

// Presentation only. It watches the drive for new outcomes and plays one show for each.
export function createFailureEffects({
  particles, debris, props, oil, fire, fireballs, decals, flash, scene, ground, sound, car, camera, random = Math.random,
}: {
  particles: Pick<Particles, 'emit' | 'stats'>
  debris: Pick<Debris, 'throw' | 'update' | 'clear'>
  props: Pick<Props, 'launch' | 'update' | 'clear'>
  oil: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fire: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fireballs: Pick<Fireballs, 'ignite' | 'advance' | 'clear'>
  decals: Pick<GroundDecals, 'stamp' | 'advance' | 'clear'>
  flash: Pick<Flash, 'flash' | 'advance' | 'clear'>
  scene: THREE.Object3D
  ground(x: number, z: number): number
  sound: FailureSound
  car: FailureCar
  camera: FailureCamera
  random?: () => number
}) {
  const outlets = [new THREE.Vector3(), new THREE.Vector3()] as const
  // Shows share these three lasting sounds. The loudest request of each frame wins.
  const wanted: Partial<Record<'steam' | 'scrape' | 'fire', number>> = {}
  const want = (name: keyof typeof wanted) => (level: number) => { wanted[name] = Math.max(wanted[name] ?? 0, level) }
  const mixed: FailureSound = { ...sound, steam: want('steam'), scrape: want('scrape'), fire: want('fire') }
  function mix() {
    for (const name of ['steam', 'scrape', 'fire'] as const) {
      const level = wanted[name]
      if (level !== undefined) sound[name](level)
      wanted[name] = undefined
    }
  }
  const backward = new THREE.Vector3()
  const running: { show: Show; context: ShowContext; age: number }[] = []
  let seen = 0, cylinders = 4, reducedMotion = false, tickRest = 0

  // Above 1,100 live particles the lasting smoke and fire thin out, down to a quarter, so bursts always find room.
  const burnt = new Map<unknown, number>()
  let room = 1, credit = 0
  const stream: ShowContext['stream'] = {
    emit(particle) {
      credit += room
      if (credit < 1) return
      credit -= 1
      particles.emit(particle)
    },
  }

  function aim() {
    outlets.forEach((outlet, i) => car.tailpipe(i, outlet, backward))
  }

  function begin(drive: Drive, { id, index }: Outcome) {
    const show = shows[id]
    if (!show) return
    const { failureSeed: seed, failureSeverity: severity } = drive
    const context: ShowContext = {
      drive, severity, param: slot => failureParam(seed, index, slot),
      flash: { flash: (strength: number) => { if (!reducedMotion) flash.flash(strength) } },
      particles, stream, burnt, debris, props, oil, fire, fireballs, decals, scene, ground, sound: mixed, car, outlets, backward, reduced: reducedMotion, random,
      beat: beat => camera.direct(beat, .5 + .5 * severity),
      shake: (shake, shakeHold = 0) => camera.direct({ shake, shakeHold }),
      side: failureParam(seed, index, 7) < .5 ? -1 : 1,
    }
    show.start?.(context)
    if (show.frame) running.push({ show, context, age: 0 })
  }

  // Parts strike sparks from the road. The ticks are rationed, so a shower of parts does not turn into noise.
  function bounce(x: number, y: number, z: number, speed: number, heavy = false) {
    if (speed > 3 || heavy) for (let i = heavy ? 12 : 3; i > 0; i--) particles.emit({
      x, y, z, vx: (random() * 2 - 1) * 3, vy: 1 + 2 * random(), vz: (random() * 2 - 1) * 3,
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .02, grow: .02, life: .2 + .2 * random(), drag: .6, lift: -9.8,
    })
    if (heavy) {
      sound.clang(Math.min(1, speed / 6))
      sound.bang({ crack: 0, thump: Math.min(1, speed / 6), decay: .08 })
      return
    }
    if (tickRest > 0) return
    tickRest = 1 / 12
    sound.tick(Math.min(1, speed / 8))
  }

  return {
    // An explosion without a failure, to compare the strengths in the lab.
    boom(strength: number) {
      explode({ sound, beat: camera.direct, shake: (shake, shakeHold) => camera.direct({ shake, shakeHold }) }, strength)
    },
    observe(drive: Drive) {
      let fresh = drive.failures & ~seen
      // A limping engine can lose another cylinder. The outcome is the same one again.
      if (drive.cylinders < cylinders) fresh |= drive.failures & bit.limp
      cylinders = drive.cylinders
      if (!fresh) return
      seen |= fresh
      aim()
      for (const outcome of catalogue) if (fresh & outcome.bit) begin(drive, outcome)
    },
    render(drive: Drive, seconds: number, reduced: boolean) {
      reducedMotion = reduced
      tickRest -= seconds
      debris.update(seconds, bounce)
      props.update(seconds, bounce)
      fireballs.advance(seconds)
      decals.advance(seconds)
      flash.advance(seconds, reduced)
      oil.advance(seconds)
      fire.advance(seconds)
      if (!running.length) return
      room = Math.max(.25, Math.min(1, (1800 - particles.stats().live) / 700))
      burnt.clear()
      aim()
      for (let i = running.length - 1; i >= 0; i--) {
        const entry = running[i]
        entry.age += seconds
        entry.context.drive = drive
        entry.context.reduced = reduced
        if (!entry.show.frame!(entry.context, entry.age, seconds)) running.splice(i, 1)
      }
      mix()
    },
    reset() {
      running.length = 0
      seen = 0
      cylinders = 4
      debris.clear()
      props.clear()
      fireballs.clear()
      decals.clear()
      flash.clear()
      oil.clear()
      fire.clear()
      for (const name of ['steam', 'scrape', 'fire'] as const) wanted[name] = undefined
      sound.steam(0)
      sound.scrape(0)
      sound.fire(0)
      car.restore()
    },
    get running() { return running.length },
  }
}
