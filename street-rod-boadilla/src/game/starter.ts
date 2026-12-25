import * as THREE from 'three'
import { createGarment, sized } from '../characters/cloth.ts'
import { buildFigure } from '../characters/figure.ts'
import { jacket, pamela, poses } from '../characters/pamela.ts'
import { add, blend, tiptoe, type Footing, type Pose } from '../characters/pose.ts'
import { angleBetween } from './chase.ts'
import type { Course } from './course.ts'

// Seconds of driving until the jacket comes down and the clock starts.
export const signalSeconds = 3

// The beep that sounds between two moments of the drive: two to count in, a second apart, and the third with the jacket.
export function startBeep(from: number, to: number) {
  const falls = (time: number) => from < time - 1e-6 && to >= time - 1e-6
  return falls(signalSeconds) ? 'go' : falls(signalSeconds - 1) || falls(signalSeconds - 2) ? 'ready' : undefined
}

// Metres to the right of the start point, so on the left end of the crossing, and her turn from the car towards the road.
const across = -3.6
const turned = 25 * Math.PI / 180
const raising = .55, waving = 2.2, stretched = 2.6, dropping = signalSeconds - .14, dropped = signalSeconds + .1
const farAway = 150
// She walks in from the pavement while the car pulls out. These are parts of that pull-out, from 0 to 1.
const walked = .74, shown = .3
// Where the walk starts, in metres ahead of her place and to its left, and how far behind her the path straightens.
const walkFrom = [1.6, -2.6], runUp = 1.5
// A turn on the spot starts once she is this far off, and one step turns a foot by no more than `stepTurn`.
const turnSlack = 20 * Math.PI / 180, stepTurn = 55 * Math.PI / 180, stepSeconds = .24

const ease = (from: number, to: number, x: number) => THREE.MathUtils.smootherstep(x, from, to)
const wave = (hertz: number, time: number) => Math.sin(2 * Math.PI * hertz * time)
type Face = 'smile' | 'laugh'
type Moment = { pose: Pose; face: Face }

const ankleHeight = pamela.joints.footL.at[1], toeAhead = Math.max(...pamela.soles.map(({ at }) => at[2]))
const hipHeight = pamela.joints.thighL.at[1], legLength = hipHeight - ankleHeight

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
  // The hand comes up on her last step.
  const up = ease(.58, .76, progress) * (1 - ease(.9, 1, progress))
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

export type Act = { name: 'away' } | { name: 'wait' } | { name: 'home' } | { name: 'greet'; progress: number } | { name: 'start'; time: number }
type FootName = 'footL' | 'footR'
// Where the whole body would stand for a foot to be where it is. A planted foot keeps this while the body moves on.
type Stand = { x: number; z: number; yaw: number; lift: number; pitch: number }

// One stride of a walk. `left` runs from -1, the right foot ahead, to 1, the left foot ahead, and `swing` from 0 to 1
// through the step. The pelvis turns with the leading leg and sits over the standing one, the shoulders turn against
// it, the free arm swings against the legs and the arm with the jacket swings less.
function stride(left: number, swing: number, standing: number, drop: number): Pose {
  const over = Math.sin(Math.PI * swing) * standing
  return add(poses.walk, {
    hips: [0, -6 * left, 3 * over], spine: [0, 5 * left, -3 * over], chest: [0, 7 * left, 0], head: [0, -6 * left, 0],
    upperArmR: [-20 * left, 0, 0], foreArmR: [-8 * Math.max(0, left), 0, 0], upperArmL: [8 * left, 0, 0],
  }, [.028 * over, -drop, 0])
}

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
  // While she fades in, these fill the depth first, so that her far side and the inside of her clothes never show through.
  const veilOf = (mesh: THREE.Mesh) => {
    const material = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 })
    const veil = mesh instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, material) : new THREE.Mesh(mesh.geometry, material)
    if (veil instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) veil.bind(mesh.skeleton, mesh.bindMatrix)
    veil.frustumCulled = false
    veil.renderOrder = 1
    veil.visible = false
    mesh.parent!.add(veil)
    return veil
  }
  group.add(person, flag.mesh, shadow)
  const solid = [figure.mesh, flag.mesh].map(mesh => ({ mesh, veil: veilOf(mesh) }))

  // The path of her walk: a curve from the pavement that ends at her place, heading the way she will face.
  const facing = [Math.sin(home), Math.cos(home)]
  const path = [
    [x + dx * walkFrom[0] - dz * walkFrom[1], z + dz * walkFrom[0] + dx * walkFrom[1]],
    [x - facing[0] * runUp, z - facing[1] * runUp], [x, z],
  ]
  const along = (t: number, i: 0 | 1) => (1 - t) ** 2 * path[0][i] + 2 * t * (1 - t) * path[1][i] + t * t * path[2][i]
  const lengths = [0]
  for (let i = 1; i <= 32; i++) lengths.push(lengths[i - 1] + Math.hypot(along(i / 32, 0) - along((i - 1) / 32, 0), along(i / 32, 1) - along((i - 1) / 32, 1)))
  const walkLength = lengths[32]
  // The last stride only closes the stance, so it covers no ground.
  const strides = Math.max(4, Math.round(walkLength / (.48 * size)) + 1)
  // The point and heading at a part of the path's length, from 0 to 1.
  function pathAt(part: number) {
    const wanted = THREE.MathUtils.clamp(part, 0, 1) * walkLength
    let i = 1
    while (i < 32 && lengths[i] < wanted) i++
    const t = (i - 1 + (wanted - lengths[i - 1]) / Math.max(1e-9, lengths[i] - lengths[i - 1])) / 32
    const hx = (1 - t) * (path[1][0] - path[0][0]) + t * (path[2][0] - path[1][0]), hz = (1 - t) * (path[1][1] - path[0][1]) + t * (path[2][1] - path[1][1])
    return { x: along(t, 0), z: along(t, 1), yaw: part >= 1 ? home : Math.atan2(hx, hz) }
  }

  let time = 0, yaw = home, lookYaw = 0, lookPitch = 0
  let px = x, pz = z, py = y, fade = 1, lead = 0
  const feet: Record<FootName, Stand> = { footL: { x, z, yaw: home, lift: 0, pitch: 0 }, footR: { x, z, yaw: home, lift: 0, pitch: 0 } }
  const names = ['footL', 'footR'] as const
  let step: { foot: FootName; from: number; turn: number; age: number } | undefined
  let stepped: FootName = 'footR', inAir = false, walking: FootName | undefined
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
    flag.update(seconds, hand, grip, breeze, py, [
      { x: px, z: pz, low: py + .3 * size, high: py + 1.4 * size, radius: .22 * size }, { x: px, z: pz, low: py + 1.4 * size, high: py + 1.8 * size, radius: .15 * size },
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

  function stand() {
    px = x
    pz = z
    py = y
    yaw = home
    lead = 0
    for (const name of names) Object.assign(feet[name], { x, z, yaw: home, lift: 0, pitch: 0 })
    step = walking = undefined
    inAir = false
  }

  // Her walk in, by the part of the pull-out that has passed. The same part always gives the same place and step.
  function walkIn(progress: number): Pose {
    const pace = walked / strides, span = .82 * pace
    const footOf = (k: number): FootName => (strides - 1 - k) % 2 === 0 ? 'footL' : 'footR'
    // The last two footfalls are both at her place: the second closes the stance.
    const fall = (k: number) => k < 0 ? 0 : Math.min(1, (k + 1) / (strides - 1))
    walking = undefined
    for (const name of names) Object.assign(feet[name], pathAt(0), { lift: 0, pitch: 0 })
    for (let k = 0; k < strides && progress >= k * pace; k++) {
      const part = THREE.MathUtils.clamp((progress - k * pace) / span, 0, 1), name = footOf(k)
      const eased = THREE.MathUtils.smoothstep(part, 0, 1)
      Object.assign(feet[name], pathAt(THREE.MathUtils.lerp(fall(k - 2), fall(k), eased)), {
        // The foot leaves the ground heel first and lands heel first.
        lift: .06 * Math.sin(Math.PI * part), pitch: part < .8 ? 26 - 47.5 * part : -12 * (1 - part) / .2,
      })
      if (part < 1) walking = name
      // The heel of the other foot comes up before its own step, with its toes still on the ground.
      const next = THREE.MathUtils.smoothstep((progress - k * pace) / pace, .3, 1)
      if (k + 1 < strides && part < 1 + 1e-9 && progress < (k + 1) * pace) feet[footOf(k + 1)].pitch = 26 * next
    }
    // The body is over the standing foot in the middle of each step, and slows into the last one.
    const straight = (progress - span / 2) / (pace * (strides - 1))
    const slowing = THREE.MathUtils.clamp((straight - .8) / .4, 0, 1)
    const here = pathAt(straight < .8 ? Math.max(0, straight) : .8 + .2 * slowing * (2 - slowing))
    px = here.x
    pz = here.z
    yaw = here.yaw
    fade = ease(.02, shown, progress)
    const now = Math.min(strides - 1, Math.floor(progress / pace)), part = THREE.MathUtils.clamp(progress / pace - now, 0, 1)
    const side = footOf(now) === 'footL' ? 1 : -1
    // The standing foot is the other one, so the pelvis goes to that side.
    // The pelvis sinks just enough for both legs to reach their feet, as it does between the steps of a real walk.
    let hip = hipHeight - .004
    for (const name of names) {
      const foot = feet[name], rolled = tiptoe(Math.max(0, foot.pitch), ankleHeight, toeAhead)
      const reach = Math.max(0, Math.hypot(foot.x - px, foot.z - pz) / size - rolled[2]), longest = .988 * legLength
      const needed = ankleHeight + rolled[1] + Math.sqrt(longest * longest - Math.min(reach, .95 * longest) ** 2)
      // A foot in the air starts to count as it comes down.
      const landing = name === walking ? THREE.MathUtils.smoothstep((progress - now * pace) / span, .45, 1) : 1
      hip = Math.min(hip, THREE.MathUtils.lerp(hipHeight, needed, landing))
    }
    return stride(-side * Math.cos(Math.PI * part), part, -side, hipHeight - hip)
  }

  // Turns her on the spot with small steps: one foot opens towards where she wants to face and the other closes.
  // In the air both feet are free.
  function turnFeet(seconds: number, wanted: number) {
    const { footL, footR } = feet
    if (inAir) {
      for (const foot of [footL, footR]) foot.yaw += angleBetween(foot.yaw, wanted) * (1 - Math.exp(-10 * seconds))
      step = undefined
      footL.lift = footR.lift = 0
    } else if (step) {
      step.age += seconds
      const part = Math.min(1, step.age / stepSeconds), foot = feet[step.foot]
      foot.yaw = step.from + step.turn * THREE.MathUtils.smoothstep(part, 0, 1)
      foot.lift = .045 * Math.sin(Math.PI * part)
      if (part === 1) {
        stepped = step.foot
        step = undefined
      }
    } else {
      const apart = angleBetween(feet[stepped].yaw, feet[stepped === 'footL' ? 'footR' : 'footL'].yaw)
      const off = angleBetween(yaw, wanted)
      if (Math.abs(apart) > .01) {
        const foot = stepped === 'footL' ? 'footR' : 'footL'
        step = { foot, from: feet[foot].yaw, turn: -apart, age: 0 }
      } else if (Math.abs(off) > turnSlack) {
        // Turning to her left, the left foot opens first.
        const foot = off > 0 ? 'footL' : 'footR'
        step = { foot, from: feet[foot].yaw, turn: THREE.MathUtils.clamp(off, -stepTurn, stepTurn), age: 0 }
      }
    }
    yaw = footR.yaw + angleBetween(footR.yaw, footL.yaw) / 2
    // Her chest goes first and her feet catch up.
    lead = THREE.MathUtils.damp(lead, THREE.MathUtils.clamp(angleBetween(yaw, wanted), -.7, .7), 9, seconds)
  }

  function setFade(amount: number) {
    for (const { mesh, veil } of solid) {
      const material = mesh.material as THREE.MeshStandardMaterial, see = amount < 1
      if (material.transparent !== see) {
        material.transparent = see
        material.needsUpdate = true
        mesh.renderOrder = see ? 2 : 0
      }
      material.opacity = see ? amount : 1
      veil.visible = see && amount > 0
      mesh.visible = amount > 0
    }
  }

  function show({ pose, face }: Moment, seconds: number, look?: THREE.Vector3) {
    if (look) {
      const away = Math.hypot(look.x - px, look.z - pz)
      const side = THREE.MathUtils.clamp(angleBetween(yaw, Math.atan2(look.x - px, look.z - pz)), -1.1, 1.1)
      const down = THREE.MathUtils.clamp(-Math.atan2(look.y - py - 1.55 * size, Math.max(1, away)), -.35, .3)
      lookYaw = THREE.MathUtils.damp(lookYaw, side, 7, seconds)
      lookPitch = THREE.MathUtils.damp(lookPitch, down, 7, seconds)
    }
    const degrees = 180 / Math.PI, breath = wave(.28, time), giggle = face === 'laugh' ? wave(5.5, time) : 0
    const blinking = (time + 1.2) % 3.7 < .11 || (time + 2.6) % 8.9 < .11
    figure.setFace(face === 'laugh' ? blinking ? 'laughBlink' : 'laugh' : blinking ? 'blink' : 'smile')

    // Each foot keeps its place on the ground while the body moves and turns over it.
    const grounds = names.map(name => ground(feet[name].x, feet[name].z))
    const level = (grounds[0] + grounds[1]) / 2
    py = fresh ? level : THREE.MathUtils.damp(py, level, 14, seconds)
    const footing: Record<string, Footing> = {}, steps: Record<string, readonly [number, number, number]> = {}
    const turns: Record<string, readonly [number, number, number]> = {}
    names.forEach((name, i) => {
      const { x: fx, z: fz, yaw: turned, lift, pitch } = feet[name], vx = (fx - px) / size, vz = (fz - pz) / size
      footing[name] = {
        at: [vx * Math.cos(yaw) - vz * Math.sin(yaw), (grounds[i] - py) / size, vx * Math.sin(yaw) + vz * Math.cos(yaw)],
        yaw: angleBetween(yaw, turned) * degrees, lift,
      }
      turns[name] = [pitch, 0, 0]
      steps[name] = tiptoe(Math.max(0, pitch), ankleHeight, toeAhead)
    })
    // On a turning step the pelvis goes over the standing foot.
    const over = step ? Math.sin(Math.PI * Math.min(1, step.age / stepSeconds)) * (step.foot === 'footL' ? -1 : 1) : 0
    person.position.set(px, py, pz)
    person.rotation.y = yaw
    figure.setPose({
      ...add(pose, {
        ...turns, hips: [0, 0, 3 * over],
        spine: [0, .25 * lead * degrees, -3 * over], chest: [.8 * breath + 1.4 * giggle, .35 * lead * degrees, 0],
        shoulderL: [0, 0, .8 * breath + giggle], shoulderR: [0, 0, -.8 * breath - giggle],
        neck: [.4 * lookPitch * degrees, .4 * lookYaw * degrees, 0], head: [.6 * lookPitch * degrees - (face === 'laugh' ? 4 : 0), .6 * lookYaw * degrees, 0],
      }, [.035 * over, 0, 0], steps),
      feet: footing,
    })
    setFade(fade)
    shadow.material.opacity = fade / (1 + 4 * (pose.lift ?? 0))
    // The shadow follows her weight.
    bones.hips.getWorldPosition(hand)
    shadow.position.set(hand.x, ground(hand.x, hand.z) + .02, hand.z)
    swingTail(seconds)
    hang(seconds)
    fresh = false
  }

  function reset() {
    time = lookYaw = lookPitch = 0
    stand()
    fade = 1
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
    // How solid she is, from 0 to 1, and the feet that are off the ground.
    get opacity() { return fade },
    get lifted(): readonly FootName[] { return inAir ? names : step ? [step.foot] : walking ? [walking] : [] },
    // `look` is what she keeps her eyes on, and `eye` is where the camera is.
    update(next: Act, seconds: number, look: THREE.Vector3, eye: THREE.Vector3) {
      group.visible = next.name === 'home' || next.name !== 'away' && Math.hypot(eye.x - x, eye.z - z) < farAway
      if (!group.visible) return
      time += seconds
      if (next.name !== act) {
        // She arrives walking, so there is nothing to blend from.
        mixing = act === 'away' ? 1 : 0
        if (act === 'away' || act === 'greet') {
          stand()
          fade = 1
        }
        if (next.name === 'greet') {
          fresh = true
          flag.reset()
        }
        act = next.name
        from = last
      }
      let target: Moment
      if (next.name === 'greet') {
        const walk = walkIn(next.progress), greeting = greetMoment(next.progress, time)
        const arrived = ease(walked - walked / strides, walked + .03, next.progress)
        target = { pose: blend(walk, greeting.pose, arrived), face: greeting.face }
        if (next.progress >= walked + .05) stand()
      } else {
        target = next.name === 'start' ? startMoment(next.time) : waitMoment(time)
        inAir = (target.pose.lift ?? 0) > .02
        // She turns after the car once it has gone.
        const watching = next.name === 'home' || next.name === 'start' && next.time > dropped + .4
        turnFeet(seconds, watching ? Math.atan2(look.x - x, look.z - z) : home)
      }
      mixing = Math.min(1, mixing + seconds / .35)
      last = mixing < 1 ? { pose: blend(from.pose, target.pose, ease(0, 1, mixing)), face: target.face } : target
      show(last, seconds, look)
    },
    // Freezes a moment at her place, for photographs.
    freeze(moment: Moment, seconds = 0) {
      group.visible = true
      stand()
      fade = 1
      show(moment, 1 / 60)
      for (let i = 0; i < seconds * 60; i++) hang(1 / 60)
    },
    dispose() {
      group.removeFromParent()
      figure.dispose()
      flag.dispose()
      shadow.geometry.dispose()
      shadow.material.dispose()
      for (const { veil } of solid) (veil.material as THREE.Material).dispose()
    },
  }
}

export type Starter = ReturnType<typeof createStarter>
