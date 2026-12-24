// The steam of a burst radiator: a jet through the grille and the edges of the bonnet, then a plume that thins out over a car that has stopped.
// It belongs to the crash and shares nothing with the shows of an engine failure. Presentation only.
import * as THREE from 'three'
import type { Drive } from './course.ts'
import type { Particles } from './particles.ts'

const vents = [[0, .72, -2.02], [-.55, .92, -1.85], [.55, .92, -1.85], [0, .95, -1.2]] as const

export function createRadiatorSteam({ car, particles, sound, random = Math.random }: {
  car: { group: THREE.Object3D; anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3 }
  particles: Pick<Particles, 'emit'>
  sound: { hold(voice: 'jet', level: number): void; pop(strength: number): void; knock(level: number): void; clang(level: number): void }
  random?: () => number
}) {
  const spot = new THREE.Vector3(), nose = new THREE.Vector3()
  const spread = (reach: number) => (random() * 2 - 1) * reach
  let puffs = 0, level = 0, burst = false, stopped = false

  return {
    reset() {
      if (level) sound.hold('jet', 0)
      puffs = level = 0
      burst = stopped = false
    },
    render(drive: Drive, seconds: number) {
      const { steaming, life, dead } = drive.harm
      if (!steaming || seconds <= 0) return
      // Full pressure until the engine stops, and what is left boils off over half a minute.
      const force = steaming < life ? 1 : Math.max(0, .75 * Math.exp(-(steaming - life) / 11) - .03)
      if (!burst) {
        burst = true
        sound.pop(1.2)
        sound.clang(.5)
        puffs = 14
      }
      if (dead && !stopped) {
        stopped = true
        sound.knock(.8)
        sound.clang(.35)
      }
      if (level !== force) sound.hold('jet', level = force)
      puffs += seconds * (12 + 52 * force) * (force ? 1 : 0)
      nose.set(0, 0, -1).transformDirection(car.group.matrixWorld)
      for (; puffs >= 1; puffs--) {
        const pick = random(), vent = pick < .5 ? 0 : pick < .7 ? 1 : pick < .9 ? 2 : 3, { x, y, z } = car.anchor(vents[vent], spot)
        const jet = vent ? .4 : 2.6 + 2.4 * random(), up = (vent ? 2.6 : 1.5) + 1.8 * random(), white = .52 + .1 * random()
        particles.emit({
          x: x + spread(.12), y, z: z + spread(.12),
          vx: .8 * drive.vx + force * jet * nose.x + spread(.7), vy: (.4 + .6 * force) * up, vz: .8 * drive.vz + force * jet * nose.z + spread(.7),
          r: white, g: 1.03 * white, b: 1.08 * white, alpha: .26 + .26 * force, size: .2, grow: 1.5 + 1.5 * random(), life: 1.1 + 1.5 * random(), drag: 1.7, lift: 1.3, spin: spread(.8),
        })
      }
    },
  }
}
