import { Box3, Group, Matrix4, Ray, Raycaster, Vector2, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { createRallyCar } from '../rally-car.ts'
import { createMini } from '../mini.ts'
import { createTorino } from '../torino.ts'
import type { TrackPoint } from '../track.ts'
import type { CarModel } from './car-physics.ts'
import { createDrivingCar } from './vehicle.ts'

type Space = { model: CarModel; name: string; point: TrackPoint }
export type GaragePlan = { forward: TrackPoint; bays: Space[] }
export type Bay = Space & { parked: Group; vehicle: ReturnType<typeof createDrivingCar> }

export const carFactories = { hatch: createRallyCar, torino: createTorino, mini: createMini }

export function createGarage(plan: GaragePlan, ground: (x: number, z: number) => number, scene: Scene) {
  const [dx, dz] = plan.forward
  const length = Math.hypot(dx, dz)
  if (!length || !plan.bays.length) throw Error('A garage needs a direction and at least one car.')
  const forward: TrackPoint = [dx / length, dz / length]
  const bays: Bay[] = plan.bays.map(space => {
    const vehicle = createDrivingCar(ground, ground, carFactories[space.model](true))
    vehicle.move(space.point, forward, 0, 0)
    scene.add(vehicle.group)
    // Keep an independent transform for the return path while the actual car is racing.
    const parked = new Group().copy(vehicle.group, false)
    parked.updateMatrixWorld()
    return { ...space, parked, vehicle }
  })

  let selected = bays[0]
  // Effects keep a single reference. Only rebind it between runs, after clearing debris.
  const car = { ...selected.vehicle }
  return {
    bays, car,
    get selected() { return selected },
    choose(bay: Bay) {
      selected = bay
      Object.assign(car, bay.vehicle)
    },
    park() {
      car.restore()
      car.mendWheels()
      car.move(selected.point, forward, 0, 0)
      car.group.visible = true
    },
    dispose() {
      for (const bay of bays) bay.vehicle.dispose()
    },
  }
}

// A front three-quarter view from the street. Slide toward the pointed-at bay
// while keeping the neighbouring cars in frame so the mouse can switch back.
export function garageView(bays: Bay[], focus: Bay | undefined, aspect: number) {
  const target = new Vector3()
  for (const bay of bays) target.add(bay.parked.position)
  target.multiplyScalar(1 / bays.length)
  const nose = new Vector3(0, 0, -1).applyQuaternion(bays[0].parked.quaternion).setY(0).normalize()
  const across = new Vector3(-nose.z, 0, nose.x)
  const side = focus ? new Vector3().subVectors(focus.parked.position, target).dot(across) : 0
  if (focus) target.lerp(focus.parked.position, .21)
  target.y += .78
  const angle = Math.atan2(nose.z, nose.x) + .235 + Math.atan2(side, 24)
  const centre = target.dot(across)
  const span = Math.max(...bays.map(bay => Math.abs(bay.parked.position.dot(across) - centre) + bay.parked.scale.x))
  const radius = Math.max(focus ? 7.2 : 8, 2.35 + span * 1.94 / aspect)
  const eye = target.clone().add(new Vector3(Math.cos(angle) * radius, (focus ? 1.1 : 1.52) + .06 * radius, Math.sin(angle) * radius))
  return { eye, target }
}

// Intersect the actual orientation of each car, without counting shadows, the
// ground between spaces or the empty area above the bonnet as a click.
function profile(length: number, roof: number, rear: number) {
  return [
    new Box3(new Vector3(-.92, .08, -length), new Vector3(.92, .98, length)),
    new Box3(new Vector3(-.81, .96, -.95), new Vector3(.81, roof, rear)),
  ]
}
const profiles = { hatch: profile(2.13, 1.51, 1.48), torino: profile(2.22, 1.48, 1.48), mini: profile(1.93, 1.6, 1.69) }
export function pickBay(bays: Bay[], camera: PerspectiveCamera, x: number, y: number) {
  const pointer = new Raycaster()
  pointer.setFromCamera(new Vector2(x, y), camera)
  const inverse = new Matrix4(), ray = new Ray(), hit = new Vector3()
  let closest = Infinity, picked: Bay | undefined
  for (const bay of bays) {
    ray.copy(pointer.ray).applyMatrix4(inverse.copy(bay.parked.matrixWorld).invert())
    for (const shape of profiles[bay.model]) {
      if (!ray.intersectBox(shape, hit)) continue
      const distance = pointer.ray.origin.distanceToSquared(hit.applyMatrix4(bay.parked.matrixWorld))
      if (distance < closest) {
        closest = distance
        picked = bay
      }
    }
  }
  return picked
}
