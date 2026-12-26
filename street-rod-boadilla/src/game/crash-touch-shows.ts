// Shows the small things that go with a crash, except the number plate, which belongs to the loose parts. Presentation only: it watches the
// drive and never writes it.
import * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import type { Contact } from './collision.ts'
import { crashTouches, touchAt, type CrashTouchId } from './crash-touches.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { endingBit } from './endings.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type TouchedCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
}
export type TouchSound = {
  tick(level: number): void
  tube(level: number, pitch?: number): void
}

// Seconds that each lasts, or 0 for as long as it takes.
const wipes = 11, chirps = 5.2, runs = 9, flies = 7
const flock = 12
// The foot of the rear window, how far it leans, and how far to each side the wiper goes.
const foot = [0, .925, 1.803] as const, leans = -.756, sweep = 1.15
const corners = [[-.72, .72, 2.02], [.72, .72, 2.02], [-.76, .66, -2], [.76, .66, -2]] as const

// Two wings and no body. Its height is the flap, so it is squashed and turned over to beat them.
function wings() {
  const geometry = new THREE.BufferGeometry()
  const points = [0, 0, -.13, 0, 0, .15, -.36, .2, .06, 0, 0, .15, 0, 0, -.13, .36, .2, .06]
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function createCrashTouchShows({ car, scene, ground, particles, debris, sound, random = Math.random }: {
  car: TouchedCar
  scene: THREE.Object3D
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: TouchSound
  random?: () => number
}) {
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9dee2, flatShading: true, roughness: .35, metalness: .3 })
  const nut = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .1, 6).rotateZ(Math.PI / 2), steel)
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(.05, .42, .03).translate(0, .2, 0), new THREE.MeshLambertMaterial({ color: 0x14181b }))
  const birds = new THREE.InstancedMesh(wings(), new THREE.MeshBasicMaterial({ color: 0x23272c, side: THREE.DoubleSide }), flock)
  const props = createProps(ground, 1)
  wiper.matrixAutoUpdate = false
  birds.frustumCulled = false
  nut.castShadow = true
  nut.visible = wiper.visible = birds.visible = false
  car.group.add(wiper)
  scene.add(birds, nut)
  const each = Array.from({ length: flock }, () => ({ way: 0, wide: 0, climb: 0, wait: 0, beat: 0 }))
  const counts = crashTouches.map(() => 0), hole = new THREE.Vector3(), nest = new THREE.Vector3(), out = new THREE.Vector3(), spot = new THREE.Vector3()
  const matrix = new THREE.Matrix4(), step = new THREE.Matrix4(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), face = new THREE.Quaternion(), size = new THREE.Vector3()
  let busy = false, blinks = 0, strokes = 0, grit = 0, hops = 0

  const begin: Record<CrashTouchId, (drive: Drive, from: Contact) => void> = {
    plate() {},
    wiper() {
      strokes = 0
      if (wiper.parent !== car.group) car.group.add(wiper)
      wiper.visible = true
    },
    alarm() { blinks = 0 },
    birds({ obstacles, bodyY }, { obstacle, x, z }) {
      const from = obstacles.get(obstacle)
      nest.set(from?.ax ?? x, (from?.base ?? bodyY) + Math.min(from ? .7 * from.top : 3, 3.4), from?.az ?? z)
      each.forEach((bird, i) => Object.assign(bird, { way: 2 * Math.PI * (i + random()) / flock, wide: 3.4 + 2.2 * random(), climb: .35 + .5 * random(), wait: .05 + .5 * random(), beat: 6 * random() }))
      birds.visible = true
    },
    nut(drive, { ahead, right }) {
      // Off the wheel next to the blow, and out to that side.
      const { x, y, z } = car.anchor([right < 0 ? -.9 : .9, .4, ahead < 0 ? 1.2 : -1.2], spot), [atX, atZ] = drive.point, far = Math.hypot(x - atX, z - atZ) || 1
      props.clear()
      nut.position.set(x, y, z)
      nut.rotation.set(0, random() * 6, 0)
      hops = 0
      nut.visible = true
      props.launch(nut, scene, { vx: .3 * drive.vx - 2.7 * Math.cos(drive.heading) + 1.9 * (x - atX) / far, vy: 5.2, vz: .3 * drive.vz - 2.7 * Math.sin(drive.heading) + 1.9 * (z - atZ) / far, spin: [9, 4, 7], radius: .1, rolls: 6, flat: { axis: [1, 0, 0], half: .05 } })
    },
    trickle({ bodyY, obstacles }, { x, z, faceX, faceZ, obstacle }) {
      const top = (obstacles.get(obstacle)?.top ?? 2) + (obstacles.get(obstacle)?.base ?? bodyY)
      hole.set(x + .12 * faceX, Math.min(top - .05, bodyY + 2.3), z + .12 * faceZ)
      out.set(faceX, 0, faceZ)
      grit = 0
    },
  }

  function wipe({ harm }: Drive, age: number) {
    wiper.visible = harm.parts.tailgate.state !== 'gone' && !!wiper.visible
    if (!wiper.visible) return
    // Two speeds: too fast at first, and slower and slower until it stops half way.
    const left = Math.max(0, 1 - age / wipes), phase = 1.5 * wipes * (1 - left ** 1.7), stroke = Math.floor(phase / 1)
    if (stroke !== strokes && left > 0) sound.tube(.14, stroke % 2 ? 2.1 : 1.8)
    strokes = stroke
    wiper.matrix.copy(car.skin.poses[car.pieceOf('rearWindow')]).multiply(matrix.makeTranslation(...foot)).multiply(step.makeRotationX(leans)).multiply(matrix.makeRotationZ(sweep * Math.cos(Math.PI * phase)))
    wiper.matrixWorldNeedsUpdate = true
  }

  function chirp({ wreck }: Drive, age: number) {
    if (age > chirps || wreck.blasts || wreck.endings & (endingBit.horn | endingBit.flicker)) return
    const beat = Math.floor(age / .42) + 1
    if (beat === blinks) return
    blinks = beat
    sound.tube(.4, 2.6)
    sound.tube(.3, beat % 2 ? 3.4 : 3)
    for (const corner of corners) {
      const { x, y, z } = car.anchor(corner, spot)
      particles.emit({ x, y, z, vx: 0, vy: 0, vz: 0, shape: 2, glow: 1, r: 1, g: .42, b: .04, alpha: .95, size: .95, grow: .5, life: .3 })
    }
  }

  function fly(age: number, seconds: number) {
    if (!birds.visible) return
    birds.visible = age < flies
    // Out of the branches, round and round what they sat on, wider and higher, where the chase camera sees them, and off in the end.
    each.forEach((bird, i) => {
      const since = Math.max(0, age - bird.wait), round = bird.way + 2.1 * since, wide = .3 + bird.wide * (1 - Math.exp(-1.6 * since)) + .7 * Math.max(0, since - 3) ** 2
      bird.beat += 19 * seconds
      if (since > 0 && since < 1.6 && random() < 2.2 * seconds) sound.tube(.13, 3 + random())
      const big = Math.min(1, 5 * since, 2 * (flies - age)) * 1.7
      face.setFromEuler(turn.set(0, -round - Math.PI, .35))
      spot.set(nest.x + wide * Math.cos(round), nest.y + bird.climb * since * (1 + .3 * since), nest.z + wide * Math.sin(round))
      birds.setMatrixAt(i, matrix.compose(spot, face, size.set(big, big * (.3 + 1.2 * Math.sin(bird.beat)), big)))
    })
    birds.instanceMatrix.needsUpdate = true
  }

  function run(age: number, seconds: number) {
    if (age > runs || age < .5) return
    // In fits and starts, and less and less.
    const flow = (1 - age / runs) * Math.max(0, .55 + Math.sin(2.6 * age) + .5 * Math.sin(7.1 * age))
    grit += 110 * flow * seconds
    for (; grit >= 1; grit--) {
      const pale = .3 + .14 * random(), speck = random() < .7
      particles.emit({
        x: hole.x + spread(.09), y: hole.y + spread(.05), z: hole.z + spread(.09), vx: .35 * out.x + spread(.12), vy: -.2, vz: .35 * out.z + spread(.12),
        r: pale, g: .62 * pale, b: .45 * pale, alpha: speck ? 1 : .55, shape: speck ? 1 : 0, size: speck ? .07 : .16, grow: speck ? .06 : .7, life: speck ? .62 : 1.1, lift: speck ? -9 : -2.5, drag: speck ? 0 : .8,
      })
      if (random() < .035) {
        debris.throw({ x: hole.x, y: hole.y, z: hole.z, vx: (.5 + random()) * out.x + spread(.3), vy: 0, vz: (.5 + random()) * out.z + spread(.3), part: 'graniteChip', spin: 9, life: 20 })
        sound.tick(.35)
      }
    }
  }

  function reset() {
    counts.fill(0)
    busy = false
    props.clear()
    nut.visible = wiper.visible = birds.visible = false
  }

  return {
    reset,
    dispose() {
      reset()
      for (const mesh of [nut, wiper, birds]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
      birds.dispose()
    },
    // Once per tick.
    observe(drive: Drive) {
      const { counts: now, from } = drive.crashTouches
      for (const { id, index } of crashTouches) {
        if (now[index] === counts[index]) continue
        counts[index] = now[index]
        if (!now[index] || !from) continue
        busy = true
        begin[id](drive, from)
      }
    },
    render(drive: Drive, seconds: number) {
      if (!busy || seconds <= 0) return
      const { ages } = drive.crashTouches
      wipe(drive, ages[touchAt.wiper])
      chirp(drive, ages[touchAt.alarm])
      fly(ages[touchAt.birds], seconds)
      run(ages[touchAt.trickle], seconds)
      if (nut.visible) props.update(seconds, (x, y, z, speed) => {
        hops++
        sound.tube(Math.min(.55, .12 * speed), 2.2 + .16 * hops)
        particles.emit({ x, y: y + .05, z, vx: 0, vy: 0, vz: 0, shape: 2, glow: 1, r: 1, g: .95, b: .8, alpha: .8, size: .3, grow: .1, life: .14 })
      })
    },
  }
}
