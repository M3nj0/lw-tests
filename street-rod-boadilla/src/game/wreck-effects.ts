// Shows what happens to a wreck once the crash is over. Presentation only: which ending begins and when comes from the simulation.
// It uses the generic blocks and none of the shows of an engine failure.
import * as THREE from 'three'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { comboAt, crashComboBit, encore, jingle } from './crash-combos.ts'
import type { Drive } from './course.ts'
import { lamps } from './damage.ts'
import { endingBit, endings } from './endings.ts'
import type { GroundDecals } from './ground-decals.ts'
import { createHubcap } from './hubcap.ts'
import type { Particles } from './particles.ts'
import { detail } from './random.ts'
import type { createSetPieces } from './set-pieces.ts'
import type { createWreckFire } from './wreck-fire.ts'

export type WreckedCar = {
  group: THREE.Object3D
  skin: { looks: THREE.Vector4[] }
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
}
export type WreckSound = {
  tick(level: number): void
  tube(level: number, pitch?: number): void
  clang(level: number): void
  knock(level: number): void
  horn(level: number, pitch?: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<typeof endings[number]['id'], number>
// Seconds that the horn blares before the battery gives in, that the lamps flicker, and that hot metal ticks. The first is the least, the second comes on top.
const blares = [3.2, 3], dying = 1.1, flickers = [2.2, 2], cools = 16
// What runs out stays for the rest of the run.
const forever = 1e5

export function createWreckEffects({ car, scene, view, ground, particles, decals, fire, pieces, sound, random = Math.random }: {
  car: WreckedCar
  scene: THREE.Object3D
  view: THREE.Vector3                     // where the camera is
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  decals: Pick<GroundDecals, 'stamp' | 'advance' | 'clear'>
  fire: Pick<ReturnType<typeof createWreckFire>, 'observe' | 'render' | 'reset' | 'dispose'>
  pieces: Pick<ReturnType<typeof createSetPieces>, 'render' | 'reset' | 'dispose'>
  sound: WreckSound
  random?: () => number
}) {
  const hubcap = createHubcap(ground, sound), spot = new THREE.Vector3(), way = new THREE.Vector3()
  scene.add(hubcap.mesh)
  const spread = (reach: number) => (random() * 2 - 1) * reach
  let shown = 0, blaring = false, dimmed = false, ticks = 0, puffs = 0

  function dim(level: number) {
    dimmed = level > 0
    for (const name of [...lamps, 'spotLeft', 'spotRight'] as Piece[]) car.skin.looks[pieceIndex[name]].y = Math.max(level, 0)
  }

  function begin({ wreck, harm, wheels, crashCombos, obstacles, point }: Drive, bit: number) {
    const chance = (slot: number) => detail(wreck.seed, 90, slot)
    if (bit === endingBit.hubcap) {
      // From the wheel that the camera sees best, across the picture and away from what the car struck.
      let nearest = Infinity
      wheels.forEach(({ right, ahead }, i) => {
        const { x, z } = car.anchor([1.35 * right, .34, -ahead], spot), far = Math.hypot(x - view.x, z - view.z)
        if (harm.limbs[i].lost || far >= nearest) return
        nearest = far
        way.copy(spot)
      })
      if (nearest === Infinity) return
      const goal = crashCombos?.goal && obstacles.get(crashCombos.goal)
      if (goal) {
        // Round the car, not through it.
        const [atX, atZ] = point, alongX = goal.ax - way.x, alongZ = goal.az - way.z, long = Math.hypot(alongX, alongZ) || 1, side = Math.sign(alongX * (way.z - atZ) - alongZ * (way.x - atX)) || 1
        const short = 1 - (goal.radius + .23) / long
        hubcap.rollTo(way.x, way.z, way.x + short * alongX, way.z + short * alongZ, way.x + .5 * alongX - side * .7 * alongZ, way.z + .5 * alongZ + side * .7 * alongX, encore.rolls)
        sound.tube(.5)
        sound.clang(.3)
        return
      }
      const towards = Math.atan2(view.z - way.z, view.x - way.x), side = Math.sin(towards) * wreck.wayX - Math.cos(towards) * wreck.wayZ > 0 ? 1 : -1
      hubcap.roll(way.x, way.z, towards + side * (1 + .3 * chance(0)), side, 2.3 + .7 * chance(2))
      sound.tube(.5)
      sound.clang(.3)
    } else if (bit === endingBit.puddle) {
      const { x, z } = car.anchor([chance(4) < .5 ? -.7 : .7, .4, wreck.rest === 'embedded' ? .4 : -.4], spot)
      decals.stamp('pool', x, z, 2.1 + .5 * chance(3), forever)
    } else if (bit === endingBit.dropOpen) sound.knock(.8)
  }

  // An explosion ends the noise and the light.
  function hush() {
    if (blaring) sound.horn(0)
    if (dimmed) dim(0)
    blaring = dimmed = false
  }

  // The horn and the lamps in turns with the lantern on the roof.
  function concert(age: number) {
    const on = jingle(age)
    dim(on > 0 ? 0 : 1)
    const honks = on > 0
    if (honks !== blaring) sound.horn(honks ? .9 : 0, 1 - .12 * Math.max(0, age - 5))
    blaring = honks
  }

  function show({ wreck, crashCombos }: Drive, seconds: number) {
    const festive = crashCombos && (crashCombos.begun & crashComboBit.christmasTree) !== 0
    if (festive) concert(crashCombos.ages[comboAt.christmasTree])
    const { endings: now, ages, seed } = wreck, chance = (slot: number) => detail(seed, 91, slot)
    if (now & endingBit.horn && !festive) {
      // The battery holds for a while, and then the note sags and dies.
      const left = ages[at.horn] - blares[0] - blares[1] * chance(0), on = left < dying
      if (on || blaring) sound.horn(on ? left < 0 ? 1 : 1 - .8 * left / dying : 0, left < 0 ? 1 : 1 - .3 * left / dying)
      blaring = on
    }
    if (now & endingBit.flicker && !festive) {
      const age = ages[at.flicker], end = flickers[0] + flickers[1] * chance(1)
      const step = Math.floor(age * 13)
      dim(age > end ? 1 : detail(seed, step, 92) < .25 + .6 * age / end ? .95 : 0)
      if (age > end - .1 && age < end) sound.tick(.5)
    }
    if (now & endingBit.ticking) {
      const age = ages[at.ticking], left = 1 - age / cools
      if (left > 0) {
        // Slower and slower as it cools.
        ticks -= seconds
        if (ticks <= 0) {
          ticks = (.14 + .1 * age) * (.5 + random())
          sound.tick(.35 + .5 * random())
        }
        puffs += seconds * 16 * left
        for (; puffs >= 1; puffs--) {
          const { x, y, z } = car.anchor([spread(.6), .95, -1.5 + spread(.35)], spot), white = .6 + .1 * random()
          particles.emit({ x, y, z, vx: spread(.25), vy: .5 + .5 * random(), vz: spread(.25), r: white, g: white, b: 1.04 * white, alpha: .2 + .16 * left, size: .16, grow: .8 + .5 * random(), life: 1.3 + random(), drag: 1, lift: .7, spin: spread(.8) })
        }
      }
    }
  }

  return {
    reset() {
      fire.reset()
      pieces.reset()
      if (!shown) return
      hush()
      hubcap.clear()
      decals.clear()
      shown = ticks = puffs = 0
    },
    dispose() {
      hubcap.dispose()
      fire.dispose()
      pieces.dispose()
    },
    // Once per tick.
    observe(drive: Drive) {
      const { endings: now } = drive.wreck
      fire.observe(drive)
      if (now === shown) return
      for (const { bit } of endings) if (now & bit && !(shown & bit)) begin(drive, bit)
      shown = now
    },
    render(drive: Drive, seconds: number) {
      if (!shown || seconds <= 0) return
      hubcap.update(seconds)
      decals.advance(seconds)
      fire.render(drive, seconds)
      pieces.render(drive, seconds)
      if (drive.wreck.blasts) hush()
      else show(drive, seconds)
    },
  }
}
