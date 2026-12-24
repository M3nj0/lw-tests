import * as THREE from 'three'
import { anchors } from '../rally-car.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { Drive } from './course.ts'
import { emitSparks } from './exhaust.ts'
import { bit, catalogue, failureParam, type Outcome, type OutcomeId } from './failure.ts'
import type { Particle, Particles } from './particles.ts'
import type { BangLevels } from './sound.ts'

type FailureSound = {
  bang(levels: BangLevels): void
  pop(strength: number): void
  clang(level: number): void
  steam(level: number): void
  tick(level: number): void
}
type FailureCar = {
  tailpipe(index: number, position: THREE.Vector3, backward: THREE.Vector3): void
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  setExhaustHeat(level: number): void
  setBonnet(angle: number): void
  restore(): void
}

type FailureCamera = { direct(beat: Beat, scale?: number): void }

export type ShowContext = {
  drive: Drive
  severity: number
  param(slot: number): number            // fixed detail of this outcome, 0 to 1
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: FailureSound
  car: FailureCar
  outlets: readonly [THREE.Vector3, THREE.Vector3]
  backward: THREE.Vector3
  reduced: boolean
  random(): number
  beat(beat: Beat): void                 // move the camera, by an amount that grows with the severity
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

type Puff = Omit<Particle, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>

// Send a particle out of a pipe. `carried` is the share of the car's speed it keeps.
function exhale({ drive, particles, backward, random }: ShowContext, outlet: THREE.Vector3,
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

const puff: Show = {
  start({ sound, beat }) {
    sound.bang({ crack: 0, thump: .5, decay: .09 })
    beat({ push: .4, hold: .5, attack: .25, release: 1.2 })
  },
  frame(context, age, seconds) {
    for (const moment of [0, .12, .26]) if (reached(moment, age, seconds)) smokeBall(context)
    for (let i = born(4, .4, 5.4, age, seconds); i > 0; i--) for (const outlet of context.outlets) {
      exhale(context, outlet, .2, 1, 0, { r: .5, g: .5, b: .5, alpha: .15, size: .1, grow: .5, life: 1.5, drag: 3, lift: .35 })
    }
    return age < 5.4
  },
}

// The lasting look of a limping engine belongs to the exhaust.
const limp: Show = {
  start(context) {
    const { drive, sound, particles, outlets, backward, random } = context
    sound.bang({ crack: .6, thump: .5, decay: .06 })
    context.beat({ shake: .12, rise: -.15, hold: .4, release: .8 })
    smokeBall(context)
    for (const outlet of outlets) emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 8)
  },
}

const backfireBlast: Show = {
  start({ drive, sound, car, particles, outlets, backward, reduced, random, beat }) {
    sound.bang({ crack: 1.1, thump: .9, decay: .12, hold: .03 })
    beat({ shake: .3, push: -.5, fov: 2, hold: .15, attack: .04, release: .5 })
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
    const { drive, severity, param, sound, car, particles, outlets, backward, random } = context
    const jet = born(110, 0, .35, age, seconds), afterburn = born(20, .35, 1.85, age, seconds)
    for (const outlet of outlets) {
      for (let i = 0; i < jet; i++) {
        exhale(context, outlet, 1, (10 + 8 * random()) * (.8 + .4 * severity), 1, {
          glow: 1, r: 1, g: .5 + .3 * random(), b: .12, alpha: 1, size: .16, grow: .5 + .2 * random(), life: .12 + .1 * random(),
        }, random() * seconds)
      }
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

// The front tyres smoke for as long as they stay locked. The marks and the squeal follow from the drive itself.
const seize: Show = {
  start({ drive, sound, car, particles, random, beat }) {
    sound.bang({ crack: .3, thump: 1, decay: .1 })
    beat({ shake: .3, push: 1.2, rise: -.2, hold: .35, attack: .1, release: .8 })
    const { x, y, z } = car.anchor(anchors.sump, spot)
    for (let i = 0; i < 20; i++) particles.emit({
      x, y, z, ...launch(drive, .8, (random() * 2 - 1) * 3, 2 * random(), 0),
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .03, grow: .03, life: .3 + .4 * random(), drag: .6, lift: -9.8,
    })
  },
  frame({ drive, car, particles, random }, _age, seconds) {
    if (!drive.seized || drive.speed <= 2) return true
    const jitter = () => (random() * 2 - 1) * .4
    // The puffs follow the distance covered, so that they join into a trail at any speed.
    const count = Math.floor(Math.min(110, 30 + 2.5 * drive.speed) * seconds + random())
    for (let i = 0; i < count; i++) for (const contact of anchors.frontContacts) {
      const { x, y, z } = car.anchor(contact, spot)
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
        vx: .3 * drive.vx + jitter(), vy: .5 + jitter(), vz: .3 * drive.vz + jitter(),
        r: .8, g: .8, b: .8, alpha: .3, size: .45, grow: 1.6 + .6 * random(), life: 1.2 + .6 * random(), drag: 2, lift: .4,
      })
    }
    return true
  },
}

const metals = [0x989baa, 0x303443, 0xffa634, 0xb8322a].map(hex => new THREE.Color(hex))

const bonnetPop: Show = {
  start({ drive, severity, sound, car, particles, debris, random, beat, side }) {
    sound.bang({ crack: .9, thump: .8, decay: .1 })
    sound.clang(1)
    sound.steam(1)
    beat({ shake: .35, push: .8, look: .4, roll: .03 * side, hold: .3, release: .9 })
    const { x, y, z } = car.anchor(anchors.engine, spot)
    const spread = (reach: number) => (random() * 2 - 1) * reach
    for (let i = Math.round(10 + 14 * severity); i > 0; i--) {
      const { r, g, b } = metals[Math.min(metals.length - 1, Math.floor(random() * metals.length))]
      debris.throw({
        x, y, z, ...launch(drive, .85, spread(2.5), 6 + 5 * random(), spread(1.5)), r, g, b,
        size: .05 + .09 * random(), stretch: 1 + 1.5 * random(), spin: 6 + 14 * random(),
      })
    }
    for (let i = 0; i < 20; i++) particles.emit({
      x, y, z, ...launch(drive, .85, spread(1.5), 3 + 3 * random() + spread(1.5), spread(1.5)),
      r: .9, g: .9, b: .9, alpha: .5, size: .4, grow: 2.2, life: 1.6 + .8 * random(), drag: 1.5, lift: .6,
    })
    for (let i = 0; i < 40; i++) particles.emit({
      x, y, z, ...launch(drive, .9, spread(2.5), 5 + 5 * random(), 0),
      shape: 1, r: .02, g: .015, b: .01, alpha: .9, size: .05, grow: .05, life: 1.2 + .6 * random(), drag: .3, lift: -9.8,
    })
  },
  frame({ drive, car, sound, particles, reduced, random }, age, seconds) {
    // It springs against its stops, then shakes in the wind.
    const judder = reduced ? 0 : .07 * Math.sin(31 * age) * Math.min(1, drive.speed / 30)
    car.setBonnet(1.257 * (1 - Math.exp(-age / .05) * Math.cos(22 * age)) + judder)
    if (age - seconds >= 12) return true
    sound.steam(Math.max(0, 1 - age / 12))
    // 14 puffs per second at first and 3 at the end. Speed adds more, so that they still join into a stream.
    const thicker = 1 + drive.speed / 12
    const puffs = (time: number) => Math.floor(thicker * (14 * Math.min(12, time) - 11 / 24 * Math.min(12, time) ** 2))
    const { x, y, z } = car.anchor(anchors.engine, spot)
    for (let i = puffs(age) - puffs(age - seconds); i > 0; i--) {
      const past = random() * seconds
      particles.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past, ...launch(drive, .9, 0, 2.2 + drive.speed / 25, 0),
        r: .9, g: .9, b: .9, alpha: .4, size: .3, grow: 1.6, life: 1.4, drag: 1.5, lift: .5,
      })
    }
    return true
  },
}

export const shows: Partial<Record<OutcomeId, Show>> = { puff, limp, backfireBlast, bonnetPop, seize }

// Presentation only. It watches the drive for new outcomes and plays one show for each.
export function createFailureEffects({ particles, debris, sound, car, camera, random = Math.random }: {
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw' | 'update' | 'clear'>
  sound: FailureSound
  car: FailureCar
  camera: FailureCamera
  random?: () => number
}) {
  const outlets = [new THREE.Vector3(), new THREE.Vector3()] as const
  const backward = new THREE.Vector3()
  const running: { show: Show; context: ShowContext; age: number }[] = []
  let seen = 0, cylinders = 4, reducedMotion = false, tickRest = 0

  function aim() {
    outlets.forEach((outlet, i) => car.tailpipe(i, outlet, backward))
  }

  function begin(drive: Drive, { id, index }: Outcome) {
    const show = shows[id]
    if (!show) return
    const { failureSeed: seed, failureSeverity: severity } = drive
    const context: ShowContext = {
      drive, severity, param: slot => failureParam(seed, index, slot),
      particles, debris, sound, car, outlets, backward, reduced: reducedMotion, random,
      beat: beat => camera.direct(beat, .5 + .5 * severity),
      side: failureParam(seed, index, 7) < .5 ? -1 : 1,
    }
    show.start?.(context)
    if (show.frame) running.push({ show, context, age: 0 })
  }

  // Parts strike sparks from the road. The ticks are rationed, so a shower of parts does not turn into noise.
  function bounce(x: number, y: number, z: number, speed: number) {
    if (speed > 3) for (let i = 0; i < 3; i++) particles.emit({
      x, y, z, vx: (random() * 2 - 1) * 3, vy: 1 + 2 * random(), vz: (random() * 2 - 1) * 3,
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .02, grow: .02, life: .2 + .2 * random(), drag: .6, lift: -9.8,
    })
    if (tickRest > 0) return
    tickRest = 1 / 12
    sound.tick(Math.min(1, speed / 8))
  }

  return {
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
      if (!running.length) return
      aim()
      for (let i = running.length - 1; i >= 0; i--) {
        const entry = running[i]
        entry.age += seconds
        entry.context.drive = drive
        entry.context.reduced = reduced
        if (!entry.show.frame!(entry.context, entry.age, seconds)) running.splice(i, 1)
      }
    },
    reset() {
      running.length = 0
      seen = 0
      cylinders = 4
      debris.clear()
      car.restore()
    },
    get running() { return running.length },
  }
}
