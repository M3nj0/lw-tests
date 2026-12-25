// The body of the driver outside the car: how he falls, rolls, lies, stands, walks and runs. Presentation only.
// It is no physics. A point flies or slides, the joints go from pose to pose, and nothing of him sinks into the ground.
import * as THREE from 'three'
import { driver } from '../characters/driver.ts'
import { driverPoses as poses, driverTouches } from '../characters/driver-poses.ts'
import type { BuiltFigure } from '../characters/figure.ts'
import { createRig, type Baked, type LimbName } from '../characters/rig.ts'
import { angleBetween } from './chase.ts'

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const missing = -50
export const fallGravity = 9.2

const names = ['footL', 'footR'] as const, arms = ['armL', 'armR'] as const
type Foot = { x: number; z: number; lift: number; pitch: number; yaw: number; step: number; fromX: number; fromZ: number; fromYaw: number }

// Metres that a cycle of two steps covers, the share of it that a foot spends on the ground, and how high it swings.
const gaits = { walk: { long: 1.62, stays: .6, lift: .1 }, run: { long: 3.1, stays: .36, lift: .34 } }
const stepSeconds = .26

export function createBody(figure: BuiltFigure, ground: (x: number, z: number) => number) {
  const rig = createRig(driver, figure, driverTouches), { group, bones, scale } = figure
  const base = new Float32Array(rig.turns.length), at = new THREE.Vector3(), velocity = new THREE.Vector3()
  const feet: Record<typeof names[number], Foot> = { footL: foot(), footR: foot() }
  const target = new THREE.Vector3(), pole = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(1, 0, 0), along = new THREE.Vector3(0, 0, 1)
  const turn = new THREE.Quaternion(), tilt = new THREE.Quaternion()
  const hipHeight = driver.joints.hips.at[1] * scale, thigh = (driver.joints.hips.at[1] - driver.joints.thighL.at[1]) * scale
  const ankle = driver.joints.footL.at[1] * scale, leg = (driver.joints.thighL.at[1] - driver.joints.footL.at[1]) * scale, apart = .13 * scale
  const holds: Record<'armL' | 'armR', { at: THREE.Vector3; share: number; wanted: number; back: number }> = {
    armL: { at: new THREE.Vector3(), share: 0, wanted: 0, back: 1 }, armR: { at: new THREE.Vector3(), share: 0, wanted: 0, back: 1 },
  }
  let floor = 0, walking = false

  function foot(): Foot { return { x: 0, z: 0, lift: 0, pitch: 0, yaw: 0, step: 1, fromX: 0, fromZ: 0, fromYaw: 0 } }

  const floorAt = (x: number, z: number) => {
    const height = ground(x, z)
    if (Number.isFinite(height) && height !== missing) return floor = height
    return floor
  }

  const body = {
    rig, figure, at, velocity, holds,
    yaw: 0, pitch: 0, roll: 0,            // where he faces, how far he has turned over ahead, and to his left side
    size: 1,
    planted: 0,                           // the share by which his feet carry him, 0 when he lies, sits or flies
    distance: 0,                          // metres walked, which move the legs
    hop: 0,                               // metres that he stands in the air
    hipHeight,
    grounded: false,                      // something of him touches the ground
    floorAt,

    // Take him over as he sits in the car.
    leaveSeat(scene: THREE.Object3D) {
      group.updateWorldMatrix(true, false)
      group.matrixWorld.decompose(at, turn, target)
      along.set(0, 0, 1).applyQuaternion(turn)
      body.yaw = Math.atan2(along.x, along.z)
      body.pitch = Math.asin(clamp(-along.y, -1, 1))
      // Whichever side of him is up.
      up.set(1, 0, 0).applyQuaternion(turn)
      body.roll = Math.atan2(up.y, across.set(0, 1, 0).applyQuaternion(turn).y)
      up.set(0, 1, 0)
      across.set(1, 0, 0)
      body.size = group.scale.x
      body.planted = body.distance = body.hop = 0
      body.grounded = walking = false
      floor = at.y - 1
      base.set(rig.turns)
      scene.add(group)
      for (const hold of Object.values(holds)) hold.share = hold.wanted = 0
    },

    // Go to a pose at a pace, in 1/s. Call it once per frame and before everything else.
    towards(pose: Baked, pace: number, seconds: number) {
      const share = 1 - Math.exp(-pace * seconds)
      for (let i = 0; i < base.length; i++) base[i] += (pose[i] - base[i]) * share
      rig.turns.set(base)
    },
    // A second pose over the first, by a share.
    mix(pose: Baked, share: number) { rig.pose(pose, share) },

    // Hold a hand to a place of his own body, drawn upright. `share` is how firmly.
    touch(name: 'armL' | 'armR', joint: string, x: number, y: number, z: number, share = 1, back = 1) {
      rig.spot(joint, x, y, z, holds[name].at)
      holds[name].wanted = share
      holds[name].back = back
    },
    // Or to a place in the world.
    grab(name: 'armL' | 'armR', where: THREE.Vector3, share = 1, back = 1) {
      holds[name].at.copy(where)
      holds[name].wanted = share
      holds[name].back = back
    },

    // Write the root and the joints, before anything asks for a place on him.
    pin(seconds: number) {
      body.size += (1 - body.size) * (1 - Math.exp(-4 * seconds))
      group.scale.setScalar(body.size)
      group.position.copy(at)
      group.quaternion.setFromAxisAngle(up, body.yaw).multiply(tilt.setFromAxisAngle(along.set(0, 0, 1), body.roll)).multiply(tilt.setFromAxisAngle(across, body.pitch))
      rig.write()
    },

    // Fly on for a moment, and come down on whatever is lowest. Returns the speed at which he strikes the ground, or 0.
    // `rolls`: he keeps to the ground, over its bumps and his own.
    fall(seconds: number, bounce = 0, rolls = false) {
      velocity.y -= fallGravity * seconds
      at.addScaledVector(velocity, seconds)
      body.pin(seconds)
      const clear = rig.clearance(ground, floorAt(at.x, at.z))
      body.grounded = clear <= .005
      if (clear > 0) {
        if (rolls && clear < 1.2) {
          at.y -= clear * (1 - Math.exp(-13 * seconds))
          velocity.y = Math.max(velocity.y, -1.5)
          group.position.copy(at)
          group.updateMatrixWorld(true)
        }
        return 0
      }
      at.y -= clear
      const hit = Math.max(0, -velocity.y)
      // One who takes off still has his feet on the ground.
      if (velocity.y <= 0) velocity.y = hit > 1.6 ? bounce * hit : 0
      group.position.copy(at)
      group.updateMatrixWorld(true)
      return hit
    },

    // Lie or crawl on the ground, on whatever is lowest.
    lie(seconds: number) {
      body.pin(seconds)
      at.y -= rig.clearance(ground, floorAt(at.x, at.z))
      velocity.set(0, 0, 0)
      group.position.copy(at)
      group.updateMatrixWorld(true)
    },
    // From his feet down on his seat.
    lower(seconds: number) {
      body.planted = Math.max(0, body.planted - seconds / .8)
      body.pin(seconds)
      const share = smooth(body.planted), sat = at.y - rig.clearance(ground, floorAt(at.x, at.z))
      at.y = Math.max(sat, at.y + (sat - at.y) * (1 - Math.exp(-(share ? 5 : 14) * seconds)))
      body.pin(seconds)
      if (share > 0) body.plant(share)
    },

    // His feet stay where they are and the body stands over them. `lower` sinks it. A foot that is too far away takes a step.
    stand(seconds: number, lower = 0, wide = 1) {
      const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw)
      if (!walking) for (const name of names) {
        const one = feet[name], other = feet[name === 'footL' ? 'footR' : 'footL'], side = (name === 'footL' ? 1 : -1) * apart * wide
        const x = at.x + side * cos, z = at.z - side * sin, off = angleBetween(one.yaw, body.yaw)
        if (one.step >= 1 && other.step >= 1 && (Math.hypot(one.x - x, one.z - z) > .13 || Math.abs(off) > .45)) Object.assign(one, { step: 0, fromX: one.x, fromZ: one.z, fromYaw: one.yaw })
        if (one.step >= 1) continue
        one.step = Math.min(1, one.step + seconds / stepSeconds)
        const share = smooth(one.step)
        one.x = one.fromX + (x - one.fromX) * share
        one.z = one.fromZ + (z - one.fromZ) * share
        one.yaw = one.fromYaw + angleBetween(one.fromYaw, body.yaw) * share
        one.lift = .07 * Math.sin(Math.PI * one.step)
        one.pitch = 0
      }
      // As high as the legs reach.
      let hips = Infinity
      for (const name of names) {
        const { x, z, lift } = feet[name], side = (name === 'footL' ? 1 : -1) * .1 * scale
        const far = Math.min(.9 * leg, Math.hypot(x - at.x - side * cos, z - at.z + side * sin))
        hips = Math.min(hips, floorAt(x, z) + ankle + (lift > .05 && walking ? lift : 0) + Math.sqrt((.995 * leg) ** 2 - far * far) + thigh)
      }
      hips = Math.min(hips, floorAt(at.x, at.z) + hipHeight - .01) - lower + body.hop
      body.planted = Math.min(1, body.planted + seconds / .5)
      const share = smooth(body.planted)
      if (share < 1) {
        // Still on his way up from the ground.
        body.pin(seconds)
        const sat = at.y - rig.clearance(ground, floor)
        at.y = Math.max(sat, at.y + (THREE.MathUtils.lerp(sat, hips, share) - at.y) * (1 - Math.exp(-14 * seconds)))
      } else at.y += (hips - at.y) * (1 - Math.exp(-24 * seconds))
      body.pin(seconds)
      body.plant(share)
      // Half way up a hand or a knee may still be on the ground.
      const sunk = share < 1 ? rig.clearance(ground, floor) : 0
      if (sunk >= 0) return
      group.position.y = at.y -= sunk
      group.updateMatrixWorld(true)
    },
    plant(share: number) {
      const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw)
      for (const name of names) {
        const { x, z, lift, pitch, yaw } = feet[name], side = name === 'footL' ? .18 : -.18
        // A foot that rolls over its toes takes the heel up.
        const heel = Math.max(0, pitch)
        target.set(x + .1 * heel * sin, floorAt(x, z) + ankle + lift + body.hop + .17 * scale * Math.sin(heel), z + .1 * heel * cos)
        pole.set(sin + side * cos, .15, cos - side * sin).normalize()
        rig.reach(name === 'footL' ? 'legL' : 'legR', target, pole, share)
        turn.setFromAxisAngle(up, yaw).multiply(tilt.setFromAxisAngle(across, pitch))
        rig.face(name, turn, share)
      }
    },
    // From now on his feet are where the pose has put them.
    footprints() {
      walking = false
      for (const name of names) {
        bones[name].getWorldPosition(target)
        Object.assign(feet[name], { x: target.x, z: target.z, lift: 0, pitch: 0, yaw: body.yaw, step: 1 })
      }
    },
    get feet() { return feet },

    // Walk or run on in the way that he faces, at a speed in m/s. `running` goes from a walk, 0, to a run, 1.
    go(speed: number, running: number, seconds: number) {
      const { walk, run } = gaits, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw)
      const long = walk.long + (run.long - walk.long) * running, stays = walk.stays + (run.stays - walk.stays) * running, lift = walk.lift + (run.lift - walk.lift) * running
      // Short steps when he is slow.
      const stride = long * clamp(.35 + .65 * speed / (1.4 + 3.4 * running), .35, 1.15)
      if (!walking) {
        walking = true
        body.distance = 0
      }
      at.x += sin * speed * seconds
      at.z += cos * speed * seconds
      body.distance += speed * seconds / stride
      const swing = Math.sin(2 * Math.PI * body.distance), step = Math.sin(4 * Math.PI * body.distance)
      names.forEach((name, i) => {
        const cycle = (body.distance + .5 * i + .2) % 1, one = feet[name], side = (i ? -1 : 1) * (apart - .05 * running)
        const off = cycle < stays, part = off ? 0 : (cycle - stays) / (1 - stays)
        const ahead = stride * stays * (off ? .5 - cycle / stays : -.5 + smooth(part)), share = body.distance < .5 ? 1 - Math.exp(-14 * seconds) : 1
        one.x += (at.x + ahead * sin + side * cos - one.x) * share
        one.z += (at.z + ahead * cos - side * sin - one.z) * share
        one.yaw = body.yaw
        one.step = 1
        one.lift = off ? 0 : lift * Math.sin(Math.PI * part) * (1 + .5 * running * (1 - part))
        one.pitch = off ? .5 * smooth((cycle / stays - .65) / .35) : (.5 + .7 * running) * (1 - part) - .25 * part
      })
      // The arms swing against the legs, and the shoulders with them.
      const arms = (.42 + .5 * running) * clamp(speed / 1.2, .2, 1)
      rig.turn('upperArmL', arms * swing + .1 * running)
      rig.turn('upperArmR', -arms * swing + .1 * running)
      rig.turn('foreArmL', -1.25 * running - .2 * Math.max(0, -swing))
      rig.turn('foreArmR', -1.25 * running - .2 * Math.max(0, swing))
      rig.turn('spine', .05 + .14 * running, .1 * swing)
      rig.turn('chest', .03 + .1 * running, .12 * swing)
      rig.turn('head', -.08 - .16 * running, -.18 * swing)
      body.stand(seconds, .02 + running * (.07 - .05 * step))
    },
    halt() { walking = false },

    // Turn to face a way, no faster than `pace` rad/s.
    turnTo(yaw: number, pace: number, seconds: number) {
      const off = angleBetween(body.yaw, yaw)
      body.yaw += clamp(off * (1 - Math.exp(-7 * seconds)), -pace * seconds, pace * seconds)
      return Math.abs(off)
    },

    // The hands go last, once the body has its place.
    hands(seconds: number) {
      const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw)
      for (const name of arms) {
        const hold = holds[name], side = name === 'armL' ? 1 : -1
        hold.share += (hold.wanted - hold.share) * (1 - Math.exp(-9 * seconds))
        hold.wanted = 0
        if (hold.share < .01) continue
        pole.set(-sin * hold.back + 1.1 * side * cos, -.5, -cos * hold.back - 1.1 * side * sin).normalize()
        rig.reach(name as LimbName, hold.at, pole, hold.share)
      }
    },
  }
  return body
}
export type Body = ReturnType<typeof createBody>
export { poses }
