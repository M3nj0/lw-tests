// Shows the big moments of a wreck: a tree or a pole that comes down across it, a wall that buries its nose, a car that rocks on its nose
// and wheels that fold out. Presentation only. The simulation moves the car, and says how far things have fallen.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { endingBit, endings } from './endings.ts'
import type { Particles } from './particles.ts'
import { heapShape } from './wall-pieces.ts'
import { falls, felling } from './wreck.ts'

type Spot = readonly [number, number, number]
export type SetPieceSound = {
  bang(levels: { crack: number; thump: number; decay: number }): void
  thud(level: number): void
  clang(level: number): void
  knock(level: number): void
  tube(level: number): void
  glass(level: number): void
}

const at = Object.fromEntries(endings.map(({ id, index }) => [id, index])) as Record<typeof endings[number]['id'], number>
// Metres above the road at which the trunk breaks, just over the bonnet.
const breaks = .98

// What stays in the ground: a trunk with a crown of splinters. One metre high and one metre thick.
function stumpShape() {
  const parts = [new THREE.CylinderGeometry(.96, 1.08, 1, 9, 1).translate(0, .5, 0).toNonIndexed()]
  for (let i = 0; i < 8; i++) {
    const turn = i * 2.4, out = .3 + .5 * ((i * 7) % 5) / 5, tall = .16 + .2 * ((i * 3) % 4) / 4
    parts.push(new THREE.ConeGeometry(.22, tall, 4).translate(out * Math.cos(turn), 1 + tall / 2, out * Math.sin(turn)).toNonIndexed())
  }
  const shape = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return shape
}

export function createSetPieces({ car, scene, models, ground, particles, debris, sound, camera, refreshShadows = () => {}, random = Math.random }: {
  car: { group: THREE.Object3D; anchor(point: Spot, target: THREE.Vector3): THREE.Vector3 }
  scene: THREE.Object3D
  models: Pick<ReadonlyMap<number, THREE.Object3D>, 'get'>
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: SetPieceSound
  camera: { direct(beat: Beat): void }
  refreshShadows?(): void
  random?: () => number
}) {
  const stump = new THREE.Mesh(stumpShape(), new THREE.MeshLambertMaterial({ color: 0x6b4c36, flatShading: true }))
  const heap = new THREE.Mesh(heapShape(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }))
  stump.visible = heap.visible = false
  heap.receiveShadow = stump.receiveShadow = true
  scene.add(stump, heap)
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const spot = new THREE.Vector3(), hinge = new THREE.Vector3(), axis = new THREE.Vector3(), turn = new THREE.Quaternion(), foot = new THREE.Vector3(), stood = new THREE.Quaternion()
  let model: THREE.Object3D | undefined, leafy = false, lots = 0, creaks = 0, folds = 0, touched = false, before = 0, owed = 0

  function dust(x: number, y: number, z: number, count: number, reach: number, size: number, shade = .5) {
    for (let i = 0; i < count; i++) particles.emit({
      x: x + spread(reach), y: y + spread(.2), z: z + spread(reach), vx: spread(2.4), vy: .4 + 1.6 * random(), vz: spread(2.4),
      r: shade, g: .84 * shade, b: .68 * shade, alpha: .55, size: .5 * size, grow: (1.4 + random()) * size, life: 1.3 + 1.4 * random(), drag: 2.1, lift: -.08,
    })
  }
  function leaves(count: number) {
    if (!model || !leafy) return
    for (let i = 0; i < count; i++) {
      spot.set(spread(1.8), 2.4 + 2.6 * random(), spread(1.8)).applyQuaternion(model.quaternion).add(model.position)
      const shade = .8 + .8 * random()
      particles.emit({ x: spot.x, y: Math.max(.3, spot.y), z: spot.z, vx: spread(1.8), vy: spread(1), vz: spread(1.8), shape: 3, spin: spread(3), r: .15 * shade, g: .22 * shade, b: .08 * shade, alpha: 1, size: .26 + .14 * random(), grow: .24, life: 1.9 + 1.7 * random(), drag: 1.5, lift: -3.4 - 2 * random() })
    }
  }
  const casts = (on: boolean) => {
    model?.traverse(part => { part.castShadow = on })
    refreshShadows()
  }

  function crack({ wreck, obstacles }: Drive) {
    const post = obstacles.get(wreck.obstacle)
    model = models.get(wreck.obstacle)
    if (!post || !model) return
    leafy = Boolean(post.crown)
    foot.copy(model.position)
    stood.copy(model.quaternion)
    hinge.set(foot.x, foot.y + breaks, foot.z)
    axis.set(Math.sin(wreck.fellWay), 0, -Math.cos(wreck.fellWay))
    stump.position.copy(foot)
    stump.scale.set(1.06 * post.radius, breaks, 1.06 * post.radius)
    ;(stump.material as THREE.MeshLambertMaterial).color.set(leafy ? 0x6b4c36 : 0x2c2f33)
    stump.visible = true
    casts(false)
    sound.bang({ crack: 1.1, thump: .5, decay: .12 })
    sound.knock(1)
    for (let i = 0; i < 9 && leafy; i++) debris.throw({ x: hinge.x, y: hinge.y, z: hinge.z, vx: spread(3.4), vy: 1.5 + 3 * random(), vz: spread(3.4), part: i % 3 ? 'splinter' : 'barkSlab', spin: 8 + 9 * random(), life: 40 })
    leaves(14)
    camera.direct({ shake: .35 })
  }

  function land() {
    casts(true)
    const { x, y, z } = car.anchor([0, 1.35, .1], spot)
    sound.thud(1)
    sound.clang(1)
    sound.glass(.8)
    sound.bang({ crack: .5, thump: 1.3, decay: .22 })
    camera.direct({ shake: .95, push: -.5, attack: .05, hold: .2, release: .8 })
    dust(x, y - .8, z, 26, 1.6, 1.3)
    leaves(70)
    for (let i = 0; i < 9 && leafy; i++) debris.throw({ x: x + spread(1.5), y: y + .3, z: z + spread(1.5), vx: spread(3), vy: 1 + 3 * random(), vz: spread(3), part: i % 2 ? 'twig' : 'leafClump', spin: 5 + 8 * random(), life: 40 })
  }

  // One lot of masonry from above, on to the nose.
  function rain(drive: Drive, lot: number) {
    const { x, y, z } = car.anchor([0, 1, -1.35], spot), { wayX, wayZ } = drive.wreck
    for (let i = 0; i < (lot ? 13 : 20); i++) {
      const kind = random()
      debris.throw({ x: x + spread(.9) + .2 * wayX, y: y + .9 + 1.6 * random(), z: z + spread(.9) + .2 * wayZ, vx: -wayX * 1.8 * random() + spread(.9), vy: -1.5 - 2 * random(), vz: -wayZ * 1.8 * random() + spread(.9), part: kind < .34 ? 'masonryBlock' : kind < .7 ? 'brick' : kind < .85 ? 'halfBrick' : 'plasterSlab', spin: 3 + 6 * random(), life: 120 })
    }
    dust(x, y + .3, z, lot ? 22 : 34, 1.1, 1.7, .6)
    sound.bang({ crack: .6, thump: 1.4, decay: .28 })
    sound.thud(1)
    sound.clang(.8)
    if (!lot) sound.glass(1)
    camera.direct({ shake: lot ? .6 : .9, push: -.4, attack: .05, hold: .2, release: .8 })
  }

  return {
    reset() {
      if (!touched) return
      if (model) {
        model.position.copy(foot)
        model.quaternion.copy(stood)
        casts(true)
      }
      model = undefined
      stump.visible = heap.visible = touched = false
      lots = creaks = folds = before = owed = 0
    },
    dispose() {
      for (const mesh of [stump, heap]) {
        mesh.removeFromParent()
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
    },
    render(drive: Drive, seconds: number) {
      const { wreck } = drive, { endings: now, ages } = wreck
      if (!(now & (endingBit.wrapAround | endingBit.buried | endingBit.teeterOver | endingBit.splay))) return
      touched = true
      if (now & endingBit.wrapAround && wreck.felled) {
        if (!model) crack(drive)
        if (model) {
          // It gives a little when it lands.
          const down = ages[at.wrapAround] - felling.cracks - felling.seconds, settle = down > 0 ? .05 * Math.exp(-7 * down) * Math.sin(22 * down) : 0
          turn.setFromAxisAngle(axis, wreck.felled - settle)
          model.quaternion.copy(turn).multiply(stood)
          model.position.copy(foot).sub(hinge).applyQuaternion(turn).add(hinge)
          if (down > 0 && !before) land()
          before = down > 0 ? 1 : 0
          owed += seconds * (down > 1 ? 0 : 24)
          leaves(Math.floor(owed))
          owed %= 1
        }
      }
      if (now & endingBit.buried) {
        const age = ages[at.buried]
        while (lots < falls.length && age >= falls[lots]) rain(drive, lots++)
        if (lots) {
          // The rest slides down and stays, over the nose and in front of the hole.
          const share = Math.min(1, (age - falls[0]) / 2.4), grown = share * (2 - share), { x, z } = car.anchor([0, .4, -1.05], spot), floor = ground(x, z)
          heap.visible = true
          heap.position.set(x, (Number.isFinite(floor) ? floor : 0) - .05, z)
          heap.rotation.y = Math.atan2(-wreck.wayX, -wreck.wayZ)
          heap.scale.set(1.2 + .5 * grown, 4.1 * grown + .01, 1.2 + .5 * grown)
          if (share < 1 && random() < seconds * 13) {
            debris.throw({ x: x + spread(1) + .4 * wreck.wayX, y: 1.7 + heap.position.y, z: z + spread(1) + .4 * wreck.wayZ, vx: -wreck.wayX * random(), vy: -1, vz: -wreck.wayZ * random(), part: random() < .5 ? 'halfBrick' : 'brick', spin: 5, life: 120 })
            sound.knock(.4)
          }
        }
      }
      if (now & endingBit.teeterOver && ages[at.teeterOver] < 3) {
        // The metal of the nose groans at the end of every swing.
        const swing = Math.floor((ages[at.teeterOver] - .75) * 5.2 / Math.PI)
        if (swing > creaks) {
          creaks = swing
          sound.tube(.5)
          sound.knock(.35)
        }
      }
      if (now & endingBit.splay) {
        const out = drive.harm.limbs.filter(({ bent }) => Math.abs(bent) > .8).length
        if (out > folds) {
          folds = out
          sound.clang(.9)
          sound.thud(.8)
          const { x, y, z } = car.anchor([0, .2, 0], spot)
          dust(x, y, z, 8, 1.2, .8)
          camera.direct({ shake: folds === 4 ? .5 : .22 })
        }
      }
    },
  }
}
