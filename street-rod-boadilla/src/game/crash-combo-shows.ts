// What ties the parts of a crash combo together on the screen, where no other show does it already. Presentation only: it watches the drive
// and never writes it.
import { comboAt, crashComboBit, encore } from './crash-combos.ts'
import type { Drive } from './course.ts'
import * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { Cast } from './driver-show.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type OpenCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  copyPiece(name: Piece): THREE.Mesh
}

export type ComboSound = {
  knock(level: number): void
  thud(level: number): void
  clang(level: number): void
  tube(level: number, pitch?: number): void
  boom(strength: number): void
  grate?(level: number, seconds?: number): void
}

// Every rebound rings a third higher than the last one.
const bells = [1, 1.26, 1.5, 2, 2.52, 3]

export function createCrashComboShows({ car, scene, ground, particles, debris, sound, camera, random = Math.random }: {
  car: OpenCar
  scene: THREE.Object3D
  ground(x: number, z: number): number
  debris: Pick<Debris, 'throw'>
  particles: Pick<Particles, 'emit'>
  sound: ComboSound
  camera: { direct(beat: Beat, scale?: number): void }
  random?: () => number
}) {
  const cast: Cast = { x: 0, y: 0, z: 0, wayX: 1, wayZ: 0, scenes: .5, busy: false }
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const props = createProps(ground, 1), pose = new THREE.Matrix4(), hinge = new THREE.Matrix4(), way = new THREE.Vector3()
  let rebounds = 0, after = 0, skin: THREE.Mesh | undefined, opened = false, bricks = 0, sparks = 0

  // Seconds for which the roof still hangs on by its rear edge.
  const hangs = .42

  // The road pulls the skin of the roof back, and then it is off.
  function peel(drive: Drive, age: number, seconds: number) {
    if (skin) return
    const held = car.skin.poses[car.pieceOf('roof')], share = Math.min(1, age / hangs)
    if (!opened) {
      opened = true
      sound.grate?.(1, .5)
      sound.clang(1)
      camera.direct({ shake: 1, push: .6, hold: .3, attack: .05, release: .6 })
    }
    // Its front edge comes away from the car, which lies on it, and it slides out behind.
    held.makeTranslation(0, 1.42 - .06 * share, 1.3 + .9 * share * share).multiply(hinge.makeRotationX(-.32 * share)).multiply(pose.makeTranslation(0, -1.42, -1.3))
    sparks += 420 * seconds
    for (; sparks >= 1; sparks--) {
      const hot = random()
      way.set(spread(.7), 1.5, spread(.8) + .5).applyMatrix4(car.group.matrixWorld)
      particles.emit({ x: way.x, y: way.y + .05, z: way.z, vx: (.2 + .5 * random()) * drive.vx + spread(3), vy: .8 + 3 * random(), vz: (.2 + .5 * random()) * drive.vz + spread(3), shape: 1, glow: 1, r: 1, g: .5 + .4 * hot, b: .15 + .35 * hot, alpha: 1, size: .06, grow: .015, life: .4 + .6 * random(), lift: -8, drag: .5 })
    }
    if (share < 1) return
    skin = car.copyPiece('roof')
    skin.castShadow = true
    skin.matrix.multiplyMatrices(car.group.matrixWorld, held).decompose(skin.position, skin.quaternion, skin.scale)
    held.makeScale(0, 0, 0)
    // It stays behind, rocks and lies there.
    props.launch(skin, scene, { vx: .3 * drive.vx, vy: 2.4, vz: .3 * drive.vz, spin: [1.6, .7, .4], radius: .16, flat: { axis: [0, 1, 0], half: .05 } })
    sound.clang(1)
    sound.tube(.7, .6)
  }

  function clear() {
    props.clear()
    if (skin) {
      skin.removeFromParent()
      skin.geometry.dispose()
    }
    if (opened) car.skin.poses[car.pieceOf('roof')].identity()
    skin = undefined
    opened = false
  }

  // One last brick makes up its mind.
  const lastBrick = 1.6
  function brick(drive: Drive, age: number) {
    if (bricks === 0 && age > lastBrick) {
      bricks = 1
      way.set(.25, 3.6, 1.35).applyMatrix4(car.group.matrixWorld)
      debris.throw({ x: way.x, y: way.y, z: way.z, vx: 0, vy: 0, vz: 0, part: 'halfBrick', spin: 6, life: 120 })
    } else if (bricks === 1 && age > lastBrick + .72) {
      bricks = 2
      sound.clang(.5)
      sound.knock(.8)
      sound.tube(.5, 1.2)
      way.set(.25, 1, 1.5).applyMatrix4(car.group.matrixWorld)
      debris.throw({ x: way.x, y: way.y, z: way.z, vx: -1.3 * Math.cos(drive.heading), vy: 2.2, vz: -1.3 * Math.sin(drive.heading), part: 'halfBrick', spin: 9, life: 120 })
      for (let i = 0; i < 6; i++) particles.emit({ x: way.x, y: way.y, z: way.z, vx: spread(.8), vy: .5 + .5 * random(), vz: spread(.8), r: .7, g: .55, b: .42, alpha: .6, size: .2, grow: .7, life: .8, drag: 2 })
    }
  }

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
      rebounds = after = bricks = sparks = 0
      cast.busy = false
      clear()
    },
    // Once per tick.
    observe(drive: Drive) {
      const { rebounds: now } = drive.crashCombos
      if (now === rebounds) return
      if (now > rebounds && now > 1) rebound(drive, now)
      rebounds = now
    },
    dispose: clear,
    render(drive: Drive, seconds: number) {
      const { crashCombos: { wheel, begun, ages, goal }, obstacles, point: [x, z], bodyY } = drive
      if (begun & crashComboBit.convertible && seconds > 0) peel(drive, ages[comboAt.convertible], seconds)
      if (skin && seconds > 0) props.update(seconds, (_x, _y, _z, speed) => { sound.clang(Math.min(1, .2 * speed)); sound.tube(Math.min(.8, .15 * speed), .6) })
      if (begun & crashComboBit.buriedTwice) brick(drive, ages[comboAt.buriedTwice])
      // Both of them, until what leans has come down.
      const leans = begun & crashComboBit.encore && ages[comboAt.encore] < encore.falls + 1.3 ? obstacles.get(goal) : undefined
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
