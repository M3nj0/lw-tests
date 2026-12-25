import * as THREE from 'three'
import type { LineOfSight } from './collision.ts'

export type Carrier = { x: number; z: number; heading: number; vx: number; vz: number }
export type Flight = {
  vx?: number; vy: number; vz?: number                          // world velocity at launch
  spin: readonly [number, number, number]                       // rad/s about the mesh's own axes
  radius: number                                                // height of its centre when it touches the road tumbling
  // The axis of the mesh that points up when it lies still, and half its thickness along it. Its own Y, if left out.
  flat?: { axis: readonly [number, number, number]; half: number }
  // Seconds for which it stays up and rolls on once it is down, like a wheel. Its axle is its own X.
  rolls?: number
  // Lands a set distance behind the car, in view of the camera, whatever the speed of the car does meanwhile.
  guide?: { back: number; side: number; carrier(): Carrier }
}
export type Bounce = (x: number, y: number, z: number, speed: number, heavy?: boolean) => void

// A piece in flight, as the outside sees it. Its values follow the piece.
export type Flying = { readonly mesh: THREE.Mesh; readonly at: THREE.Vector3; readonly velocity: THREE.Vector3; readonly landed: boolean }

type Prop = Flight & {
  mesh: THREE.Mesh
  centre: THREE.Vector3; half: number                           // of the mesh, in its own space
  at: THREE.Vector3; velocity: THREE.Vector3; turn: THREE.Quaternion
  floor: number; age: number; landed: boolean; from?: { ahead: number; right: number }; resting: boolean
}

const gravity = 9.81
const missing = -50

// Pieces of the car itself that fly off, bounce and stay on the road.
export function createProps(ground: (x: number, z: number) => number, limit = 4, sight?: LineOfSight) {
  const props: Prop[] = []
  const up = new THREE.Vector3(0, 1, 0), upright = [0, 1, 0] as const, own = new THREE.Vector3(), offset = new THREE.Vector3()
  const level = new THREE.Quaternion(), tumble = new THREE.Quaternion(), rates = new THREE.Euler()

  function step(prop: Prop, dt: number, onBounce?: Bounce) {
    const { at, velocity, turn, spin, guide } = prop
    prop.age += dt
    velocity.y -= gravity * dt
    at.y += velocity.y * dt
    if (guide && prop.from) {
      const { x, z, heading, vx, vz } = guide.carrier()
      const k = Math.min(1, prop.age * gravity / (2 * prop.vy))
      const ahead = THREE.MathUtils.lerp(prop.from.ahead, -guide.back, k), right = THREE.MathUtils.lerp(prop.from.right, guide.side, k)
      const dx = Math.cos(heading), dz = Math.sin(heading)
      at.x = x + dx * ahead - dz * right
      at.z = z + dz * ahead + dx * right
      velocity.x = .6 * vx
      velocity.z = .6 * vz
    } else {
      // A wall sends it back, a little askew.
      if (sight && Math.abs(velocity.x) + Math.abs(velocity.z) > .3 && sight(at.x, at.y, at.z, at.x + 2 * velocity.x * dt, at.y, at.z + 2 * velocity.z * dt) < 1) {
        const { x, z } = velocity
        velocity.x = -.35 * x + .12 * z
        velocity.z = -.35 * z - .12 * x
        onBounce?.(at.x, at.y, at.z, .5 * Math.hypot(x, z), true)
      }
      at.x += velocity.x * dt
      at.z += velocity.z * dt
    }
    const height = ground(at.x, at.z)
    if (Number.isFinite(height) && height !== missing) prop.floor = height
    if (!prop.resting) turn.multiply(tumble.setFromEuler(rates.set(spin[0] * dt, spin[1] * dt, spin[2] * dt)))
    if (prop.resting) {
      // Lie down on whichever face is closer.
      own.fromArray(prop.flat?.axis ?? upright).applyQuaternion(turn)
      level.setFromUnitVectors(own, offset.copy(up).multiplyScalar(own.y < 0 ? -1 : 1)).multiply(turn)
      turn.slerp(level, 1 - Math.exp(-dt / .1))
      const slide = Math.max(0, 1 - 4 * dt)
      velocity.set(velocity.x * slide, 0, velocity.z * slide)
      at.y += (prop.floor + prop.half + .01 - at.y) * (1 - Math.exp(-dt / .1))
      return
    }
    if (at.y > prop.floor + prop.radius) return
    at.y = prop.floor + prop.radius
    if (velocity.y >= 0) return
    if (prop.rolls && prop.age < prop.rolls && prop.landed) {
      const bounce = -velocity.y > 1.5
      if (bounce) onBounce?.(at.x, prop.floor + .05, at.z, -velocity.y, false)
      velocity.y *= bounce ? -.35 : 0
      velocity.x *= 1 - .3 * dt
      velocity.z *= 1 - .3 * dt
      prop.spin = [-Math.hypot(velocity.x, velocity.z) / prop.radius, 0, 0]
      return
    }
    const speed = -velocity.y
    prop.from = undefined
    prop.landed = true
    const kept = prop.rolls ? .92 : .7
    velocity.set(velocity.x * kept, .3 * speed, velocity.z * kept)
    prop.spin = [spin[0] * .6, spin[1] * .6, spin[2] * .6]
    if (speed > 1.2) onBounce?.(at.x, prop.floor + .05, at.z, speed, true)
    else prop.resting = true
  }

  return {
    launch(mesh: THREE.Mesh, scene: THREE.Object3D, flight: Flight): Flying {
      if (props.length >= limit) props.shift()
      scene.attach(mesh)
      mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox!
      const centre = box.getCenter(new THREE.Vector3())
      const at = centre.clone().applyQuaternion(mesh.quaternion).add(mesh.position)
      let from: Prop['from']
      if (flight.guide) {
        const { x, z, heading } = flight.guide.carrier()
        const dx = Math.cos(heading), dz = Math.sin(heading), ex = at.x - x, ez = at.z - z
        from = { ahead: ex * dx + ez * dz, right: ez * dx - ex * dz }
      }
      const prop: Prop = {
        ...flight, landed: false, mesh, centre, half: flight.flat?.half ?? (box.max.y - box.min.y) / 2, at, from, age: 0, resting: false, floor: -Infinity,
        velocity: new THREE.Vector3(flight.vx ?? 0, flight.vy, flight.vz ?? 0), turn: mesh.quaternion.clone(),
      }
      props.push(prop)
      return prop
    },
    update(seconds: number, onBounce?: Bounce) {
      const steps = Math.ceil(seconds * 60)
      for (const prop of props) {
        for (let i = 0; i < steps; i++) step(prop, seconds / steps, onBounce)
        prop.mesh.quaternion.copy(prop.turn)
        prop.mesh.position.copy(prop.at).sub(offset.copy(prop.centre).applyQuaternion(prop.turn))
      }
    },
    // Stops moving one piece, for whoever takes it over.
    release(mesh: THREE.Mesh) {
      const i = props.findIndex(prop => prop.mesh === mesh)
      if (i >= 0) props.splice(i, 1)
    },
    // Forgets the pieces. The car takes them back itself.
    clear() { props.length = 0 },
    get flying() { return props.filter(({ resting }) => !resting).length },
  }
}

export type Props = ReturnType<typeof createProps>
