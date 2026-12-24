// What a sign, a lamp or a tree shows when something hits it: it quivers, leans, folds or comes out, and keeps its marks.
// Presentation only. It watches the drive and never writes it.
import * as THREE from 'three'
import { kinds, outcomeOf, type Contact, type Kind, type KindId, type Loose, type OutcomeId } from './collision.ts'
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
  tube?(level: number): void              // a thin steel tube rings
  iron?(level: number): void              // cast iron tolls
  glass?(level: number): void             // a pane breaks
  brush?(level: number): void             // leaves
}

const fallen = ['fallenSign', 'plate', 'fallenPole', 'lantern'] as const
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
  tree: { each: .003, most: .06, rate: 2.4, fades: .8 },
  youngTree: { each: .008, most: .14, rate: 2.9, fades: .9 },
}

// The light of a lamp once something has shaken it.
type Lamp = { material: THREE.MeshLambertMaterial; tint: THREE.Color; state: 'lit' | 'flickers' | 'dead'; age: number; spills: number; next: number }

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
  turned: number                          // radians that a piece without a rod has tumbled
  down: boolean                           // it lies, and its shadow is on the map
}

const up = new THREE.Vector3(0, 1, 0)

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
  const spread = (reach: number) => (random() * 2 - 1) * reach
  let dragging = false, dragged = false

  function take(id: number, kind: KindId) {
    const known = posts.get(id), model = models.get(id)
    if (known || !model) return known
    const post: Post = {
      model, position: model.position.clone(), quaternion: model.quaternion.clone(), leanX: 0, leanZ: 0, toX: 0, toZ: 0, since: Infinity, quick: .06,
      swayX: 0, swayZ: 0, sway: Infinity, swing: swings[kind] ?? swings.sign!, settled: true, bounces: 0, knocks: 0, turned: 0, down: false, marks: [],
      parts: model.children.map(part => ({ part, position: part.position.clone(), quaternion: part.quaternion.clone(), visible: part.visible })),
    }
    posts.set(id, post)
    return post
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
    smear(post, contact, drive.obstacles.get(obstacle)?.radius ?? .13)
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
      scars.mark('crack', x, z, Math.atan2(drive.vz, drive.vx), 1)
      camera.direct({ look: 1.5, push: -1.2, hold: .9, attack: .2, release: .6 })
    }
  }

  function strike(drive: Drive, contact: Contact) {
    const { kind, obstacle } = contact
    if (isFallen(kind)) {
      // Something that came down on the car.
      const heavy = kind === 'fallenPole', post = posts.get(obstacle)
      if (contact.aloft && contact.zone === 'roof') {
        sound.clang(heavy ? .9 : .5)
        if (heavy || kind === 'lantern') sound.iron?.(.8)
        else sound.tube?.(.8)
        if (heavy) sound.boom?.(.35)
        if (heavy || kind === 'lantern') camera.direct({ shake: .9, rise: -.15, hold: .15, attack: .04, release: .5 })
        if (kind === 'lantern' && post) shatter(post, contact.x, drive.bodyY + contact.up, contact.z, drive.vx, drive.vz)
      } else if (heavy) sound.iron?.(Math.min(1, .3 + contact.closing / 25))
      return
    }
    const post = take(obstacle, kind)
    if (!post) return
    if (kind === 'sign') return strikeSign(drive, contact, outcomeOf(contact), post)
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
    if (share < 1 || since < .9 || sway < 4 * fades || post.lamp && (post.lamp.age < 2 || post.lamp.state === 'flickers')) return
    post.settled = true
    refreshShadows()
  }

  // Draw a falling, lying or carried one where the simulation has it.
  function fall(drive: Drive, body: LooseRod, post: Post, seconds: number, fraction: number) {
    const { rod, half, resting, radius } = body
    if (resting && post.down) return
    if (post.down) cast(post, false), post.down = false
    const back = body.rolling || rod.ride ? 0 : (fraction - 1) / 120, lay = rod.lay + rod.twirl * back
    let tip = rod.tip + body.spin * back, ahead = 0
    if (rod.ride && body.age < .34) {
      // Caught, it first goes over in front of the bumper and then slips under the car.
      const under = THREE.MathUtils.clamp((body.age - .14) / .2, 0, 1)
      if (under < .6) tip = -1.52 * Math.min(1, body.age / .14) ** 1.5
      ahead = under < .6 ? 2.75 + half * (1 + Math.abs(Math.sin(tip))) - (half + 2) * under : 2 * (1 - under)
    }
    along.set(Math.sin(tip) * Math.cos(lay), Math.cos(tip), Math.sin(tip) * Math.sin(lay))
    foot.set(THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction)).addScaledVector(along, -half)
    if (ahead) foot.set(foot.x + ahead * Math.cos(drive.heading), foot.y + (Math.cos(tip) > .2 ? half * Math.cos(tip) : 0), foot.z + ahead * Math.sin(drive.heading))
    post.model.position.copy(foot)
    post.model.quaternion.copy(post.quaternion).premultiply(turn.setFromAxisAngle(axis.set(Math.sin(lay), 0, -Math.cos(lay)), tip))
    if (resting) {
      post.down = true
      cast(post, true)
    } else if (!rod.ride) shadows.cast(foot.x + half * along.x, foot.y + half * along.y, foot.z + half * along.z, lay, radius + half * Math.abs(Math.sin(tip)), 2 * radius + .06)
    shine(post, seconds)
    if (rod.ride) drag(drive, body, seconds)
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
  function tumble(body: Loose, post: Post, seconds: number, fraction: number) {
    const { model } = post
    if (body.resting && post.down) return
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

  function land(drive: Drive, body: Loose, post: Post) {
    if (body.bounces > post.bounces) {
      const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14), force = Math.min(1, body.thud / 9)
      const heavy = body.kind === 'fallenPole'
      if (heavy || body.kind === 'lantern') sound.iron?.((.3 + .7 * force) * near)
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
      for (let i = 0; i < 8 * force; i++) glint(body.x + spread(.6), body.base + .1, body.z + spread(.6), .6 * body.vx + spread(2.5), 1 + 3 * random(), .6 * body.vz + spread(2.5))
      if (force * near > .15) camera.direct({ shake: .3 * force * near })
    }
    if (body.knocks > post.knocks) sound.tube?.(.5)
    post.bounces = body.bounces
    post.knocks = body.knocks
  }

  return {
    strike,
    // Whether this body is one of these and has been drawn.
    show(drive: Drive, body: Loose, seconds: number, fraction: number) {
      const post = isFallen(body.kind) ? posts.get(body.id) : undefined
      if (!post) return isFallen(body.kind)
      if (isRod(body)) fall(drive, body, post, seconds, fraction)
      else if (body.kind === 'plate') sail(body, post, fraction)
      else tumble(body, post, seconds, fraction)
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
      band.dispose()
      paint.dispose()
    },
  }
}
