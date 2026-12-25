// What ties the parts of a crash combo together on the screen, where no other show does it already. Presentation only: it watches the drive
// and never writes it.
import { crashComboBit, encore } from './crash-combos.ts'
import type { Drive } from './course.ts'
import type { Beat } from './chase.ts'
import type { Cast } from './driver-show.ts'
import type { Particles } from './particles.ts'

export type ComboSound = {
  knock(level: number): void
  thud(level: number): void
  clang(level: number): void
  tube(level: number, pitch?: number): void
  boom(strength: number): void
}

// Every rebound rings a third higher than the last one.
const bells = [1, 1.26, 1.5, 2, 2.52, 3]

export function createCrashComboShows({ particles, sound, camera, random = Math.random }: {
  particles: Pick<Particles, 'emit'>
  sound: ComboSound
  camera: { direct(beat: Beat, scale?: number): void }
  random?: () => number
}) {
  const cast: Cast = { x: 0, y: 0, z: 0, wayX: 1, wayZ: 0, scenes: .5, busy: false }
  const spread = (reach: number) => (random() * 2 - 1) * reach
  let rebounds = 0, after = 0

  function rebound(drive: Drive, n: number) {
    const { x = 0, z = 0, faceX = 1, faceZ = 0 } = drive.contacts[drive.contacts.length - 1] ?? {}, force = Math.min(5, n)
    sound.tube(1, bells[force])
    sound.clang(.5 + .1 * force)
    sound.boom(.25 * force)
    // It kicks away from the wall, harder every time.
    const side = faceZ * Math.cos(drive.heading) - faceX * Math.sin(drive.heading) > 0 ? 1 : -1
    camera.direct({ shake: .5 + .3 * force, slide: .45 * force * side, roll: .035 * force * side, push: .5 * force, fov: 1.6 * force, hold: .16, attack: .04, release: .7 })
    for (let i = 0; i < 16 * force; i++) {
      const hot = random()
      particles.emit({
        x, y: drive.bodyY + .3 + .5 * random(), z, vx: .7 * drive.vx + 5 * faceX * random() + spread(4), vy: 1 + 5 * random(), vz: .7 * drive.vz + 5 * faceZ * random() + spread(4),
        shape: 1, glow: 1, r: 1, g: .5 + .4 * hot, b: .15 + .4 * hot, alpha: 1, size: .07, grow: .02, life: .4 + .6 * random(), lift: -8, drag: .5,
      })
    }
  }

  return {
    // The wheel that overtakes the car has the picture for a while.
    get cast() { return cast.busy ? cast : undefined },
    reset() {
      rebounds = after = 0
      cast.busy = false
    },
    // Once per tick.
    observe(drive: Drive) {
      const { rebounds: now } = drive.crashCombos
      if (now === rebounds) return
      if (now > rebounds && now > 1) rebound(drive, now)
      rebounds = now
    },
    render({ crashCombos: { wheel, begun, ages, goal }, obstacles, point: [x, z], bodyY }: Drive, seconds: number) {
      // Both of them, until what leans has come down.
      const leans = begun & crashComboBit.encore && ages[4] < encore.falls + 1.3 ? obstacles.get(goal) : undefined
      if (leans) {
        const dx = leans.ax - x, dz = leans.az - z, long = Math.hypot(dx, dz) || 1
        return void Object.assign(cast, { busy: true, x: leans.ax - .4 * dx / long, y: bodyY + .7, z: leans.az - .4 * dz / long, wayX: dx / long, wayZ: dz / long })
      }
      if (wheel.index < 0) return void (cast.busy = false)
      after = wheel.target ? 0 : after + seconds
      cast.busy = after < 1.3
      const long = Math.hypot(wheel.vx, wheel.vz)
      Object.assign(cast, { x: wheel.x, y: wheel.y, z: wheel.z })
      // From behind it, so that one sees where it goes.
      if (long > 1 && wheel.target) Object.assign(cast, { wayX: -wheel.vx / long, wayZ: -wheel.vz / long })
    },
  }
}
