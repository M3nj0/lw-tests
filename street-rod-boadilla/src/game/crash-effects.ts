import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outcomeOf, type Contact, type CrashTier, type Loose, type OutcomeId } from './collision.ts'
import type { Drive } from './course.ts'
import { centre as carCentre, toCar, toWay, toWorld, type Place } from './chassis.ts'
import type { Graze, Scratch } from '../rally-car.ts'
import type { Beat } from './chase.ts'
import type { Debris } from './debris.ts'
import type { Particles } from './particles.ts'
import type { StonePart } from './stone-parts.ts'
import type { BangLevels } from './sound.ts'
import type { GroundScars } from './ground-scars.ts'
import type { FallShadows } from './fall-shadows.ts'

const up = new THREE.Vector3(0, 1, 0)
const streaksPerModel = 3

// Paint that the car leaves on a round granite shaft: three uneven smears that hug the stone.
function smears() {
  const parts = [[.33, .1, .62, 0], [.43, .055, .95, .18], [.22, .045, .5, -.2]].map(([y, height, wide, turn]) => {
    const radius = (at: number) => .1555 - .068 * at
    return new THREE.CylinderGeometry(radius(y + height), radius(y), height, 5, 1, true, turn - wide / 2, wide).translate(0, y + height / 2, 0)
  })
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

// Something of the map that a crash has moved, with the way back to its place.
type Moved = {
  model: THREE.Object3D
  position: THREE.Vector3; quaternion: THREE.Quaternion
  turn: THREE.Quaternion                  // where it stands or flies now
  target?: THREE.Quaternion; age: number  // of a leaning one, and the seconds since it was pushed over
  half: number
  bounces: number; knocks: number         // seen so far
}

// How deep and how high up a contact marks the car. `slid` metres of the slide are still unknown when it begins.
// A tap leaves none.
const wounds: Record<Exclude<CrashTier, 'tap'>, { depth: number; height: number }> = {
  scrape: { depth: .62, height: .17 }, hit: { depth: .78, height: .3 }, crash: { depth: .95, height: .48 }, wreck: { depth: 1.1, height: .58 },
}

export function scratchOf(contact: Contact, ahead: number, right: number, toAhead: number, toRight: number, slid = 0): Scratch {
  const { normalAhead, normalRight, slideAhead, slideRight, tier, top, seed } = contact
  const { depth, height } = wounds[tier === 'tap' ? 'scrape' : tier]
  // Car space of the model: x to the right and the nose along -z.
  const normalX = normalRight, normalZ = -normalAhead
  const along = (a: number, r: number) => -a * normalX - r * normalZ
  const end = along(toAhead - ahead, toRight - right) + slid * along(slideAhead, slideRight)
  // A hard blow pushes the stone up into the bodywork.
  const high = Math.min(top + (depth > .9 ? .1 : .03), .78)
  return {
    x: right, z: -ahead, normalX, normalZ, from: 0, to: end, low: Math.max(.16, high - height), high,
    spread: .1 + .13 * depth, depth, seed: seed % 997,
  }
}

// The same from the air, where the stone may lie on any side of the car and pass it in any direction.
export function grazeOf(contact: Contact): Graze {
  const { ahead, right, up, normalAhead, normalRight, normalUp, slideAhead, slideRight, slideUp, tier, sliding, seed } = contact
  const { depth, height } = wounds[tier === 'tap' ? 'scrape' : tier]
  const long = Math.max(.5 * height, Math.min(.8, .02 * sliding + .12)), lid = Math.abs(normalUp) > .7
  return grazeAt(
    // The paint ends at the belt line. What strikes the glass or its frame marks the panel below or the roof above.
    right + long * slideRight, lid ? up : Math.min(up, .72), -ahead - long * slideAhead,
    normalRight, normalUp, -normalAhead, slideRight, slideUp, -slideAhead, long, lid ? .08 + .2 * depth : .5 * height, depth, seed % 997)
}

function grazeAt(x: number, y: number, z: number, normalX: number, normalY: number, normalZ: number, slideX: number, slideY: number, slideZ: number,
  long: number, wide: number, depth: number, seed: number): Graze {
  // The lines run along the panel.
  const inward = slideX * normalX + slideY * normalY + slideZ * normalZ
  let wayX = slideX - inward * normalX, wayY = slideY - inward * normalY, wayZ = slideZ - inward * normalZ
  const length = Math.hypot(wayX, wayY, wayZ)
  if (length < .05) {
    // A blow without a slide. Any direction along the panel will do.
    const level = Math.hypot(normalX, normalZ)
    wayX = level > .1 ? -normalZ / level : 1
    wayY = 0
    wayZ = level > .1 ? normalX / level : 0
  } else {
    wayX /= length
    wayY /= length
    wayZ /= length
  }
  return { x, y, z, normalX, normalY, normalZ, wayX, wayY, wayZ, long, wide, depth, seed }
}

export type CrashSound = {
  knock(level: number): void
  thud(level: number): void
  grate(level: number, seconds?: number): void
  bang(levels: BangLevels): void
  clang(level: number): void
  boom(strength: number): void
}

// What each tier sounds like, how far it moves the camera and how much it breaks.
// The camera amounts are those of a head-on blow in the middle of the tier.
type Impact = {
  knock: number; thud: number; clang: number; boom: number
  bang?: BangLevels
  grate: readonly [level: number, seconds: number]
  beat: Beat
  puffs: number; chips: number; sparks: number
}
export const impacts: Record<CrashTier, Impact> = {
  // Bodywork that leans on a stone: a dull knock and a breath of dust.
  tap: {
    knock: .28, thud: .12, clang: 0, boom: 0, grate: [0, 0],
    beat: { shake: .2 }, puffs: 3, chips: 0, sparks: 0,
  },
  scrape: {
    knock: .5, thud: 0, clang: 0, boom: 0, grate: [.3, .25],
    beat: { shake: .42 }, puffs: 18, chips: 4, sparks: 20,
  },
  hit: {
    knock: .85, thud: .35, clang: .25, boom: 0, bang: { crack: .55, thump: .5, decay: .05 }, grate: [.5, .3],
    beat: { shake: .72, push: .5, hold: .12, attack: .04, release: .45 }, puffs: 20, chips: 6, sparks: 20,
  },
  crash: {
    knock: 1, thud: .8, clang: .6, boom: 0, bang: { crack: 1.1, thump: 1, decay: .1, hold: .02 }, grate: [.8, .4],
    beat: { shake: 1, push: 1, roll: .05, rise: -.15, hold: .2, attack: .04, release: .7 }, puffs: 24, chips: 9, sparks: 24,
  },
  wreck: {
    knock: 1, thud: 1, clang: .9, boom: .6, bang: { crack: 1.4, thump: 1.2, decay: .14, hold: .03 }, grate: [1, .55],
    beat: { shake: 1.25, shakeHold: .12, push: 1.4, roll: .09, rise: -.3, fov: 3, hold: .28, attack: .04, release: .9 }, puffs: 30, chips: 15, sparks: 32,
  },
}

// What comes out of the ground is a crash to look at, however little speed it took.
export function showOf(contact: Contact): CrashTier {
  const outcome = outcomeOf(contact)
  return contact.tier === 'hit' && (outcome === 'tear' || outcome === 'launch' || outcome === 'overhead') ? 'crash' : contact.tier
}

// The rare flights take the eye with them: up after the stone, and back to where it lands.
const flights: Partial<Record<OutcomeId, Beat>> = {
  launch: { look: 2.2, push: -1.2, hold: 1.5, attack: .3, release: .7 },
  overhead: { look: 1.2, push: -2, rise: .7, hold: 1.7, attack: .35, release: .8 },
}

// Presentation only. It watches the drive for new contacts and shows what each did. It never writes the drive.
export function createCrashEffects({ models, scars, car, particles, debris, shadows, sound, camera, refreshShadows, random = Math.random }: {
  models: ReadonlyMap<number, THREE.Object3D>  // of the obstacles, by id
  scars: Pick<GroundScars, 'mark' | 'clear'>
  car: { scratch(mark: Scratch | Graze): unknown; polish(): void }
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  shadows: Pick<FallShadows, 'cast' | 'clear'>
  sound: CrashSound
  camera: { direct(beat: Beat, scale?: number): void }
  refreshShadows(): void
  random?: () => number
}) {
  const moved = new Map<number, Moved>()
  const axis = new THREE.Vector3(), own = new THREE.Vector3(), step = new THREE.Quaternion(), centre = new THREE.Vector3()
  const smear = smears(), carPaint = new THREE.MeshLambertMaterial({ color: 0x13899b, side: THREE.DoubleSide })
  const streaks: THREE.Mesh[] = []
  const place: Place = { x: 0, y: 0, z: 0 }, way: Place = { x: 0, y: 0, z: 0 }
  let seen = 0, lineAhead = 0, lineRight = 0, slams = 0, rubbed = 0

  function take(id: number, half = .32) {
    let entry = moved.get(id)
    const model = models.get(id)
    if (entry || !model) return entry
    entry = { model, position: model.position.clone(), quaternion: model.quaternion.clone(), turn: model.quaternion.clone(), age: 0, half, bounces: 0, knocks: 0 }
    moved.set(id, entry)
    return entry
  }

  function cast(model: THREE.Object3D, shadow: boolean) {
    for (const part of model.children) if (!streaks.includes(part as THREE.Mesh)) part.castShadow = shadow
    refreshShadows()
  }

  const spread = (reach: number) => (random() * 2 - 1) * reach
  let grating = false, idle = 0

  // Granite dust, or the darker dust of the soil under the paving.
  function dust(x: number, y: number, z: number, count: number, vx: number, vz: number, up: number, wide: number, earthy = false, size = 1) {
    for (let i = 0; i < count; i++) particles.emit({
      x: x + spread(.2), y: y + .1 * random(), z: z + spread(.2),
      vx: vx + spread(wide), vy: up * (.35 + .8 * random()), vz: vz + spread(wide),
      r: earthy ? .34 : .95, g: earthy ? .21 : .8, b: earthy ? .11 : .58, alpha: .9,
      size: .45 * size, grow: (1.4 + .9 * random()) * size, life: 1.1 + .9 * random(), drag: 2.2, lift: -.15,
    })
  }

  function rubble(part: StonePart, count: number, x: number, y: number, z: number, vx: number, vz: number, up: number, wide: number) {
    for (let i = 0; i < count; i++) debris.throw({
      x, y, z, vx: vx * (.4 + .7 * random()) + spread(wide), vy: up * (.5 + .7 * random()), vz: vz * (.4 + .7 * random()) + spread(wide),
      part, spin: 6 + 10 * random(), life: 14 + 6 * random(),
    })
  }

  // Everything that a blow throws about, wherever it lands on the car.
  function burst(drive: Drive, contact: Contact) {
    const { ahead, right, up, normalAhead, normalRight, normalUp, tier, closing, sliding } = contact
    const { knock, thud, clang, boom, bang, grate, beat, puffs, chips, sparks } = impacts[showOf(contact)]
    const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading)
    const { x, y, z } = toWorld(drive, right, up, -ahead, place), { x: outX, z: outZ } = toWay(drive, normalRight, normalUp, -normalAhead, way)

    // The gentlest touches only tick.
    const force = tier === 'tap' ? Math.max(.12, Math.min(1, closing / 1.4)) : tier === 'scrape' ? Math.max(.5, Math.min(1, (closing + .5 * sliding) / 3)) : 1

    sound.knock(knock * force)
    if (thud) sound.thud(thud * force)
    if (clang) sound.clang(clang)
    if (bang) sound.bang(bang)
    if (boom) sound.boom(boom)
    if (grate[0]) sound.grate(grate[0] * force, grate[1])

    // A blow on one side tips and pushes the picture to the other.
    const side = Math.abs(right) > .3 ? Math.sign(right) : contact.seed % 2 ? 1 : -1, flank = Math.abs(normalRight)
    camera.direct({ ...beat, roll: beat.roll && beat.roll * side, slide: beat.push && -.8 * side * flank * beat.push, push: beat.push && beat.push * (1 - .6 * flank) }, force)

    // Dust that rises over the bonnet has to travel with the car, or it passes the camera before it shows.
    const lift = 1.2 + 2.6 * Math.min(1, closing / 30)
    // The body of the car hides a blow on either end, so most of that dust squirts out to both sides.
    const squirt = Math.abs(normalAhead) * (tier === 'tap' ? 3 : 6 + 1.6 * Math.min(1, closing / 25)), size = tier === 'tap' ? .5 : 1
    for (let i = 0; i < puffs * force; i++) {
      const fan = (i % 2 ? 1 : -1) * squirt * (.25 + .85 * random()) - right * Math.abs(normalAhead)
      dust(x, y, z, 1, .72 * drive.vx + outX - fan * sin, .72 * drive.vz + outZ + fan * cos, lift, .7, false, size)
    }
    rubble('graniteChip', Math.floor(chips * force), x, y, z, drive.vx + 2 * outX, drive.vz + 2 * outZ, 1.6 * lift, 1.8)
    // A slow scrape throws few sparks, so each has to show.
    const glint = tier === 'scrape' ? .055 : .035
    // Sparks leave along the bodywork. From a blow on either end they shoot out past both flanks, where the car does not hide them.
    for (let i = 0; i < Math.round(sparks * force); i++) {
      const fan = (i % 2 ? 1 : -1) * Math.abs(normalAhead) * (3 + 5 * random()), fly = tier === 'scrape' ? 1.5 : 5
      particles.emit({
        x, y, z, vx: .8 * drive.vx + spread(fly) - fan * sin, vy: 1 + 4 * random(), vz: .8 * drive.vz + spread(fly) + fan * cos,
        shape: 1, glow: 1, r: 1, g: .72, b: .35, alpha: 1, size: glint, grow: glint, life: .25 + .4 * random(), drag: .6, lift: -9.8,
      })
    }
  }

  // The pit throws up soil and broken paving where the stone stood.
  function erupt(drive: Drive, { closing }: Contact, x: number, y: number, z: number) {
    const force = Math.min(1, closing / 35)
    dust(x, y + .1, z, 12 + Math.round(14 * force), .22 * drive.vx, .22 * drive.vz, 1.6 + 1.6 * force, 1.3, true, 1.2)
    rubble('pavingShard', 3 + Math.round(4 * force), x, y + .15, z, .35 * drive.vx, .35 * drive.vz, 3 + 3 * force, 2)
    rubble('clod', 5 + Math.round(6 * force), x, y + .1, z, .3 * drive.vx, .3 * drive.vz, 3 + 3 * force, 2.2)
  }

  // A stone coming down. How loud and how hard depends on its fall and on how far it is.
  function land(drive: Drive, body: Loose) {
    const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14), force = Math.min(1, body.thud / 9)
    sound.thud(Math.min(1, 1.6 * force * near))
    sound.knock(.9 * force * near)
    if (force * near > .12) camera.direct({ shake: .9 * force * near + .15 })
    dust(body.x, body.y - body.radius, body.z, 4 + Math.round(12 * force), .35 * body.vx, .35 * body.vz, .8 + 1.4 * force, 1 + force, false, .8 + .4 * force)
    if (force > .3) rubble('graniteChip', Math.round(5 * force), body.x, body.y, body.z, .5 * body.vx, .5 * body.vz, 2 + 2 * force, 1.4)
  }

  // Granite against granite.
  function clack(drive: Drive, body: Loose) {
    const near = 1 / (1 + Math.hypot(body.x - drive.point[0], body.z - drive.point[1]) / 14), force = Math.min(1, body.clout / 10)
    sound.knock((.25 + .7 * force) * near)
    dust(body.x, body.y, body.z, 2 + Math.round(8 * force), .3 * body.vx, .3 * body.vz, .8 + force, .8, false, .7)
    rubble('graniteChip', Math.round(5 * force), body.x, body.y, body.z, .5 * body.vx, .5 * body.vz, 2, 1.6)
  }

  function streak(drive: Drive, { obstacle, normalAhead, normalRight, normalUp }: Contact) {
    const model = models.get(obstacle)
    if (!model || streaks.filter(({ parent }) => parent === model).length >= streaksPerModel) return
    // From the stone towards the car, as the stone sees it.
    toWay(drive, normalRight, normalUp, -normalAhead, way)
    own.set(-way.x, -way.y, -way.z).applyQuaternion(step.copy(model.quaternion).invert())
    const mesh = new THREE.Mesh(smear, carPaint)
    mesh.rotation.y = Math.atan2(own.x, own.z)
    model.add(mesh)
    streaks.push(mesh)
  }

  function show(drive: Drive, contact: Contact) {
    burst(drive, contact)
    if (contact.tier === 'tap') return
    streak(drive, contact)
    const { ahead, right, sliding } = contact
    // One tick is too short to see how far the stone slid, so a glancing blow leaves a line that grows with its speed.
    car.scratch(contact.aloft ? grazeOf(contact) : scratchOf(contact, ahead, right, ahead, right, Math.min(1.1, .035 * sliding)))
    lineAhead = ahead
    lineRight = right
    const id = contact.obstacle, outcome = outcomeOf(contact)
    if (outcome === 'lean') {
      const entry = take(id), leaning = drive.leaning.find(bent => bent.id === id)
      if (!entry || !leaning) return
      axis.set(Math.sin(leaning.heading), 0, -Math.cos(leaning.heading))
      entry.target = new THREE.Quaternion().setFromAxisAngle(axis, -leaning.angle).multiply(entry.quaternion)
      entry.turn.copy(entry.model.quaternion)
      entry.age = 0
      scars.mark('crack', entry.position.x, entry.position.z, leaning.heading)
    } else if (outcome === 'tear' || outcome === 'launch' || outcome === 'overhead') {
      const body = drive.loose.find(loose => loose.id === id), entry = take(id, body?.half)
      if (!entry || !body) return
      entry.target = undefined
      entry.turn.copy(entry.model.quaternion)
      // The shadows of the map are drawn once. A piece in flight has a soft spot instead, and it gets a new one where it stops.
      cast(entry.model, false)
      erupt(drive, contact, entry.position.x, entry.position.y, entry.position.z)
      const flight = flights[outcome]
      if (flight) camera.direct(flight)
      scars.mark('hole', entry.position.x, entry.position.z, Math.atan2(body.vz, body.vx), 1 + .25 * Math.min(1, contact.closing / 40))
    }
  }

  // The road takes the paint off whatever lies on it: a patch for each blow, and one more for every bit of the slide.
  function chafe(drive: Drive) {
    const { flight } = drive
    if (!flight.flying) {
      slams = flight.slams
      return
    }
    const struck = flight.slams !== slams && flight.slamY > .2
    slams = flight.slams
    rubbed += flight.rub / 120
    if (!struck && rubbed < .5) return
    const { x: downX, y: downY, z: downZ } = down(drive)
    const pace = struck ? flight.slam : flight.rub
    // The road passes the car the other way.
    toCar(drive, flight.x - drive.vx, flight.y, flight.z - drive.vz, way)
    const slideX = way.x, slideY = way.y - carCentre, slideZ = way.z
    const seed = (drive.seed + flight.launches * 31 + flight.slams) % 997
    const depth = Math.min(struck ? 1 : .62, struck ? .35 + .07 * pace : .3 + .02 * pace)
    if (downY > .8) {
      // On its roof the whole top lies on the road, and the lines run its full length.
      car.scratch(grazeAt(0, 1.46, .5, 0, 1, 0, slideX, slideY, slideZ, 1.1, .72, Math.min(.55, depth), seed))
      rubbed = 0
      return
    }
    const x = struck ? flight.slamX : flight.rubX, y = struck ? flight.slamY : flight.rubY, z = struck ? flight.slamZ : flight.rubZ
    // An edge marks each panel that meets at it and that looks at the road.
    if (downY > .3) car.scratch(grazeAt(x, y, z, 0, 1, 0, slideX, slideY, slideZ, .45, .2, depth, seed))
    if (Math.abs(downX) > .35) car.scratch(grazeAt(Math.sign(downX) * .88, Math.min(y, .62), z, Math.sign(downX), 0, 0, slideX, slideY, slideZ, .5, .3, depth, seed))
    if (Math.abs(downZ) > .4) car.scratch(grazeAt(x, Math.min(y, .6), Math.sign(downZ) * 2, 0, 0, Math.sign(downZ), slideX, slideY, slideZ, .4, .25, depth, seed))
    rubbed = 0
  }

  // The way down as the car sees it.
  function down(drive: Drive) {
    const { x, y, z } = drive.flight
    toCar(drive, x, y - 1, z, place)
    place.y -= carCentre
    return place
  }

  function fly(entry: Moved, body: Loose, seconds: number, fraction: number) {
    const { model, turn, half } = entry
    const drawn = model.children[0]?.castShadow
    if (body.resting && drawn) return
    if (drawn) cast(model, false)
    const pace = Math.hypot(body.vx, body.vz)
    // End over end about the level line across its way.
    if (pace > .05) axis.set(body.vz / pace, 0, -body.vx / pace)
    if (body.rolling) {
      // Lie down across the way and roll.
      own.copy(up).applyQuaternion(turn)
      if (own.dot(axis) < 0) axis.negate()
      step.setFromUnitVectors(own, axis)
      turn.premultiply(step.slerp(identity, Math.exp(-seconds / .07)))
      const forward = axis.x * body.vz - axis.z * body.vx > 0 ? 1 : -1
      turn.premultiply(step.setFromAxisAngle(axis, forward * pace / body.radius * seconds))
    } else turn.premultiply(step.setFromAxisAngle(axis, body.spin * seconds))
    turn.normalize()
    model.quaternion.copy(turn)
    centre.set(0, half, 0).applyQuaternion(turn)
    model.position.set(
      THREE.MathUtils.lerp(body.px, body.x, fraction), THREE.MathUtils.lerp(body.py, body.y, fraction), THREE.MathUtils.lerp(body.pz, body.z, fraction),
    ).sub(centre)
    own.copy(up).applyQuaternion(turn)
    if (body.resting && own.dot(axis) > .999) cast(model, true)
    else shadows.cast(centre.x + model.position.x, centre.y + model.position.y, centre.z + model.position.z, Math.atan2(own.z, own.x), body.radius + (half - body.radius) * Math.hypot(own.x, own.z), body.radius)
  }

  return {
    observe(drive: Drive) {
      idle = 0
      chafe(drive)
      if (drive.contactCount === seen) {
        // A lasting contact draws its line as it goes.
        const contact = drive.contacts[drive.contacts.length - 1]
        if (!contact || contact.tier === 'tap' || contact.aloft || Math.hypot(contact.toAhead - lineAhead, contact.toRight - lineRight) < .06) return
        car.scratch(scratchOf(contact, lineAhead, lineRight, contact.toAhead, contact.toRight))
        lineAhead = contact.toAhead
        lineRight = contact.toRight
        return
      }
      for (const contact of drive.contacts) if (contact.serial > seen) show(drive, contact)
      seen = drive.contactCount
    },
    render(drive: Drive, seconds: number, fraction: number) {
      // Bodywork that keeps rubbing along a stone keeps grating.
      idle += seconds
      const rubbing = idle < .05 && drive.touchAge < .05 && drive.contacts.length ? Math.min(1, drive.contacts[drive.contacts.length - 1].sliding / 12) : 0
      if (rubbing > .05 || grating) sound.grate(.8 * rubbing)
      grating = rubbing > .05
      if (!moved.size) return
      shadows.clear()
      for (const [, entry] of moved) {
        if (!entry.target) continue
        // It gives way, swings past its new place and settles.
        entry.age += seconds
        const reach = 1 - Math.exp(-entry.age / .05) * Math.cos(26 * entry.age)
        entry.model.quaternion.copy(entry.turn).slerp(entry.target, reach)
        if (entry.age < .6) continue
        entry.model.quaternion.copy(entry.target)
        entry.target = undefined
        refreshShadows()
      }
      for (const body of drive.loose) {
        const entry = moved.get(body.id)
        if (!entry) continue
        fly(entry, body, seconds, fraction)
        if (body.knocks > entry.knocks) clack(drive, body)
        entry.knocks = body.knocks
        if (body.bounces === entry.bounces) continue
        if (body.bounces > entry.bounces) land(drive, body)
        // What falls from high up cracks the road.
        if (body.bounces > entry.bounces && body.thud > 8) scars.mark('crack', body.x, body.z, Math.atan2(body.vz, body.vx), 1.5)
        entry.bounces = body.bounces
      }
    },
    // Put everything back in its place for the next drive.
    reset() {
      seen = slams = rubbed = 0
      if (grating) sound.grate(0)
      grating = false
      for (const { model, position, quaternion } of moved.values()) {
        model.position.copy(position)
        model.quaternion.copy(quaternion)
        cast(model, true)
      }
      moved.clear()
      shadows.clear()
      for (const mesh of streaks.splice(0)) mesh.removeFromParent()
      car.polish()
      scars.clear()
    },
    dispose() {
      smear.dispose()
      carPaint.dispose()
    },
  }
}

const identity = new THREE.Quaternion()
