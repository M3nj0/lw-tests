import * as THREE from 'three'
import { kinds, type Contact, type Kind, type Loose, type OutcomeId } from './collision.ts'
import type { Drive } from './course.ts'
import type { GroundScars } from './ground-scars.ts'

const up = new THREE.Vector3(0, 1, 0)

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

// Presentation only. It watches the drive for new contacts and shows what each did. It never writes the drive.
export function createCrashEffects({ models, scars, refreshShadows }: {
  models: ReadonlyMap<number, THREE.Object3D>  // of the obstacles, by id
  scars: Pick<GroundScars, 'mark' | 'clear'>
  refreshShadows(): void
}) {
  const moved = new Map<number, Moved>()
  const axis = new THREE.Vector3(), own = new THREE.Vector3(), step = new THREE.Quaternion(), centre = new THREE.Vector3()
  let seen = 0

  function take(id: number, half = .32) {
    let entry = moved.get(id)
    const model = models.get(id)
    if (entry || !model) return entry
    entry = { model, position: model.position.clone(), quaternion: model.quaternion.clone(), turn: model.quaternion.clone(), age: 0, half, bounces: 0 }
    moved.set(id, entry)
    return entry
  }

  function cast(model: THREE.Object3D, shadow: boolean) {
    for (const part of model.children) part.castShadow = shadow
    refreshShadows()
  }

  function show(drive: Drive, contact: Contact) {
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
      if (drive.contactCount === seen) return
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
      scars.clear()
    },
  }
}

const identity = new THREE.Quaternion()
