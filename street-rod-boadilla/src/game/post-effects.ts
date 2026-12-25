// What a sign, a lamp or a tree shows when something hits it: it quivers, leans, folds or comes out, and keeps its marks.
// Presentation only. It watches the drive and never writes it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { kinds, outcomeOf, type Contact, type Kind, type KindId, type Loose, type OutcomeId } from './collision.ts'
import { toWay, toWorld, type Place } from './chassis.ts'
import { comboAt, jingle } from './crash-combos.ts'
import type { Drive } from './course.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { FallShadows } from './fall-shadows.ts'
import { grazeAt } from './flight-effects.ts'
import type { GroundScars } from './ground-scars.ts'
import type { Particles } from './particles.ts'
import { isRod, type LooseRod } from './rods.ts'
import type { Graze, Scratch } from '../rally-car.ts'

export type PostSound = {
  thud(level: number): void
  clang(level: number): void
  knock(level: number): void
  scrape?(level: number): void
  boom?(strength: number): void
  tube?(level: number, pitch?: number): void              // a thin steel tube rings
  iron?(level: number): void              // cast iron tolls
  glass?(level: number): void             // a pane breaks
  wood?(level: number): void              // wood splits
  brush?(level: number): void             // leaves
}

const fallen = ['fallenSign', 'plate', 'fallenPole', 'lantern', 'fallenTree', 'branch'] as const
export type Fallen = typeof fallen[number]
const isFallen = (kind: KindId): kind is Fallen => (fallen as readonly string[]).includes(kind)
export const isPost = (kind: KindId) => Boolean((kinds[kind] as Kind).post) || kind === 'sign' || isFallen(kind)

// How a post swings when something shakes it: rad for each m/s and at the most, swings per second and seconds until it dies down.
type Swing = { each: number; most: number; rate: number; fades: number }
const swings: Partial<Record<KindId, Swing>> = {
  sign: { each: .035, most: .3, rate: 7, fades: .55 },
  lamppost: { each: .0035, most: .07, rate: 4.2, fades: .9 },
  tallLamp: { each: .004, most: .08, rate: 3.1, fades: 1.2 },
  mast: { each: .002, most: .02, rate: 2.2, fades: 1.6 },
  tree: { each: .0045, most: .1, rate: 2.4, fades: .8 },
  youngTree: { each: .008, most: .14, rate: 2.9, fades: .9 },
}

// The light of a lamp once something has shaken it.
type Lamp = { material: THREE.MeshLambertMaterial; tint: THREE.Color; state: 'lit' | 'flickers' | 'dead'; age: number; spills: number; next: number }

// The top of a tree: its colour, its size in metres, and the leaves that it still has to shed.
type Crown = { tint: THREE.Color; wide: number; tall: number; leaves: number; owed: number }

type Post = {
  model: THREE.Object3D
  position: THREE.Vector3; quaternion: THREE.Quaternion // its own place, for the next drive
  leanX: number; leanZ: number            // where it leaned before, and leans now, as a turn about a level axis in radians
  toX: number; toZ: number; since: number // seconds since it began to go there
  quick: number                           // seconds that it takes
  swayX: number; swayZ: number; sway: number // the way it swings, and the seconds since
  swing: Swing
  settled: boolean
  parts: { part: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; visible: boolean }[]
  marks: THREE.Object3D[]
  restore?: () => void
  bounces: number; knocks: number
  lamp?: Lamp
  crown?: Crown
  way?: number                            // in which a falling branch lies
  turned: number                          // radians that a piece without a rod has tumbled
  down: boolean                           // it lies, and its shadow is on the map
  out: boolean                            // it has left its place
}

const up = new THREE.Vector3(0, 1, 0)

function tinted(geometry: THREE.BufferGeometry, tint: (face: number, y: number) => THREE.Color) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry, { position } = flat.attributes, colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) tint(Math.floor(i / 3), (position.getY(i - i % 3) + position.getY(i - i % 3 + 1) + position.getY(i - i % 3 + 2)) / 3).toArray(colors, 3 * i)
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.deleteAttribute('uv')
  flat.computeVertexNormals()
  if (flat !== geometry) geometry.dispose()
  return flat
}
const bark = new THREE.Color(0x5b4130), sapwood = new THREE.Color(0xdcbc8a), heart = new THREE.Color(0xc79f68), soil = new THREE.Color(0x4a3626)

function ragged() {
  const shape = new THREE.CylinderGeometry(1, 1.04, 1, 7, 4, true, -1.15, 2.3).translate(0, .5, 0), { position } = shape.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), column = i % 8, side = column === 0 || column === 7
    if (y > .99 || y < .01) position.setY(i, y + (y > .5 ? -1 : 1) * (side ? .38 : .16 * Math.abs(Math.sin(column * 2.3 + (y > .5 ? 0 : 2)))))
  }
  return tinted(shape, face => face % 5 ? sapwood : heart)
}

// What a snapped trunk leaves: bark below, and a pale crown of splinters.
function stub() {
  const shape = new THREE.CylinderGeometry(1, 1.2, 1, 9, 2, false).translate(0, .5, 0), { position } = shape.attributes
  for (let i = 0; i < position.count; i++) if (position.getY(i) > .99) position.setY(i, .85 + .32 * Math.abs(Math.sin(5.1 * position.getX(i) + 3.7 * position.getZ(i))))
  return tinted(shape, (_, y) => y > .78 ? sapwood : bark)
}

function rootBall() {
  const shape = new THREE.IcosahedronGeometry(1, 1), { position } = shape.attributes, spot = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    spot.fromBufferAttribute(position, i)
    spot.multiplyScalar(1 + .22 * Math.sin(7 * spot.x + 5 * spot.y + 9 * spot.z))
    position.setXYZ(i, spot.x, Math.min(.12, spot.y * .8), spot.z)
  }
  return tinted(shape, face => face % 6 ? soil : bark)
}

// A branch along y, 2 long, with twigs and tufts of leaves towards the thin end.
function bough(leaf: THREE.Color) {
  const parts = [tinted(new THREE.CylinderGeometry(.03, .1, 2, 6), (_, y) => y < -.98 ? sapwood : bark)]
  const dark = leaf.clone().multiplyScalar(.72)
  for (const [y, turn, out, size] of [[-.1, .4, .42, .3], [.25, 2.6, .5, .36], [.5, 4.5, .4, .34], [.75, 1.3, .3, .32], [1, 3.4, .06, .34]]) {
    const reach = new THREE.Vector3(out * Math.cos(turn), .3, out * Math.sin(turn))
    parts.push(tinted(new THREE.CylinderGeometry(.012, .035, reach.length(), 4).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, reach.clone().normalize())).translate(reach.x / 2, y - .15, reach.z / 2), () => bark))
    parts.push(tinted(new THREE.IcosahedronGeometry(size, 0).scale(1, .8, 1).translate(reach.x, y, reach.z), face => face % 3 ? leaf : dark))
  }
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

export function createPostEffects({ models, car, scars, particles, debris, shadows, sound, camera, refreshShadows, random }: {
  models: Pick<ReadonlyMap<number, THREE.Object3D>, 'get'>
  car: { scratch(mark: Scratch | Graze): unknown }
  scars: Pick<GroundScars, 'mark'>
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  shadows: Pick<FallShadows, 'cast'>
  sound: PostSound
  camera: { direct(beat: Beat, scale?: number): void }
  refreshShadows(): void
  random: () => number
}) {
  const posts = new Map<number, Post>()   // by obstacle, and the plate of a sign by the negative of it
  const axis = new THREE.Vector3(), turn = new THREE.Quaternion(), along = new THREE.Vector3(), foot = new THREE.Vector3()
  // Paint of the car on the pole: an uneven band that hugs it.
  const band = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true, -1.1, 2.2).translate(0, .5, 0), paint = new THREE.MeshLambertMaterial({ color: 0x13899b, side: THREE.DoubleSide })
  // Bare wood with a ragged edge above and below, on a third of the trunk.
  const strip = ragged(), broken = stub(), roots = rootBall(), pale = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), wooden = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })
  const spread = (reach: number) => (random() * 2 - 1) * reach
  const place: Place = { x: 0, y: 0, z: 0 }
  let dragging = false, dragged = false

  function take(id: number, kind: KindId) {
    const known = posts.get(id), model = models.get(id)
    if (known || !model) return known
    const post: Post = {
      model, position: model.position.clone(), quaternion: model.quaternion.clone(), leanX: 0, leanZ: 0, toX: 0, toZ: 0, since: Infinity, quick: .06,
      swayX: 0, swayZ: 0, sway: Infinity, swing: swings[kind] ?? swings.sign!, settled: true, bounces: 0, knocks: 0, turned: 0, down: false, out: false, marks: [],
      parts: model.children.map(part => ({ part, position: part.position.clone(), quaternion: part.quaternion.clone(), visible: part.visible })),
    }
    posts.set(id, post)
    return post
  }

  // The leaves have the colour of the tree, which one mesh draws with its trunk.
  function crownOf(post: Post, wide: number, tall: number) {
    if (post.crown) return post.crown
    const tint = new THREE.Color(0x69874d), mesh = post.model.children[0] ?? post.model
    if (mesh instanceof THREE.Mesh) {
      const color = mesh.geometry.getAttribute('color')
      if (color) tint.fromBufferAttribute(color, color.count - 1)
      else if (!(mesh instanceof THREE.InstancedMesh)) tint.copy((mesh.material as THREE.MeshLambertMaterial).color)
      if (mesh instanceof THREE.InstancedMesh && mesh.instanceColor) {
        const own = new THREE.Color()
        mesh.getColorAt(0, own)
        tint.multiply(own)
      }
    }
    return post.crown = { tint, wide, tall, leaves: 0, owed: 0 }
  }

  // A burst of leaves from all over the crown, and more that come down after it.
  function leaves(post: Post, count: number, vx = 0, vz = 0) {
    const { crown } = post
    if (!crown) return
    const { tint, wide, tall } = crown
    for (let i = 0; i < count; i++) {
      const turn = 2 * Math.PI * random(), out = .9 * wide * Math.sqrt(random()), shade = .9 + .8 * random()
      along.set(out * Math.cos(turn), tall * (.4 + .5 * random()), out * Math.sin(turn)).applyQuaternion(post.model.quaternion).add(post.model.position)
      particles.emit({
        x: along.x, y: along.y, z: along.z, vx: vx + spread(1.3), vy: spread(.8), vz: vz + spread(1.3), shape: 3, spin: spread(3), r: tint.r * shade, g: tint.g * shade, b: tint.b * shade, alpha: 1,
        size: .32 + .2 * random(), grow: .32, life: 1.9 + 1.7 * random(), drag: 1.5, lift: -3.4 - 2 * random(),
      })
    }
  }

  function shed(post: Post, seconds: number) {
    const { crown } = post
    if (!crown || crown.leaves <= 0) return
    crown.owed += Math.min(crown.leaves, 10 + .8 * crown.leaves) * seconds
    const count = Math.floor(crown.owed)
    crown.owed -= count
    crown.leaves -= count
    leaves(post, count)
  }

  // Bare wood where the bark came off, on the side of the blow.
  function bare(post: Post, { up: height, faceX, faceZ, seed }: Contact, radius: number, tall: number) {
    if (post.marks.length > 5) return
    const patch = new THREE.Mesh(strip, pale)
    axis.set(faceX, 0, faceZ).applyQuaternion(turn.copy(post.model.quaternion).invert())
    patch.scale.set(1.07 * radius, tall, 1.07 * radius)
    patch.position.y = Math.max(.12, height - .45 * tall)
    patch.rotation.y = Math.atan2(axis.x, axis.z) + .25 * (seed % 7 / 7 - .5)
    post.model.add(patch)
    post.marks.push(patch)
  }

  // Its glass gets a material of its own, because all lamps share one.
  function lampOf(post: Post) {
    if (post.lamp) return post.lamp
    const panes = named(post, 'glass') as THREE.Mesh[]
    if (!panes.length) return
    const shared = panes[0].material as THREE.MeshLambertMaterial, material = shared.clone()
    for (const pane of panes) pane.material = material
    post.restore = () => { for (const pane of panes) pane.material = shared; material.dispose() }
    return post.lamp = { material, tint: material.color.clone(), state: 'lit', age: 0, spills: 0, next: 0 }
  }

  // Where its light hangs, whatever the attitude of the pole.
  function lightOf(post: Post) {
    const [pane] = named(post, 'glass')
    return pane ? along.copy(pane.position).applyQuaternion(post.model.quaternion).add(post.model.position) : along.copy(post.model.position)
  }

  // On the roof of a wreck it burns in turns with the lamps of the car.
  function twinkle(post: Post, on: boolean) {
    if (!post.lamp) return
    post.lamp.material.color.copy(post.lamp.tint).multiplyScalar(on ? 1.15 : .2)
    post.lamp.material.emissive.set(on ? 0xffa53a : 0)
    if (on) {
      const { x, y, z } = lightOf(post)
      if (random() < .3) particles.emit({ x, y, z, vx: 0, vy: 0, vz: 0, shape: 0, glow: 1, r: 1, g: .7, b: .3, alpha: .45, size: .9, grow: .1, life: .1, drag: 0, lift: 0 })
    }
  }

  // It flickers, dies or goes on flickering, and sheds sparks for a while.
  function shine(post: Post, seconds: number) {
    const { lamp } = post
    if (!lamp) return
    lamp.age += seconds
    const { material, tint, state, age } = lamp
    // Slow flashes with short gaps read as a bad contact. A dead one gives a last few and stays dark.
    const wild = age < 1.6, on = state === 'dead' ? wild && age > .1 && Math.sin(31 * age) + Math.sin(83 * age) > .5 : state === 'lit' ? !wild || Math.sin(37 * age) + Math.sin(71 * age) > -.6 : Math.sin(9 * age) + Math.sin(23 * age) + Math.sin(41 * age) > -.4
    material.color.copy(tint).multiplyScalar(on ? 1 : .2)
    material.emissive.set(on && (state !== 'lit' || wild) ? 0xffa53a : 0).multiplyScalar(.75)
    lamp.next -= seconds
    if (lamp.spills > 0 && lamp.next < 0) {
      const { x, y, z } = lightOf(post)
      lamp.spills--
      lamp.next = .02 + .09 * random()
      for (let i = 0; i < 3; i++) glint(x + spread(.15), y, z + spread(.15), spread(1.6), .8 * random(), spread(1.6), .07, 1.1)
      if (on) particles.emit({ x, y, z, vx: 0, vy: 0, vz: 0, shape: 0, glow: 1, r: 1, g: .7, b: .3, alpha: .8, size: .5, grow: .2, life: .09, drag: 0, lift: 0 })
    }
  }

  // Its glass is gone.
  function shatter(post: Post, x: number, y: number, z: number, vx: number, vz: number, near = 1) {
    if (!post.lamp || post.lamp.state === 'dead' && post.lamp.spills < 0) return
    Object.assign(post.lamp, { state: 'dead', age: 2, spills: -1 })
    shine(post, 0)
    sound.glass?.(near)
    for (let i = 0; i < 9; i++) debris.throw({ x: x + spread(.15), y: y + .1, z: z + spread(.15), vx: .5 * vx + spread(2.2), vy: 1 + 2.4 * random(), vz: .5 * vz + spread(2.2), part: 'glassShard', spin: 8 + 10 * random(), life: 14 })
    for (let i = 0; i < 16; i++) glint(x, y, z, .5 * vx + spread(4), 1 + 4 * random(), .5 * vz + spread(4), .06)
  }

  // Give marked parts of it a model of their own, about a point `height` above its foot.
  function detach(id: number, post: Post, names: string[], height: number) {
    const model = new THREE.Group(), parts = names.flatMap(name => named(post, name)), at = parts[0]?.position
    model.position.copy(post.model.position)
    for (const part of parts) {
      const copy = part.clone()
      copy.position.sub(axis.set(at.x, height, at.z))
      model.add(copy)
      part.visible = false
    }
    post.model.parent?.add(model)
    const piece: Post = { ...post, model, marks: [], parts: [], restore: undefined, position: new THREE.Vector3(at?.x, height, at?.z).applyQuaternion(post.model.quaternion).add(post.model.position), bounces: 0, knocks: 0, settled: true }
    model.position.copy(piece.position)
    posts.set(-id, piece)
    return piece
  }

  const named = ({ model }: Post, name: string) => model.children.filter(({ userData }) => userData.part === name)

  function cast({ model }: Post, shadow: boolean) {
    model.traverse(part => { part.castShadow = shadow })
    refreshShadows()
  }

  // Lean over to an angle, `heading` being the way of the top.
  function lean(post: Post, angle: number, heading: number, quick: number) {
    const share = Math.min(1, post.since / post.quick)
    post.leanX += (post.toX - post.leanX) * share
    post.leanZ += (post.toZ - post.leanZ) * share
    post.toX = angle * Math.cos(heading)
    post.toZ = angle * Math.sin(heading)
    post.since = 0
    post.quick = quick
    post.settled = false
  }

  function shake(post: Post, x: number, z: number, closing: number) {
    const { each, most } = post.swing, reach = Math.min(most, .012 + each * closing)
    post.swayX = reach * x
    post.swayZ = reach * z
    post.sway = 0
    post.settled = false
  }

  function glint(x: number, y: number, z: number, vx: number, vy: number, vz: number, size = .05, life = .5) {
    particles.emit({ x, y, z, vx, vy, vz, shape: 1, glow: 1, r: 1, g: .72, b: .35, alpha: 1, size, grow: size, life: life * (.6 + .8 * random()), drag: .6, lift: -9.8 })
  }

  function puff(x: number, y: number, z: number, count: number, vx: number, vz: number, size: number) {
    for (let i = 0; i < count; i++) particles.emit({
      x: x + spread(.2), y, z: z + spread(.2), vx: vx + spread(1.1), vy: .5 + 1.1 * random(), vz: vz + spread(1.1),
      r: .5, g: .38, b: .25, alpha: .8, size: .4 * size, grow: (1.2 + .8 * random()) * size, life: .8 + .7 * random(), drag: 2.4, lift: -.15,
    })
  }

  // The paint that the car leaves on it, on the side that it struck.
  function smear(post: Post, { up: height, faceX, faceZ, seed }: Contact, radius: number) {
    if (post.marks.length > 3) return
    const mark = new THREE.Mesh(band, paint)
    axis.set(faceX, 0, faceZ).applyQuaternion(turn.copy(post.model.quaternion).invert())
    mark.scale.set(radius * 1.12, .16 + .1 * random(), radius * 1.12)
    mark.position.y = height - .1 + .06 * (seed % 5)
    mark.rotation.y = Math.atan2(axis.x, axis.z)
    post.model.add(mark)
    post.marks.push(mark)
  }

  // A thin pole that goes over the bonnet scratches it on its way, and the roof if it is long enough.
  function rake(contact: Contact, roof: boolean) {
    if (contact.aloft) return
    const { right, closing, seed } = contact, depth = Math.min(.7, .3 + closing / 70), x = THREE.MathUtils.clamp(right, -.7, .7), sideways = .25 * (seed % 7 / 7 - .5)
    car.scratch(grazeAt(x, .95, -1.45, 0, 1, 0, sideways, 0, 1, .55, .06, depth, seed % 997))
    if (roof) car.scratch(grazeAt(x + .5 * sideways, 1.47, .3, 0, 1, 0, sideways, 0, 1, .75, .05, depth, seed % 991))
  }

  function strikeSign(drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
    const { closing, obstacle, faceX, faceZ } = contact, force = Math.min(1, closing / 30), { position: { x, y, z } } = post
    if (contact.tier !== 'tap') smear(post, contact, .035)
    sound.tube?.(contact.tier === 'tap' ? .12 : .4 + .6 * force)
    // The plate rattles on its bracket.
    shake(post, -faceX, -faceZ, contact.tier === 'tap' ? 1 : closing)
    const bent = drive.leaning.find(({ id }) => id === obstacle)
    if (outcome === 'lean' && bent) lean(post, bent.angle, bent.heading, .08)
    if (outcome === 'fold' || outcome === 'shear') {
      if (bent) lean(post, bent.angle, bent.heading, Math.max(.07, Math.min(.35, 2.4 / Math.max(1, closing))))
      rake(contact, false)
      puff(x, y + .1, z, 6, .2 * drive.vx, .2 * drive.vz, .8)
    }
    if (outcome === 'fold' || outcome === 'lean') scars.mark('crack', x, z, bent?.heading ?? 0, .5)
    if (outcome === 'tear' || outcome === 'hook') {
      cast(post, false)
      post.settled = true
      rake(contact, outcome === 'tear')
      scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), .55)
      puff(x, y + .1, z, 9, .25 * drive.vx, .25 * drive.vz, 1)
      for (let i = 0; i < 4; i++) debris.throw({ x, y: y + .1, z, vx: .3 * drive.vx + spread(1.6), vy: 2 + 2 * random(), vz: .3 * drive.vz + spread(1.6), part: i % 2 ? 'clod' : 'pavingShard', spin: 6 + 8 * random(), life: 14 })
      camera.direct({ yaw: contact.right > 0 ? .1 : -.1, look: .4, hold: .5, attack: .12, release: .6 })
    }
    if (outcome === 'shear') {
      // Its plate gets a model of its own.
      detach(obstacle, post, ['plate'], 2.32)
      sound.clang(.7)
      camera.direct({ look: 1.3, push: -.9, hold: 1.1, attack: .25, release: .7 })
    }
    if (outcome !== 'hold') for (let i = 0; i < 6 + 10 * force; i++) glint(contact.x, y + .4, contact.z, .7 * drive.vx + spread(4), 1 + 4 * random(), .7 * drive.vz + spread(4))
  }

  function strikeLamp(drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
    const { closing, obstacle, faceX, faceZ, tier, seed } = contact, force = Math.min(1, closing / 28), { position: { x, y, z } } = post, lamp = lampOf(post)
    shake(post, -faceX, -faceZ, closing)
    sound.iron?.(tier === 'tap' ? .15 : .35 + .65 * force)
    if (tier === 'tap') return
    if (outcome !== 'drop' || !contact.aloft) smear(post, contact, drive.obstacles.get(obstacle)?.radius ?? .13)
    if (lamp) {
      // Harder blows kill it, and in between it never recovers.
      const worse = outcome === 'lean' ? force + .5 * (seed % 97) / 97 > .72 ? 'dead' : 'flickers' : outcome === 'hold' ? 'lit' : 'dead'
      if (lamp.state !== 'dead') lamp.state = lamp.state === 'flickers' && worse === 'lit' ? 'flickers' : worse
      Object.assign(lamp, { age: 0, spills: lamp.spills < 0 ? -1 : 4 + Math.round(16 * force), next: .05 })
      sound.glass?.(.15 + .3 * force)
    }
    const bent = drive.leaning.find(({ id }) => id === obstacle)
    if (outcome === 'lean' && bent) {
      lean(post, bent.angle, bent.heading, .1)
      scars.mark('crack', x, z, bent.heading, .9)
      puff(x, y + .1, z, 6, 0, 0, .9)
    }
    // Up to the lantern, which is where the show is.
    if (outcome === 'hold' || outcome === 'lean') camera.direct({ look: .5 + .7 * force, push: -.4 * force, hold: .45, attack: .14, release: .6 })
    if (outcome === 'tear') {
      cast(post, false)
      post.settled = true
      scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), 1.1)
      puff(x, y + .15, z, 18, .2 * drive.vx, .2 * drive.vz, 1.5)
      for (let i = 0; i < 12; i++) debris.throw({ x: x + spread(.2), y: y + .15, z: z + spread(.2), vx: .3 * drive.vx + spread(2.4), vy: 2.5 + 3 * random(), vz: .3 * drive.vz + spread(2.4), part: i % 3 ? 'clod' : 'pavingShard', spin: 6 + 8 * random(), life: 16 })
      sound.thud(.8)
      camera.direct({ look: .7, push: -1, yaw: contact.right > 0 ? .16 : -.16, hold: .8, attack: .15, release: .8 })
    }
    if (outcome === 'drop') {
      const head = detach(obstacle, post, ['glass', 'head'], post.model.children.length > 3 ? 3.96 : 6.15)
      head.lamp = lamp
      post.lamp = undefined
      cast(post, true)
      if (!contact.aloft) scars.mark('crack', x, z, Math.atan2(drive.vz, drive.vx), 1)
      camera.direct({ look: contact.aloft ? .3 : 1.5, push: -1.2, hold: .9, attack: .2, release: .6 })
    }
  }

  function strikeTree(drive: Drive, contact: Contact, outcome: OutcomeId, post: Post) {
    const { closing, sliding, obstacle, faceX, faceZ, tier, seed, kind } = contact, { position: { x, y, z } } = post, { radius = .1, top = 5, crown: wide = 1 } = drive.obstacles.get(obstacle) ?? {}
    const force = Math.min(1, (closing + .25 * sliding) / 32), young = kind === 'youngTree', crown = crownOf(post, wide, top)
    shake(post, -faceX, -faceZ, closing)
    sound.brush?.(.15 + .85 * force)
    sound.wood?.(tier === 'tap' ? .12 : .35 + .65 * force)
    if (tier === 'tap') return leaves(post, 2)
    leaves(post, Math.round(8 + 60 * force))
    crown.leaves += 6 + 70 * force
    // A glancing blow strips a long piece, a square one a wide one.
    bare(post, contact, radius, .3 + .5 * Math.min(1, sliding / 20) + .35 * force)
    for (let i = 0; i < 2 + 5 * force; i++) debris.throw({
      x: contact.x, y: y + contact.up + spread(.3), z: contact.z, vx: .3 * drive.vx + 2 * faceX + spread(2), vy: 1.5 + 3 * random(), vz: .3 * drive.vz + 2 * faceZ + spread(2), part: i % 3 === 2 ? 'splinter' : 'barkSlab', spin: 6 + 9 * random(), life: 16,
    })
    const bent = drive.leaning.find(({ id }) => id === obstacle)
    if (outcome === 'lean' && bent) lean(post, bent.angle, bent.heading, .16)
    if (outcome === 'break' || outcome === 'limb') {
      const big = outcome === 'limb', half = big ? 1.25 : .8, model = new THREE.Group(), wood = new THREE.Mesh(bough(crown.tint), wooden)
      wood.scale.setScalar(half)
      wood.castShadow = true
      model.add(wood)
      post.model.parent?.add(model)
      const body = drive.loose.find(({ id }) => id === -obstacle)
      if (body) model.position.set(body.x, body.y, body.z)
      model.visible = false
      posts.set(-obstacle, { ...post, model, marks: [], parts: [], restore: () => wood.geometry.dispose(), position: model.position.clone(), quaternion: new THREE.Quaternion(), bounces: 0, knocks: 0, turned: .4, settled: true, down: false, crown: { ...crown, wide: .4 * half, tall: .6 * half, leaves: 0 } })
      // See it come.
      camera.direct({ look: big ? 1.4 : .9, push: big ? -1.3 : -.8, hold: big ? 1 : .8, attack: .3, release: .7 })
    }
    if (!young) {
      if (closing > 14) scars.mark('crack', x, z, Math.atan2(-faceZ, -faceX), 1.2)
      return
    }
    if (outcome !== 'tear' && outcome !== 'snap' && outcome !== 'carry') return
    cast(post, false)
    post.settled = true
    rake(contact, outcome !== 'snap')
    sound.wood?.(1)
    sound.thud(.6)
    if (outcome === 'snap') {
      // A stump with a pale break stays.
      const stump = new THREE.Mesh(broken, wooden)
      stump.scale.set(1.15 * radius, .55, 1.15 * radius)
      stump.position.copy(post.position)
      stump.castShadow = true
      post.model.parent?.add(stump)
      post.marks.push(stump)
      for (let i = 0; i < 9; i++) debris.throw({ x, y: y + .5, z, vx: .4 * drive.vx + spread(3), vy: 2 + 3 * random(), vz: .4 * drive.vz + spread(3), part: 'splinter', spin: 8 + 9 * random(), life: 16 })
    } else {
      // Its roots come out with a clump of soil.
      const clump = new THREE.Mesh(roots, wooden)
      clump.scale.setScalar(.42)
      clump.castShadow = true
      post.model.add(clump)
      post.marks.push(clump)
      scars.mark('hole', x, z, Math.atan2(drive.vz, drive.vx), 1.2)
      puff(x, y + .15, z, 14, .2 * drive.vx, .2 * drive.vz, 1.4)
      for (let i = 0; i < 12; i++) debris.throw({ x: x + spread(.25), y: y + .15, z: z + spread(.25), vx: .35 * drive.vx + spread(2.4), vy: 2.5 + 3 * random(), vz: .35 * drive.vz + spread(2.4), part: i % 4 ? 'clod' : 'turf', spin: 6 + 8 * random(), life: 16 })
    }
    camera.direct({ look: .6, push: -1, yaw: seed % 2 ? .14 : -.14, hold: outcome === 'carry' ? 1.6 : .8, attack: .15, release: .8 })
  }

  function strike(drive: Drive, struck: Contact) {
    const { kind, obstacle } = struck
    let contact = struck
    if (isFallen(kind)) {
      // Something that came down on the car.
      const heavy = kind === 'fallenPole', post = posts.get(obstacle)
      if (kind === 'fallenTree' || kind === 'branch') {
        sound.wood?.(Math.min(1, .3 + contact.closing / 15))
        sound.brush?.(.6)
        if (post) leaves(post, 12, .4 * drive.vx, .4 * drive.vz)
        if (contact.aloft && contact.zone === 'roof') {
          sound.thud(.9)
          camera.direct({ shake: .9, rise: -.15, hold: .15, attack: .04, release: .5 })
          for (let i = 0; i < 4; i++) debris.throw({ x: contact.x, y: drive.bodyY + contact.up + .1, z: contact.z, vx: .8 * drive.vx + spread(2.5), vy: 1.5 + 2 * random(), vz: .8 * drive.vz + spread(2.5), part: i % 2 ? 'twig' : 'leafClump', spin: 8, life: 14 })
        }
        return
      }
      if (contact.aloft && contact.zone === 'roof') {
        sound.clang(heavy ? .9 : .5)
        if (heavy || kind === 'lantern') sound.iron?.(.8)
        else sound.tube?.(.8)
        if (heavy) sound.boom?.(.35)
        if (heavy || kind === 'lantern') camera.direct({ shake: .9, rise: -.15, hold: .15, attack: .04, release: .5 })
        const perched = drive.loose.some(({ id, perch }) => perch && id === obstacle)
        if (perched && post?.lamp) Object.assign(post.lamp, { state: 'lit', age: 0, spills: 0 })
        else if (kind === 'lantern' && post) shatter(post, contact.x, drive.bodyY + contact.up, contact.z, drive.vx, drive.vz)
      } else if (heavy) sound.iron?.(Math.min(1, .3 + contact.closing / 25))
      return
    }
    const post = take(obstacle, kind)
    if (!post) return
    // A car in the air strikes it as high up as it flies.
    if (struck.aloft) contact = { ...struck, up: Math.max(.2, toWorld(drive, struck.right, struck.up, -struck.ahead, place).y - post.position.y) }
    if (kind === 'sign') return strikeSign(drive, contact, outcomeOf(contact), post)
    if (kind === 'tree' || kind === 'youngTree') return strikeTree(drive, contact, outcomeOf(contact), post)
    if (kind === 'lamppost' || kind === 'tallLamp') return strikeLamp(drive, contact, outcomeOf(contact), post)
    shake(post, -contact.faceX, -contact.faceZ, contact.closing)
    if (contact.tier !== 'tap') smear(post, contact, drive.obstacles.get(obstacle)?.radius ?? .1)
  }

  // Put a standing one where it leans and swings.
  function stand(post: Post, seconds: number) {
    post.since += seconds
    post.sway += seconds
    const { model, position, quaternion, leanX, leanZ, toX, toZ, since, quick, swayX, swayZ, sway, swing: { rate, fades } } = post
    // It goes over, past its new place and back.
    const share = Math.min(1, since / quick), settle = since > quick && Math.hypot(toX, toZ) > .02 ? .12 * Math.exp(-(since - quick) / .16) * Math.sin(20 * (since - quick)) : 0
    const swing = Math.exp(-sway / fades) * Math.sin(2 * Math.PI * rate * sway)
    const flat = Math.hypot(toX, toZ) > 1.4
    const x = leanX + (toX - leanX) * (share * share + settle * (flat ? -.3 : 1)) + swayX * swing * (flat ? 0 : 1), z = leanZ + (toZ - leanZ) * (share * share + settle * (flat ? -.3 : 1)) + swayZ * swing * (flat ? 0 : 1)
    const angle = Math.hypot(x, z)
    model.position.copy(position)
    model.quaternion.copy(quaternion)
    if (angle > 1e-4) model.quaternion.premultiply(turn.setFromAxisAngle(axis.set(z / angle, 0, -x / angle), angle))
    for (const { part } of post.parts) if (part.userData.part === 'plate' && post.swing === swings.sign) part.rotation.z = .5 * swing * Math.min(1, 12 * Math.hypot(swayX, swayZ)) * Math.cos(31 * sway)
    // A lamp that flickers keeps doing so.
    shine(post, seconds)
    shed(post, seconds)
    if (share < 1 || post.crown && post.crown.leaves > 1 || since < .9 || sway < 4 * fades || post.lamp && (post.lamp.age < 2 || post.lamp.state === 'flickers')) return
    post.settled = true
    refreshShadows()
  }

  // Draw a falling, lying or carried one where the simulation has it.
  function fall(drive: Drive, body: LooseRod, post: Post, seconds: number, fraction: number) {
    const { rod, half, resting, radius } = body
    if (resting && post.down) return
    if (post.down) cast(post, false), post.down = false
    const back = body.rolling || rod.ride ? 0 : (fraction - 1) / 120, lay = rod.lay + rod.twirl * back
    let tip = rod.tip + body.spin * back, ahead = 0, rise = 0
    if (rod.ride && body.kind === 'fallenTree') {
      // It goes over on to the bonnet.
      const share = Math.min(1, body.age / .28) ** 2
      tip *= share
      rise = half * (Math.cos(tip) - Math.cos(rod.tip)) - .9 * (1 - share)
      ahead = .9 * (1 - share)
      if (random() < 12 * seconds) leaves(post, 1, .5 * drive.vx, .5 * drive.vz)
    } else if (rod.ride && body.age < .34) {
      // Caught, it first goes over in front of the bumper and then slips under the car.
      const under = THREE.MathUtils.clamp((body.age - .14) / .2, 0, 1)
      if (under < .6) tip = -1.52 * Math.min(1, body.age / .14) ** 1.5
      ahead = under < .6 ? 2.75 + half * (1 + Math.abs(Math.sin(tip))) - (half + 2) * under : 2 * (1 - under)
    }
    along.set(Math.sin(tip) * Math.cos(lay), Math.cos(tip), Math.sin(tip) * Math.sin(lay))
    foot.set(THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction)).addScaledVector(along, -half)
    if (ahead) foot.set(foot.x + ahead * Math.cos(drive.heading), foot.y + (rise || (Math.cos(tip) > .2 ? half * Math.cos(tip) : 0)), foot.z + ahead * Math.sin(drive.heading))
    post.model.position.copy(foot)
    post.model.quaternion.copy(post.quaternion).premultiply(turn.setFromAxisAngle(axis.set(Math.sin(lay), 0, -Math.cos(lay)), tip))
    if (resting) {
      post.down = true
      cast(post, true)
    } else if (!rod.ride) shadows.cast(foot.x + half * along.x, foot.y + half * along.y, foot.z + half * along.z, lay, radius + half * Math.abs(Math.sin(tip)), 2 * radius + .06)
    shine(post, seconds)
    if (!resting) shed(post, seconds)
    if (rod.ride && body.kind === 'fallenSign') drag(drive, body, seconds)
  }

  // The end that drags along the road sheds sparks.
  function drag(drive: Drive, body: LooseRod, seconds: number) {
    const pace = Math.hypot(drive.vx, drive.vz), x = foot.x + 2 * body.half * along.x, z = foot.z + 2 * body.half * along.z, y = drive.ground(x, z)
    dragging = true
    sound.scrape?.(Math.min(1, .3 + pace / 25))
    for (let i = random() + Math.min(7, pace * 10 * seconds); i >= 1; i--) glint(x + spread(.2), (Number.isFinite(y) ? y : drive.bodyY) + .05, z + spread(.2), (.3 + .4 * random()) * drive.vx + spread(1.4), .6 + 2.6 * random(), (.3 + .4 * random()) * drive.vz + spread(1.4), .08)
  }

  // A plate that sails like a disc.
  function sail(body: Loose, post: Post, fraction: number) {
    const { model } = post
    if (!body.resting) post.down = false
    if (body.resting && post.down) return
    model.position.set(THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction))
    if (body.rolling) model.quaternion.setFromAxisAngle(axis.set(1, 0, 0), -Math.PI / 2)
    else model.quaternion.setFromAxisAngle(up, body.age * 14).premultiply(turn.setFromAxisAngle(axis.set(Math.cos(3 * body.age), 0, Math.sin(3 * body.age)), 1.15))
    // It turns about its middle.
    model.position.sub(along.set(0, .29, 0).applyQuaternion(model.quaternion))
    if (body.resting) {
      post.down = true
      cast(post, true)
    } else shadows.cast(body.x, body.y, body.z, 0, .28, .28)
  }

  // A lantern that tumbles and comes to lie on its side.
  function tumble(drive: Drive, body: Loose, post: Post, seconds: number, fraction: number) {
    const { model } = post
    if (body.perch) {
      const out = toWay(drive, 0, 1, 0, place)
      model.position.set(body.x, body.y - .02, body.z)
      model.quaternion.setFromUnitVectors(up, along.set(out.x, out.y, out.z)).multiply(turn.setFromAxisAngle(axis.set(.5, 0, .86), .24))
      // Its middle rests there, not its lower edge.
      model.position.addScaledVector(along, .1)
      return twinkle(post, jingle(drive.crashCombos.ages[comboAt.christmasTree]) === 0)
    }
    if (!body.resting) post.down = false
    if (body.resting && post.down) return
    if (body.kind === 'branch') return drop(body, post, seconds, fraction)
    if (body.age < 0) {
      model.position.y = post.position.y - .04 * (1 + Math.sin(40 * body.age)) * Math.max(0, 1 + 2 * body.age)
      return shine(post, seconds)
    }
    const flat = (Math.floor(post.turned / Math.PI) + .5) * Math.PI
    post.turned = body.rolling ? post.turned + (flat - post.turned) * (1 - Math.exp(-seconds / .07)) : post.turned + body.spin * seconds
    model.position.set(THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction))
    model.quaternion.setFromAxisAngle(axis.set(Math.cos(body.id), 0, Math.sin(body.id)), post.turned)
    if (body.resting) {
      post.down = true
      cast(post, true)
    } else shadows.cast(body.x, body.y, body.z, 0, .22, .22)
  }

  // A branch turns end over end and lies across the way it went, like its obstacle.
  function drop(body: Loose, post: Post, seconds: number, fraction: number) {
    const { model } = post
    model.visible = body.age >= 0
    if (body.age < 0) return
    if (body.age < .05 && !post.turned) sound.wood?.(.6)
    const way = Math.atan2(body.bz - body.az, body.bx - body.ax), from = post.way ?? way
    post.way = from + Math.atan2(Math.sin(way - from), Math.cos(way - from)) * (1 - Math.exp(-seconds / .12))
    const flat = (Math.floor(post.turned / Math.PI) + .5) * Math.PI
    post.turned = body.rolling ? post.turned + (flat - post.turned) * (1 - Math.exp(-seconds / .07)) : post.turned + body.spin * seconds
    model.position.set(THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction))
    model.quaternion.setFromAxisAngle(axis.set(Math.sin(post.way), 0, -Math.cos(post.way)), post.turned)
    if (body.resting && Math.abs(flat - post.turned) < .01) {
      post.down = true
      cast(post, true)
    } else shadows.cast(body.x, body.y, body.z, post.way, body.half * Math.abs(Math.sin(post.turned)) + .2, .3)
  }

  // Something else than the car has knocked this one over.
  function comeOut(drive: Drive, body: Loose) {
    const kind = drive.obstacles.get(body.id)?.kind, post = kind && take(body.id, kind)
    if (!post) return
    const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 22), { x, y, z } = post.position, pitch = 1.1225 ** (body.order! - 1), way = body.rod?.lay ?? 0
    Object.assign(post, { out: true, settled: true, bounces: body.bounces, knocks: body.knocks })
    cast(post, false)
    if (body.kind === 'fallenTree') {
      crownOf(post, body.crown ?? 1, body.half * 2)
      post.crown!.leaves += 50
      leaves(post, 40)
      const clump = new THREE.Mesh(roots, wooden)
      clump.scale.setScalar(.42)
      post.model.add(clump)
      post.marks.push(clump)
      sound.wood?.(near)
      sound.brush?.(near)
    } else {
      sound.tube?.(near, pitch)
      if (body.kind === 'fallenPole') sound.iron?.(near)
      const lamp = lampOf(post)
      if (lamp && lamp.state !== 'dead') Object.assign(lamp, { state: 'dead', age: 0, spills: 18, next: .05 })
      for (let i = 0; i < 18; i++) glint(x, y + body.half * (.6 + random()), z, 2 * Math.cos(way) + spread(3), 1 + 3 * random(), 2 * Math.sin(way) + spread(3), .06)
    }
    scars.mark('hole', x, z, way, body.kind === 'fallenSign' ? .55 : 1)
    puff(x, y + .1, z, 12, Math.cos(way), Math.sin(way), 1.2)
    for (let i = 0; i < 5; i++) debris.throw({ x: x + spread(.2), y: y + .1, z: z + spread(.2), vx: 1.5 * Math.cos(way) + spread(1.8), vy: 2 + 2 * random(), vz: 1.5 * Math.sin(way) + spread(1.8), part: i % 2 ? 'clod' : 'pavingShard', spin: 6 + 8 * random(), life: 14 })
    camera.direct({ look: .8, push: -.9, shake: .35 * near, hold: 1.1, attack: .3, release: .8 })
    return post
  }

  function land(drive: Drive, body: Loose, post: Post) {
    if (body.bounces > post.bounces) {
      const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14), force = Math.min(1, body.thud / 9)
      const heavy = body.kind === 'fallenPole', wooden = body.kind === 'fallenTree' || body.kind === 'branch'
      if (wooden) {
        sound.wood?.((.25 + .6 * force) * near)
        sound.brush?.((.4 + .6 * force) * near)
        sound.thud(Math.min(1, force * near))
        leaves(post, 6 + Math.round(24 * force), .3 * body.vx, .3 * body.vz)
      } else if (heavy || body.kind === 'lantern') sound.iron?.((.3 + .7 * force) * near)
      else sound.tube?.((.25 + .75 * force) * near)
      if (heavy) sound.thud(Math.min(1, 1.5 * force * near))
      sound.knock(.5 * force * near)
      puff(body.x, body.base + .1, body.z, 2 + Math.round((heavy ? 12 : 5) * force), .3 * body.vx, .3 * body.vz, heavy ? 1.2 : .7)
      if (post.lamp && force > .2) {
        const { x, y, z } = lightOf(post)
        if (!isRod(body) || y - body.base < 1.2) shatter(post, x, y, z, body.vx, body.vz, near)
      }
      if (heavy && force > .5) scars.mark('crack', body.x, body.z, Math.atan2(body.vz, body.vx), 1.3)
      if (heavy) camera.direct({ shake: .8 * force * near })
      if (!wooden) for (let i = 0; i < 8 * force; i++) glint(body.x + spread(.6), body.base + .1, body.z + spread(.6), .6 * body.vx + spread(2.5), 1 + 3 * random(), .6 * body.vz + spread(2.5))
      if (force * near > .15) camera.direct({ shake: .3 * force * near })
    }
    if (body.knocks > post.knocks) (body.kind === 'fallenTree' || body.kind === 'branch' ? sound.wood : body.kind === 'fallenPole' ? sound.iron : sound.tube)?.(.5)
    post.bounces = body.bounces
    post.knocks = body.knocks
  }

  // What an explosion does to the tree and the lamp next to it.
  function blast(drive: Drive, tree: number, lamp: number) {
    const leafy = tree ? drive.obstacles.get(tree) : undefined, lit = lamp ? drive.obstacles.get(lamp) : undefined, [x, z] = drive.point
    const post = leafy && take(tree, leafy.kind), light = lit && take(lamp, lit.kind)
    if (post && leafy) {
      const crown = crownOf(post, leafy.crown ?? 1, leafy.top), dx = leafy.ax - x, dz = leafy.az - z, far = Math.hypot(dx, dz) || 1
      leaves(post, 130, 5 * dx / far, 5 * dz / far)
      crown.leaves += 220
      shake(post, dx / far, dz / far, 22)
      sound.brush?.(1)
    }
    if (light && lit) {
      shake(light, (lit.ax - x) / 8, (lit.az - z) / 8, 18)
      const glow = lampOf(light)
      if (glow) {
        const { x, y, z } = lightOf(light)
        shatter(light, x, y, z, 0, 0, .8)
        Object.assign(glow, { age: 0, spills: 22, next: .1 })
      }
    }
  }

  return {
    strike,
    blast,
    // Whether this body is one of these and has been drawn.
    show(drive: Drive, body: Loose, seconds: number, fraction: number) {
      let post = isFallen(body.kind) ? posts.get(body.id) : undefined
      if (body.order && !post?.out && body.id > 0 && body.age < .5 && body.kind !== 'plate' && body.ghost > 1e3) post = comeOut(drive, body)
      if (!post) return isFallen(body.kind)
      if (isRod(body)) fall(drive, body, post, seconds, fraction)
      else if (body.kind === 'plate') sail(body, post, fraction)
      else tumble(drive, body, post, seconds, fraction)
      land(drive, body, post)
      return true
    },
    render(seconds: number) {
      if (dragging) dragging = false
      else if (dragged) sound.scrape?.(0)
      dragged = dragging
      for (const post of posts.values()) if (!post.settled) stand(post, seconds)
    },
    get busy() { return posts.size > 0 },
    reset() {
      if (dragged) sound.scrape?.(0)
      dragged = dragging = false
      for (const [id, { model, position, quaternion, parts, marks, restore }] of posts) {
        restore?.()
        for (const mark of marks) mark.removeFromParent()
        if (id < 0) {
          model.removeFromParent()
          continue
        }
        model.position.copy(position)
        model.quaternion.copy(quaternion)
        for (const { part, position, quaternion, visible } of parts) {
          part.position.copy(position)
          part.quaternion.copy(quaternion)
          part.visible = visible
          part.castShadow = true
        }
      }
      if (posts.size) refreshShadows()
      posts.clear()
    },
    dispose() {
      for (const shape of [band, strip, broken, roots]) shape.dispose()
      for (const material of [paint, pale, wooden]) material.dispose()
    },
  }
}
