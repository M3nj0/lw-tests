import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { kinds, type Contact, type CrashTier, type Kind, type Loose, type OutcomeId } from './collision.ts'
import type { Drive } from './course.ts'
import type { Scratch } from '../rally-car.ts'
import type { GroundScars } from './ground-scars.ts'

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
  bounces: number                         // seen so far
}

export function outcomeOf({ kind, outcome }: Contact): OutcomeId {
  return (kinds[kind] as Kind).outcomes.find(({ bit }) => bit === outcome)!.id
}

// How deep and how high up a contact marks the car. `slid` metres of the slide are still unknown when it begins.
const wounds: Record<CrashTier, { depth: number; height: number }> = {
  scrape: { depth: .62, height: .17 }, hit: { depth: .78, height: .3 }, crash: { depth: .95, height: .48 }, wreck: { depth: 1.1, height: .58 },
}

export function scratchOf(contact: Contact, ahead: number, right: number, toAhead: number, toRight: number, slid = 0): Scratch {
  const { normalAhead, normalRight, slideAhead, slideRight, tier, top, seed } = contact
  const { depth, height } = wounds[tier]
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

// Presentation only. It watches the drive for new contacts and shows what each did. It never writes the drive.
export function createCrashEffects({ models, scars, car, refreshShadows }: {
  models: ReadonlyMap<number, THREE.Object3D>  // of the obstacles, by id
  scars: Pick<GroundScars, 'mark' | 'clear'>
  car: { scratch(mark: Scratch): unknown; polish(): void }
  refreshShadows(): void
}) {
  const moved = new Map<number, Moved>()
  const axis = new THREE.Vector3(), own = new THREE.Vector3(), step = new THREE.Quaternion(), centre = new THREE.Vector3()
  const smear = smears(), carPaint = new THREE.MeshLambertMaterial({ color: 0x13899b, side: THREE.DoubleSide })
  const streaks: THREE.Mesh[] = []
  let seen = 0, lineAhead = 0, lineRight = 0

  function take(id: number, half = .32) {
    let entry = moved.get(id)
    const model = models.get(id)
    if (entry || !model) return entry
    entry = { model, position: model.position.clone(), quaternion: model.quaternion.clone(), turn: model.quaternion.clone(), age: 0, half, bounces: 0 }
    moved.set(id, entry)
    return entry
  }

  function cast(model: THREE.Object3D, shadow: boolean) {
    for (const part of model.children) if (!streaks.includes(part as THREE.Mesh)) part.castShadow = shadow
    refreshShadows()
  }

  function streak(drive: Drive, { obstacle, normalAhead, normalRight }: Contact) {
    const model = models.get(obstacle)
    if (!model || streaks.filter(({ parent }) => parent === model).length >= streaksPerModel) return
    // From the stone towards the car, as the stone sees it.
    const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading)
    own.set(normalRight * sin - normalAhead * cos, 0, -normalAhead * sin - normalRight * cos).applyQuaternion(step.copy(model.quaternion).invert())
    const mesh = new THREE.Mesh(smear, carPaint)
    mesh.rotation.y = Math.atan2(own.x, own.z)
    model.add(mesh)
    streaks.push(mesh)
  }

  function show(drive: Drive, contact: Contact) {
    streak(drive, contact)
    const { ahead, right, sliding } = contact
    // One tick is too short to see how far the stone slid, so a glancing blow leaves a line that grows with its speed.
    car.scratch(scratchOf(contact, ahead, right, ahead, right, Math.min(1.1, .035 * sliding)))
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
      // The shadows of the map are drawn once. A piece in flight has none, and it gets a new one where it stops.
      cast(entry.model, false)
      scars.mark('hole', entry.position.x, entry.position.z, Math.atan2(body.vz, body.vx), 1 + .25 * Math.min(1, contact.closing / 40))
    }
  }

  function fly(entry: Moved, body: Loose, seconds: number, fraction: number) {
    const { model, turn, half } = entry
    if (body.resting && model.children[0]?.castShadow) return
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
    if (body.resting && own.copy(up).applyQuaternion(turn).dot(axis) > .999) cast(model, true)
  }

  return {
    observe(drive: Drive) {
      if (drive.contactCount === seen) {
        // A lasting contact draws its line as it goes.
        const contact = drive.contacts[drive.contacts.length - 1]
        if (!contact || Math.hypot(contact.toAhead - lineAhead, contact.toRight - lineRight) < .06) return
        car.scratch(scratchOf(contact, lineAhead, lineRight, contact.toAhead, contact.toRight))
        lineAhead = contact.toAhead
        lineRight = contact.toRight
        return
      }
      for (const contact of drive.contacts) if (contact.serial > seen) show(drive, contact)
      seen = drive.contactCount
    },
    render(drive: Drive, seconds: number, fraction: number) {
      if (!moved.size) return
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
        if (body.bounces === entry.bounces) continue
        // What falls from high up cracks the road.
        if (body.bounces > entry.bounces && body.thud > 8) scars.mark('crack', body.x, body.z, Math.atan2(body.vz, body.vx), 1.5)
        entry.bounces = body.bounces
      }
    },
    // Put everything back in its place for the next drive.
    reset() {
      seen = 0
      for (const { model, position, quaternion } of moved.values()) {
        model.position.copy(position)
        model.quaternion.copy(quaternion)
        cast(model, true)
      }
      moved.clear()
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
