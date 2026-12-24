import * as THREE from 'three'
import { createGarment, sized } from '../characters/cloth.ts'
import { buildFigure } from '../characters/figure.ts'
import { jacket, pamela, poses } from '../characters/pamela.ts'
import { add, blend, tiptoe, type Pose } from '../characters/pose.ts'
import { angleBetween } from './chase.ts'
import type { Course } from './course.ts'

// Seconds of driving until the jacket comes down and the clock starts.
export const signalSeconds = 3

// Metres to the right of the start point, so on the left end of the crossing, and her turn from the car towards the road.
const across = -3.6
const turned = 25 * Math.PI / 180
const raising = .55, waving = 2.2, stretched = 2.6, dropping = signalSeconds - .14, dropped = signalSeconds + .1
const farAway = 150

const ease = (from: number, to: number, x: number) => THREE.MathUtils.smootherstep(x, from, to)
const wave = (hertz: number, time: number) => Math.sin(2 * Math.PI * hertz * time)
type Face = 'smile' | 'laugh'
type Moment = { pose: Pose; face: Face }

const ankleHeight = pamela.joints.footL.at[1], toeAhead = Math.max(...pamela.soles.map(({ at }) => at[2]))

// A dance step on the spot. `weight` goes from -1, all of it on her right foot, to 1, on her left. `late` is the same beat a
// moment later. The hips lead and carry the pelvis over the standing foot, the free heel lifts and its knee bends, the
// trunk leans back the other way after them and the head stays level. `flat` takes her down from her toes, in degrees.
function danceStep(pose: Pose, weight: number, late: number, amount: number, flat = 0): Pose {
  const side = weight * (1.5 - .5 * weight * weight) * amount, after = late * amount
  const heelL = 14 * Math.max(0, -side), heelR = 14 * Math.max(0, side)
  return add(pose, {
    hips: [0, 5 * side, 7 * side], spine: [2 * amount, -2 * after, -6 * after], chest: [3 * amount, -6 * after, -4 * after], neck: [0, 0, 1.5 * after], head: [0, 0, 1.5 * after],
    footL: [heelL - flat * amount, 0, 0], footR: [heelR - flat * amount, 0, 0],
  }, [.075 * side, -.006 * amount - .008 * side * side, 0], {
    footL: tiptoe(heelL, ankleHeight, toeAhead), footR: tiptoe(heelR, ankleHeight, toeAhead),
  })
}

// The start, by the time of the drive. The same time always gives the same pose.
export function startMoment(time: number): Moment {
  if (time < waving) {
    let pose = blend(poses.idle, poses.raised, THREE.MathUtils.smoothstep(time, 0, raising))
    const swing = ease(raising - .1, raising + .25, time) * (1 - ease(waving - .25, waving, time))
    // She dances with the wave. Each part follows the one below it: hips, trunk, arm, forearm, hand.
    const beat = (delay: number) => wave(1.82, time - raising - delay)
    pose = danceStep(pose, beat(0), beat(.07), swing, 23)
    pose = add(pose, {
      upperArmL: [0, 0, 24 * beat(.12) * swing], foreArmL: [0, 0, 18 * beat(.19) * swing], handL: [0, 0, 16 * beat(.25) * swing],
      upperArmR: [0, 0, 10 * beat(.12) * swing], foreArmR: [-10 * swing * (1 + beat(.19)), 0, 0],
    })
    return { pose, face: time > .8 ? 'laugh' : 'smile' }
  }
  if (time < dropping) return { pose: blend(poses.raised, poses.ready, ease(waving, stretched, time)), face: 'smile' }
  if (time < dropped + .15) return { pose: blend(poses.ready, poses.drop, THREE.MathUtils.clamp((time - dropping) / (dropped - dropping), 0, 1)), face: 'laugh' }
  const after = time - dropped - .15
  // Out of the crouch into a jump, then a goodbye with the jacket overhead.
  if (after < 1) {
    const air = THREE.MathUtils.clamp((after - .3) / .5, 0, 1)
    const pose = after < .3 ? blend(poses.drop, poses.cheer, ease(0, .3, after)) : blend(poses.cheer, poses.raised, ease(.75, 1, after))
    return { pose: { ...pose, lift: .8 * air * (1 - air) }, face: 'laugh' }
  }
  const goodbye = Math.min(1, after - 1) * (1 - ease(6, 7, after))
  const beat = (delay: number) => wave(1.2, after - 1 - delay)
  const pose = danceStep(blend(poses.raised, poses.idle, ease(6, 7, after)), beat(0), beat(.1), .75 * goodbye, 23)
  return {
    pose: add(pose, { upperArmL: [0, 0, 20 * beat(.16) * goodbye], foreArmL: [0, 0, 14 * beat(.26) * goodbye], handL: [0, 0, 10 * beat(.34) * goodbye] }),
    face: after < 5 ? 'laugh' : 'smile',
  }
}

// Relaxed, now and then on the other leg.
function waitMoment(time: number): Moment {
  const cycle = time % 11
  const other = ease(5, 5.8, cycle) * (1 - ease(10.2, 11, cycle))
  const bounce = Math.max(0, wave(1.6, cycle - 2)) * (cycle > 2 && cycle < 3.25 ? 1 : 0)
  return { pose: add(blend(poses.idle, poses.idleOther, other), { footL: [14 * bounce, 0, 0], footR: [14 * bounce, 0, 0] }), face: 'smile' }
}

// Waves the car in while it pulls out of its bay.
function greetMoment(progress: number, time: number): Moment {
  const up = ease(.15, .4, progress) * (1 - ease(.82, 1, progress))
  // Her body rocks with the hand, at half its pace.
  const pose = danceStep(blend(poses.idle, poses.greet, up), wave(1.1, time), wave(1.1, time - .1), .35 * up)
  return { pose: add(pose, { foreArmR: [0, 0, 24 * wave(2.2, time) * up], handR: [0, 0, 14 * wave(2.2, time - .06) * up] }), face: up > .3 ? 'laugh' : 'smile' }
}

function blobShadow() {
  const geometry = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  const colors = new Float32Array(geometry.attributes.position.count * 4)
  colors[3] = .5
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }))
  return mesh
}

export type Act = { name: 'away' } | { name: 'wait' } | { name: 'greet'; progress: number } | { name: 'start'; time: number }

// Pamela, on the start crossing with her jacket. Presentation only: she reads the drive and never changes it.
export function createStarter(course: Course, ground: (x: number, z: number) => number) {
  const { point: [startX, startZ], direction: [dx, dz] } = course.start
  const x = startX - dz * across, z = startZ + dx * across, y = ground(x, z)
  const home = Math.atan2(-dx * Math.cos(turned) - dz * Math.sin(turned), -dz * Math.cos(turned) + dx * Math.sin(turned))
  const figure = buildFigure(pamela), shadow = blobShadow()
  // The distances below were measured on her as she is drawn. They grow with her.
  const size = figure.scale
  const flag = createGarment(sized(jacket, size))
  shadow.scale.set(.42 * size, 1, .34 * size)
  const { group: person, bones } = figure
  const group = new THREE.Group()
  group.name = 'Starter'
  group.add(person, flag.mesh, shadow)
  person.position.set(x, y, z)
  shadow.position.set(x, y + .02, z)

  let time = 0, yaw = home, lookYaw = 0, lookPitch = 0
  let last: Moment = waitMoment(0), from = last, mixing = 1
  let act: Act['name'] = 'away'
  const hand = new THREE.Vector3(), grip = new THREE.Vector3(), palm = new THREE.Quaternion(), breeze = new THREE.Vector3()
  const head = new THREE.Vector3(), before = new THREE.Vector3(), motion = new THREE.Vector3(), turn = new THREE.Quaternion()
  const swing = { x: 0, z: 0, vx: 0, vz: 0 }
  let fresh = true

  function hang(seconds: number) {
    bones.fingersL.localToWorld(hand.set(0, -.03, 0))
    // The knuckles run along the hand's depth.
    grip.set(0, 0, 1).applyQuaternion(bones.fingersL.getWorldQuaternion(palm)).setY(0)
    if (grip.lengthSq() < .01) grip.set(Math.cos(yaw), 0, -Math.sin(yaw))
    grip.normalize()
    breeze.set(-dz, 0, dx).multiplyScalar(.5)
    flag.update(seconds, hand, grip, breeze, y, [
      { x, z, low: y + .3 * size, high: y + 1.4 * size, radius: .22 * size }, { x, z, low: y + 1.4 * size, high: y + 1.8 * size, radius: .15 * size },
    ])
  }

  // The ponytail lags behind the head like a spring.
  function swingTail(seconds: number) {
    bones.head.getWorldPosition(head)
    motion.copy(head).sub(before).divideScalar(Math.max(seconds, 1e-3) * size).applyQuaternion(bones.head.getWorldQuaternion(turn).invert())
    before.copy(head)
    if (fresh) motion.set(0, 0, 0)
    const steps = Math.ceil(seconds * 120), dt = seconds / Math.max(1, steps)
    const goalX = THREE.MathUtils.clamp(-.35 * motion.z + .25 * motion.y, -.5, .5), goalZ = THREE.MathUtils.clamp(-.35 * motion.x, -.5, .5)
    for (let i = 0; i < steps; i++) {
      swing.vx += (130 * (goalX - swing.x) - 7 * swing.vx) * dt
      swing.vz += (130 * (goalZ - swing.z) - 7 * swing.vz) * dt
      swing.x += swing.vx * dt
      swing.z += swing.vz * dt
    }
    pamela.tail!.slice(1).forEach((name, i) => bones[name].rotation.set(swing.x * (.4 + .3 * i), 0, swing.z * (.4 + .3 * i)))
  }

  function show({ pose, face }: Moment, seconds: number, look?: THREE.Vector3) {
    if (look) {
      const away = Math.hypot(look.x - x, look.z - z)
      const side = THREE.MathUtils.clamp(angleBetween(yaw, Math.atan2(look.x - x, look.z - z)), -1.1, 1.1)
      const down = THREE.MathUtils.clamp(-Math.atan2(look.y - y - 1.55 * size, Math.max(1, away)), -.35, .3)
      lookYaw = THREE.MathUtils.damp(lookYaw, side, 7, seconds)
      lookPitch = THREE.MathUtils.damp(lookPitch, down, 7, seconds)
    }
    const degrees = 180 / Math.PI, breath = wave(.28, time), giggle = face === 'laugh' ? wave(5.5, time) : 0
    const blinking = (time + 1.2) % 3.7 < .11 || (time + 2.6) % 8.9 < .11
    figure.setFace(face === 'laugh' ? blinking ? 'laughBlink' : 'laugh' : blinking ? 'blink' : 'smile')
    person.rotation.y = yaw
    figure.setPose(add(pose, {
      chest: [.8 * breath + 1.4 * giggle, 0, 0], shoulderL: [0, 0, .8 * breath + giggle], shoulderR: [0, 0, -.8 * breath - giggle],
      neck: [.4 * lookPitch * degrees, .4 * lookYaw * degrees, 0], head: [.6 * lookPitch * degrees - (face === 'laugh' ? 4 : 0), .6 * lookYaw * degrees, 0],
    }))
    shadow.material.opacity = 1 / (1 + 4 * (pose.lift ?? 0))
    // The shadow follows her weight.
    bones.hips.getWorldPosition(hand)
    shadow.position.set(hand.x, y + .02, hand.z)
    swingTail(seconds)
    hang(seconds)
    fresh = false
  }

  function reset() {
    time = lookYaw = lookPitch = 0
    yaw = home
    mixing = 1
    act = 'away'
    last = waitMoment(0)
    Object.assign(swing, { x: 0, z: 0, vx: 0, vz: 0 })
    fresh = true
    flag.reset()
    show(last, 1 / 60)
  }
  reset()
  group.visible = false

  return {
    group, figure, home, triangles: figure.triangles + flag.triangles,
    reset,
    // `look` is what she keeps her eyes on, and `eye` is where the camera is.
    update(next: Act, seconds: number, look: THREE.Vector3, eye: THREE.Vector3) {
      group.visible = next.name !== 'away' && Math.hypot(eye.x - x, eye.z - z) < farAway
      if (!group.visible) return
      time += seconds
      if (next.name !== act) {
        // She arrives already standing, so there is nothing to blend from.
        mixing = act === 'away' ? 1 : 0
        act = next.name
        from = last
      }
      const target = next.name === 'start' ? startMoment(next.time) : next.name === 'greet' ? greetMoment(next.progress, time) : waitMoment(time)
      mixing = Math.min(1, mixing + seconds / .35)
      last = mixing < 1 ? { pose: blend(from.pose, target.pose, ease(0, 1, mixing)), face: target.face } : target
      // She turns after the car during her jump.
      const facing = next.name === 'start' && next.time > dropped + .4 ? Math.atan2(look.x - x, look.z - z) : home
      yaw += angleBetween(yaw, facing) * (1 - Math.exp(-seconds * (next.name === 'start' ? 5 : 3)))
      show(last, seconds, look)
    },
    // Freezes a moment, for photographs.
    freeze(moment: Moment, seconds = 0) {
      group.visible = true
      show(moment, 1 / 60)
      for (let i = 0; i < seconds * 60; i++) hang(1 / 60)
    },
    dispose() {
      group.removeFromParent()
      figure.dispose()
      flag.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
    },
  }
}

export type Starter = ReturnType<typeof createStarter>
