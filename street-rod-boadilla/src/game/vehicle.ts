import * as THREE from 'three'
import type { Crush } from '../car-bodywork.ts'
import { createRallyCar, type Graze, type Scratch, type SootArea } from '../rally-car.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { looseRegistrationMaterial } from '../car-registration.ts'
import type { TrackPoint } from '../track.ts'
import { angleBetween } from './chase.ts'
import type { Drive } from './course.ts'
import { centre } from './chassis.ts'
import type { Panel } from './loose-parts.ts'
import { foldedDrop, foldedReach } from './dynamics.ts'

type Ground = (x: number, z: number) => number

const angles = new THREE.Euler()
// The hatch faces local -Z. Positive pitch raises its nose, positive roll its right side.
function turnOf({ flight, heading, pitch, roll }: Drive, out: THREE.Quaternion) {
  if (flight?.flying) return out.set(flight.qx, flight.qy, flight.qz, flight.qw)
  return out.setFromEuler(angles.set(pitch, -Math.PI / 2 - heading, roll, 'YXZ'))
}

export function capturePose(drive: Drive) {
  const { point, bodyY, pitch, roll, heading, steering, wheels } = drive
  return {
    x: point[0], z: point[1], bodyY, pitch, roll, heading, steering, shudder: drive.shudder, frontDrop: drive.frontDrop ?? 0,
    wheels: wheels.map(({ offset, spin }) => ({ offset, spin })),
    // Off its wheels the car can point anywhere, which three angles cannot follow without a jump.
    flying: drive.flight?.flying ?? false, turn: turnOf(drive, new THREE.Quaternion()),
  }
}

export function placeCar(car: ReturnType<typeof createRallyCar>, tyreRadius: number, ground: Ground, point: TrackPoint, forward: TrackPoint) {
  const [x, z] = point
  const [dx, dz] = forward
  const back = new THREE.Vector3(-dx, 0, -dz)
  const right = new THREE.Vector3(-dz, 0, dx)
  const { group, wheels } = car
  const base = 1.22 * group.scale.z, track = .754 * group.scale.x
  back.y = (ground(x + back.x * base, z + back.z * base) - ground(x - back.x * base, z - back.z * base)) / (2 * base)
  right.y = (ground(x + right.x * track, z + right.z * track) - ground(x - right.x * track, z - right.z * track)) / (2 * track)
  group.position.set(x, ground(x, z), z)
  group.up.crossVectors(back, right).normalize()
  group.lookAt(back.add(group.position))
  group.updateMatrixWorld(true)
  const mount = new THREE.Vector3()
  for (const { pivot } of wheels) {
    mount.copy(pivot.position).setY(0).applyMatrix4(group.matrixWorld)
    pivot.position.y = tyreRadius + (ground(mount.x, mount.z) - mount.y) / (group.up.y * group.scale.y)
  }
}

export function createDrivingCar(ground: Ground, shadowGround: Ground, car = createRallyCar(true)) {
  const tyreRadius = car.wheels[0].pivot.position.y
  const scale = car.group.scale.x, hanger = car.parts.exhausts.position.clone()
  const visual = new THREE.Vector3(), simulated = new THREE.Vector3()
  const geometry = new THREE.PlaneGeometry(2.35, 4.55, 6, 8).rotateX(-Math.PI / 2)
  const positions = geometry.attributes.position
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 4), 4)
  for (let i = 0; i < positions.count; i++) {
    const edge = Math.max(Math.abs(positions.getX(i)) / 1.175, Math.abs(positions.getZ(i)) / 2.275)
    colors.setXYZW(i, 0, 0, 0, Math.min(.51, (1 - edge) * 1.6))
  }
  geometry.setAttribute('color', colors)
  const shadow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
  car.group.add(shadow)
  const shadowPoint = new THREE.Vector3(), now = new THREE.Quaternion(), across = new THREE.Vector3()
  const outline = Float32Array.from(positions.array), inverse = new THREE.Matrix4(), along = new THREE.Vector3(), upward = new THREE.Vector3()
  let departureSpin = 0

  // The shadow of a car that hangs at any angle: the outline of its box on the ground, softer the higher it is.
  function castShadow() {
    const { matrixWorld, quaternion } = car.group
    const middle = shadowPoint.set(0, centre + .2, 0).applyMatrix4(matrixWorld), mx = middle.x, my = middle.y, mz = middle.z
    const surface = shadowGround(mx, mz)
    shadow.visible = Number.isFinite(surface)
    if (!shadow.visible) return
    along.set(0, 0, -1).applyQuaternion(quaternion)
    upward.set(0, 1, 0).applyQuaternion(quaternion)
    // Standing on its nose, the car shows its roof to the sun.
    const lying = Math.hypot(along.x, along.z)
    const flat = lying > .1 ? along : upward, long = Math.hypot(flat.x, flat.z) || 1, dx = flat.x / long, dz = flat.z / long
    across.set(1, 0, 0).applyQuaternion(quaternion)
    const reach = (x: number, z: number) => 2.05 * Math.abs(along.x * x + along.z * z) + .66 * Math.abs(upward.x * x + upward.z * z) + .91 * Math.abs(across.x * x + across.z * z)
    const height = Math.max(0, my - surface - centre * scale), blur = (1.12 + .1 * height) * scale
    const length = reach(dx, dz) * blur / 2.275, width = reach(-dz, dx) * blur / 1.175
    shadow.material.opacity = 1 / (1 + height * .8)
    inverse.copy(matrixWorld).invert()
    for (let i = 0; i < positions.count; i++) {
      const a = -outline[3 * i + 2] * length, b = outline[3 * i] * width, x = mx + a * dx - b * dz, z = mz + a * dz + b * dx
      const floor = shadowGround(x, z)
      shadowPoint.set(x, (Number.isFinite(floor) ? floor : surface) + .02, z).applyMatrix4(inverse)
      positions.setXYZ(i, shadowPoint.x, shadowPoint.y, shadowPoint.z)
    }
    warped = true
    positions.needsUpdate = true
    geometry.computeBoundingSphere()
  }

  let warped = false
  function updateShadow() {
    if (warped) positions.array.set(outline)
    warped = false
    const { x, y, z } = car.group.position
    const surface = shadowGround(x, z)
    shadow.visible = Number.isFinite(surface)
    if (!shadow.visible) return
    shadow.material.opacity = 1 / (1 + Math.max(0, y - surface) * 1.8)
    for (let i = 0; i < positions.count; i++) {
      shadowPoint.set(positions.getX(i), 0, positions.getZ(i)).applyMatrix4(car.group.matrixWorld)
      const sample = shadowGround(shadowPoint.x, shadowPoint.z)
      const height = Number.isFinite(sample) ? sample : surface
      positions.setY(i, (height - shadowPoint.y + .012) / (Math.max(.25, car.group.up.y) * scale))
    }
    positions.needsUpdate = true
    geometry.computeBoundingSphere()
  }

  function setExhaustHeat(level: number) {
    car.parts.exhausts.material.emissive.setRGB(1, .22, .04).multiplyScalar(car.parts.exhausts.visible ? 1.6 * level : 0)
  }

  // Where every part belongs. Failures can blow some of them off.
  const order = [...car.group.children]
  const homes = Object.values(car.parts).map(part => ({ part, position: part.position.clone(), rotation: part.rotation.clone(), scale: part.scale.clone() }))

  const tracks = car.wheels.map(({ pivot }) => pivot.position.x)

  // Fold the front wheels outward, from 0 upright to 1 lying out at 70 degrees.
  function splay(amount: number) {
    car.wheels.forEach(({ pivot }, i) => {
      if (pivot.position.z > 0) return
      const side = Math.sign(tracks[i])
      pivot.rotation.z = amount && side * 1.22 * amount
      pivot.position.x = tracks[i] + side * foldedReach * amount
    })
  }

  // Hand over a part that is about to fly off, or nothing if the car has already lost it.
  function detach(part: 'bonnet' | 'engine' | 'rearBumper' | 'exhausts') {
    const mesh = car.parts[part]
    if (mesh.parent !== car.group || !mesh.visible && part !== 'engine') return
    if (part === 'exhausts') car.silencer.visible = true
    else if (part !== 'rearBumper') car.parts.engine.visible = true
    return mesh
  }

  // Radians that the pipes hang down from their front hanger. At .43 the tips almost touch the road.
  // An exhaust that has left the car keeps its own turn.
  function setExhaustDrop(angle: number) {
    if (car.parts.exhausts.parent === car.group) car.parts.exhausts.rotation.x = angle
  }

  // Repainting takes a pass over every vertex, so do it only on a change.
  // Soot at both ends adds up. Only 'none' cleans it.
  let soot: SootArea = 'none'
  function setSoot(added: SootArea) {
    const area = added === 'none' || soot === 'none' || added === soot ? added : 'all'
    if (area === soot) return
    soot = area
    car.setSoot(area)
  }

  // Scratches outlast a repair of the engine. Only polish() takes them off.
  function scratch(mark: Scratch | Graze) {
    // A bumper lying on the road is no longer part of the car.
    const attached = (mesh: THREE.Object3D) => mesh.parent === car.group
    return 'wayX' in mark ? car.graze(mark, attached) : car.scratch(mark, attached)
  }

  // Put the engine that comes back on the roof, askew.
  const roof = [.12, 1.62, .35] as const
  function carryEngine(mesh: THREE.Mesh) {
    car.group.add(mesh)
    mesh.scale.copy(homes.find(home => home.part === car.parts.engine)!.scale)
    mesh.rotation.set(.12, .5, 1.45)
    mesh.geometry.computeBoundingBox()
    const centre = mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyEuler(mesh.rotation)
    mesh.position.fromArray(roof).sub(centre)
  }

  // The pipes go in with the tail.
  let tail = 0
  function crush(crushed: Crush) {
    car.crush(crushed)
    tail = crushed.tailCrush
    tuckPipes()
  }
  function tuckPipes() {
    if (car.parts.exhausts.parent === car.group) car.parts.exhausts.position.z = hanger.z - .85 * tail
  }
  function beat() {
    car.beat()
    tail = 0
    tuckPipes()
  }

  // The parts that a blow tears off. The mesh of the car hides, and a copy of it flies away.
  const shell = order[0] as THREE.Mesh
  function copyPiece(name: Piece | Panel) {
    if (name in car.parts) {
      const part = car.parts[name as Panel]
      if (name === 'exhausts') car.silencer.visible = true
      const copy = part.clone()
      car.silencer.visible = false
      part.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
      return copy
    }
    const { start, count } = car.ranges[pieceIndex[name as Piece]], geometry = new THREE.BufferGeometry()
    const attributes = name === 'plate' ? ['position', 'normal', 'color', 'tag'] : ['position', 'normal', 'color']
    for (const attribute of attributes) {
      geometry.setAttribute(attribute, new THREE.BufferAttribute((shell.geometry.attributes[attribute].array as Float32Array).slice(3 * start, 3 * (start + count)), 3))
    }
    const paint = car.parts.bonnet.material
    const copy = new THREE.Mesh(geometry, name === 'plate' ? looseRegistrationMaterial(car.group, paint) : paint)
    copy.userData.own = true
    return copy
  }
  // A wheel that has come off, on its own.
  function copyWheel(index: number) {
    const copy = new THREE.Mesh(car.wheels[index].axle.geometry, car.wheels[index].axle.material)
    car.wheels[index].axle.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
    copy.scale.setScalar(scale)
    return copy
  }
  // Bent wheels lean, and wobble as they turn.
  function limp({ harm: { limbs }, wheels, speed }: Drive) {
    car.wheels.forEach(({ pivot }, i) => {
      const { bent, lost } = limbs[i], front = pivot.position.z < 0
      const wobble = bent ? .06 * Math.sin(wheels[i].spin) * Math.min(1, speed / 3) : 0
      // Leaning to the right is a negative turn about the axis that points back.
      // A wheel that has folded out lies beside its arch.
      const out = lost ? 0 : Math.max(0, (Math.abs(bent) - .5) / .62)
      if (out || pivot.userData.out) pivot.position.x = tracks[i] + Math.sign(tracks[i]) * foldedReach * out
      pivot.userData.out = out
      pivot.rotation.z = (front ? pivot.rotation.z : 0) - (lost ? 0 : bent + wobble)
      pivot.rotation.y = (front ? pivot.rotation.y : 0) - (lost ? 0 : .45 * bent - wobble)
    })
  }
  // A wheel that is bent, flat or gone shakes the body as it turns. -1 to 1, more or less.
  function shakeOf({ harm: { limbs }, wheels, speed, flight }: Drive) {
    if (flight.flying) return 0
    let shake = 0
    limbs.forEach(({ bent, flat, rim, lost }, i) => {
      const { spin } = wheels[i]
      if (lost || rim) shake += .5 * Math.sin(1.7 * spin)
      else if (bent || flat) shake += .6 * Math.sin(spin)
    })
    return shake * Math.min(1, speed / 20)
  }
  function mendWheels() {
    car.wheels.forEach(({ pivot }, i) => {
      car.setWheel(i, 'whole')
      pivot.rotation.set(0, 0, 0)
    })
  }
  const swung = new THREE.Matrix4(), whole = new THREE.Vector3()
  function hang(panel: Panel, pose: THREE.Matrix4 | undefined) {
    const part = car.parts[panel], { position, rotation } = homes.find(home => home.part === part)!
    if (part.parent !== car.group) return
    part.position.copy(position)
    part.rotation.copy(rotation)
    if (pose) {
      part.updateMatrix()
      swung.multiplyMatrices(pose, part.matrix).decompose(part.position, part.quaternion, whole)
    }
    if (panel === 'bonnet') car.parts.engine.visible = pose !== undefined
    if (panel === 'exhausts') part.position.z -= .85 * tail
  }
  function hide(panel: Panel, hidden: boolean) {
    car.parts[panel].visible = !hidden
    if (panel === 'bonnet') car.parts.engine.visible = hidden
  }

  // Undo everything a failed engine did to the car.
  function restore() {
    if (homes.some(({ part }) => part.parent !== car.group)) for (const child of order) car.group.add(child)
    for (const { part, position, rotation, scale } of homes) {
      part.position.copy(position)
      part.rotation.copy(rotation)
      part.scale.copy(scale)
    }
    car.silencer.visible = false
    setExhaustHeat(0)
    car.setBonnet(0)
    setExhaustDrop(0)
    splay(0)
    setSoot('none')
    tuckPipes()
  }

  return {
    group: car.group, detach, setExhaustHeat, setExhaustDrop, setSoot, scratch, char: car.char, polish: car.polish, skin: car.skin!, pieceOf: (name: Piece) => pieceIndex[name], copyPiece, copyWheel, setWheel: car.setWheel, mendWheels, hang, hide, dent: car.dent, crush, beat, restore, carryEngine, setBonnet: car.setBonnet,
    takeOver(parked: THREE.Group) {
      restore()
      car.group.position.copy(parked.position)
      car.group.quaternion.copy(parked.quaternion)
      car.group.up.copy(parked.up)
      const parkedWheels = parked.children.filter(child => child instanceof THREE.Group)
      car.wheels.forEach(({ pivot, axle }, i) => {
        pivot.position.y = parkedWheels[i].position.y
        axle.rotation.x = 0
      })
      car.setSteering(0)
      car.group.updateMatrixWorld(true)
      updateShadow()
    },
    move(point: TrackPoint, forward: TrackPoint, travel: number, steering: number) {
      placeCar(car, tyreRadius, ground, point, forward)
      car.setSteering(steering)
      car.roll(travel)
      departureSpin = car.wheels[0].axle.rotation.x
      updateShadow()
    },
    render(previous: ReturnType<typeof capturePose>, drive: Drive, fraction: number, reducedMotion = false) {
      const blend = (from: number, to: number) => THREE.MathUtils.lerp(from, to, fraction)
      const heading = previous.heading + angleBetween(previous.heading, drive.heading) * fraction
      const { group, wheels } = car
      group.position.set(blend(previous.x, drive.point[0]), blend(previous.bodyY, drive.bodyY), blend(previous.z, drive.point[1]))
      const rock = reducedMotion ? 0 : .012 * blend(previous.shudder ?? 0, drive.shudder ?? 0) + (drive.harm?.lame ? .008 * shakeOf(drive) : 0)
      const aloft = previous.flying || drive.flight?.flying
      if (aloft) group.quaternion.slerpQuaternions(previous.turn, turnOf(drive, now), fraction)
      else group.rotation.set(blend(previous.pitch, drive.pitch) + rock, -Math.PI / 2 - heading, blend(previous.roll, drive.roll), 'YXZ')
      group.up.set(0, 1, 0).applyQuaternion(group.quaternion)
      car.setSteering(blend(previous.steering, drive.steering))
      splay(blend(previous.frontDrop ?? 0, drive.frontDrop ?? 0) / foldedDrop)
      if (drive.harm?.lame) limp(drive)
      wheels.forEach(({ pivot, axle }, i) => {
        const from = previous.wheels[i], to = drive.wheels[i]
        // The extra engine vibration moves only the sprung body.
        pivot.position.y = tyreRadius + blend(from.offset, to.offset) / scale + rock * pivot.position.z
        // The visible wheel can be on a different part of a slope than the suspension probe.
        // Move only the mesh, preserving the suspension travel and wheel slip in the simulation.
        if (scale !== 1 && !aloft && to.contact && group.up.y > .5) {
          simulated.set(pivot.position.x, 0, pivot.position.z).applyQuaternion(group.quaternion)
          visual.copy(simulated).multiplyScalar(scale).add(group.position)
          simulated.add(group.position)
          const delta = ground(visual.x, visual.z) - ground(simulated.x, simulated.z) - (visual.y - simulated.y)
          if (Number.isFinite(delta)) pivot.position.y += THREE.MathUtils.clamp(delta, -.14, .14) / (scale * group.up.y)
        }
        axle.rotation.x = departureSpin + blend(from.spin, to.spin) / scale
      })
      group.updateMatrixWorld(true)
      if (aloft) castShadow()
      else updateShadow()
      return heading
    },
    anchor(point: readonly [number, number, number], target: THREE.Vector3) {
      return car.group.localToWorld(target.fromArray(point))
    },
    outlets: car.outlets.map(() => new THREE.Vector3()),
    // World position of a tailpipe outlet and the unit vector pointing out of it.
    tailpipe(index: number, position: THREE.Vector3, backward: THREE.Vector3) {
      const { exhausts } = car.parts
      const [x, y, z] = car.outlets[index]
      if (exhausts.parent !== car.group || !exhausts.visible) {
        // Without the exhaust, the engine breathes out under the middle of the car.
        car.group.localToWorld(position.set(.4 * x, y + .03, z - .9))
        backward.set(0, 0, 1).transformDirection(car.group.matrixWorld)
        return
      }
      exhausts.localToWorld(position.set(x, y, z).sub(hanger))
      backward.set(0, 0, 1).transformDirection(exhausts.matrixWorld)
    },
    dispose() {
      restore()
      car.group.removeFromParent()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      car.group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return
        geometries.add(object.geometry)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
      })
      for (const shape of geometries) shape.dispose()
      for (const material of materials) material.dispose()
    },
  }
}

export function pullOut(from: THREE.Group, to: { point: TrackPoint; forward: TrackPoint }) {
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(from.quaternion)
  const start = new THREE.Vector2(from.position.x, from.position.z)
  const target = new THREE.Vector2(...to.point)
  const curve = new THREE.CubicBezierCurve(
    start,
    start.clone().add(new THREE.Vector2(nose.x, nose.z).normalize().multiplyScalar(3.2)),
    target.clone().addScaledVector(new THREE.Vector2(...to.forward), -2.25),
    target,
  )
  const total = curve.getLength()
  return {
    sample(progress: number) {
      const fraction = progress ** 2 * (3 - 2 * progress)
      const point = curve.getPointAt(fraction)
      const tangent = curve.getTangentAt(fraction)
      const ahead = curve.getTangentAt(Math.min(1, fraction + .13))
      const turn = Math.atan2(tangent.x * ahead.y - tangent.y * ahead.x, tangent.dot(ahead))
      return {
        point: [point.x, point.y] as TrackPoint,
        forward: [tangent.x, tangent.y] as TrackPoint,
        distance: total * fraction,
        steering: THREE.MathUtils.clamp(-turn * 1.65, -.59, .59) * Math.sin(Math.PI * progress),
      }
    },
  }
}
