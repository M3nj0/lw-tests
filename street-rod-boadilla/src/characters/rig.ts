import * as THREE from 'three'
import type { BuiltFigure } from './figure.ts'
import type { Figure } from './figure.ts'
import type { Point } from './loft.ts'

// Moves a figure that does more than stand: one that sits, flies, tumbles, crawls and runs. It turns the joints from numbers in a buffer,
// bends an arm or a leg to a place in the world, and says how far the body is off the ground. Nothing here allocates after it is built.

export type Turns = Record<string, Point>             // degrees, with the signs of pose.ts
export type Baked = Float32Array                      // radians, three for each joint of the figure
export type LimbName = 'armL' | 'armR' | 'legL' | 'legR'

type Limb = { upper: THREE.Bone; lower: THREE.Bone; end: THREE.Bone; long: number; short: number; bends: 1 | -1 }
export type Touch = { joint: string; at: Point; radius: number }  // a place of the body, drawn upright, that must stay out of the ground

const radians = Math.PI / 180

export function bakePoses<Name extends string>(figure: Figure, poses: Record<Name, Turns>): Record<Name, Baked> {
  const names = Object.keys(figure.joints)
  return Object.fromEntries(Object.entries<Turns>(poses).map(([name, turns]) => {
    const baked = new Float32Array(names.length * 3)
    for (const [joint, turn] of Object.entries(turns)) {
      const index = names.indexOf(joint)
      if (index < 0) throw new Error(`${figure.name} has no joint called ${joint}.`)
      turn.forEach((angle, i) => { baked[3 * index + i] = angle * radians })
    }
    return [name, baked]
  })) as Record<Name, Baked>
}

export function createRig(plan: Figure, figure: BuiltFigure, touches: readonly Touch[]) {
  const names = Object.keys(plan.joints), { bones, group } = figure, turns = new Float32Array(names.length * 3)
  const list = names.map(name => bones[name])
  const indexOf = Object.fromEntries(names.map((name, i) => [name, 3 * i])) as Record<string, number>
  // The figure hangs from its hips, so that it can turn about them.
  const hips = plan.joints.hips.at
  group.children[0].position.set(-hips[0], -hips[1], -hips[2]).multiplyScalar(figure.scale)
  const limb = (upper: string, lower: string, end: string, bends: 1 | -1): Limb => ({
    upper: bones[upper], lower: bones[lower], end: bones[end], bends, long: bones[lower].position.length(), short: bones[end].position.length(),
  })
  const limbs: Record<LimbName, Limb> = {
    armL: limb('upperArmL', 'foreArmL', 'handL', -1), armR: limb('upperArmR', 'foreArmR', 'handR', -1),
    legL: limb('thighL', 'shinL', 'footL', 1), legR: limb('thighR', 'shinR', 'footR', 1),
  }
  // Places of the body, relative to their joints.
  const local = (joint: string, [x, y, z]: Point) => {
    const [a, b, c] = plan.joints[joint].at
    return new THREE.Vector3(x - a, y - b, z - c)
  }
  const spots = touches.map(({ joint, at, radius }) => ({ bone: bones[joint], at: local(joint, at), radius: radius * figure.scale }))
  const from = new THREE.Vector3(), way = new THREE.Vector3(), side = new THREE.Vector3(), upperWay = new THREE.Vector3(), lowerWay = new THREE.Vector3()
  const axisX = new THREE.Vector3(), axisY = new THREE.Vector3(), axisZ = new THREE.Vector3(), basis = new THREE.Matrix4()
  const parent = new THREE.Quaternion(), above = new THREE.Quaternion(), below = new THREE.Quaternion(), size = new THREE.Vector3(), place = new THREE.Vector3()

  // The turn of a bone that hangs along `down`, with its hinge along `axisX`.
  function hang(down: THREE.Vector3, out: THREE.Quaternion) {
    axisY.copy(down).negate()
    axisZ.crossVectors(axisX, axisY)
    return out.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ))
  }

  const rig = {
    turns, bones, limbs,
    // Go to a pose, or a part of the way.
    pose(to: Baked, share = 1) {
      if (share >= 1) turns.set(to)
      else for (let i = 0; i < turns.length; i++) turns[i] += (to[i] - turns[i]) * share
    },
    keep(out: Baked) { out.set(turns) },
    // Radians on top of the pose.
    turn(joint: string, x: number, y = 0, z = 0) {
      const i = indexOf[joint]
      turns[i] += x
      turns[i + 1] += y
      turns[i + 2] += z
    },
    // Write the turns to the joints. Call it once per frame, before anything that needs their places.
    write() {
      for (let i = 0; i < list.length; i++) list[i].rotation.set(turns[3 * i], turns[3 * i + 1], turns[3 * i + 2])
      group.updateWorldMatrix(true, true)
    },
    // A place of the body in the world.
    spot(joint: string, x: number, y: number, z: number, out: THREE.Vector3) {
      const [a, b, c] = plan.joints[joint].at
      return bones[joint].localToWorld(out.set(x - a, y - b, z - c))
    },
    // Bend a limb so that its wrist or ankle gets to a place. The knee or the elbow points along `pole`. `share` goes from the pose to it.
    reach(name: LimbName, target: THREE.Vector3, pole: THREE.Vector3, share = 1) {
      if (share <= 0) return
      const { upper, lower, end, long, short, bends } = limbs[name]
      upper.getWorldPosition(from)
      const scale = group.children[0].getWorldScale(size).x, a = long * scale, b = short * scale
      way.copy(target).sub(from)
      const far = THREE.MathUtils.clamp(way.length(), Math.abs(a - b) + .001, .998 * (a + b))
      way.normalize()
      // The joint in the middle leaves the straight line on the side of the pole.
      side.copy(pole).addScaledVector(way, -pole.dot(way))
      if (side.lengthSq() < 1e-6) side.set(0, 0, 1).addScaledVector(way, -way.z)
      side.normalize()
      const cos = THREE.MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1), sin = Math.sqrt(1 - cos * cos)
      upperWay.copy(way).multiplyScalar(cos).addScaledVector(side, sin)
      lowerWay.copy(way).multiplyScalar(far).addScaledVector(upperWay, -a).normalize()
      axisX.crossVectors(side, way).multiplyScalar(bends)
      hang(upperWay, above)
      hang(lowerWay, below)
      below.premultiply(parent.copy(above).invert())
      upper.parent!.getWorldQuaternion(parent)
      above.premultiply(parent.invert())
      if (share >= 1) {
        upper.quaternion.copy(above)
        lower.quaternion.copy(below)
      } else {
        upper.quaternion.slerp(above, share)
        lower.quaternion.slerp(below, share)
      }
      upper.updateMatrixWorld(true)
      return end
    },
    // Turn a hand, a foot or the head to an attitude in the world.
    face(joint: string, attitude: THREE.Quaternion, share = 1) {
      const bone = bones[joint]
      bone.parent!.getWorldQuaternion(parent).invert().multiply(attitude)
      bone.quaternion.slerp(parent, share)
      bone.updateMatrixWorld(true)
    },
    // Metres between the lowest place of the body and the ground under it, negative when it is in the ground.
    clearance(ground: (x: number, z: number) => number, otherwise: number) {
      let least = Infinity
      for (const { bone, at, radius } of spots) {
        bone.localToWorld(place.copy(at))
        const floor = ground(place.x, place.z)
        least = Math.min(least, place.y - radius * group.scale.x - (Number.isFinite(floor) ? floor : otherwise))
      }
      return least
    },
  }
  return rig
}
export type Rig = ReturnType<typeof createRig>
