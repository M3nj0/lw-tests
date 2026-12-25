import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createStarter, signalSeconds, startBeep, startMoment } from '../src/game/starter.ts'

const course = { start: { point: [100, 50], direction: [1, 0] }, checkpoints: [], finish: { point: [200, 50], direction: [1, 0] } }
const eye = new THREE.Vector3(90, 2.6, 50), car = new THREE.Vector3(96, 0, 50)

test('she stands on the left of the road, clear of the car, and faces it', () => {
  const starter = createStarter(course, () => 7)
  const { x, y, z } = starter.figure.group.position
  // Driving along +X, the left is -Z.
  assert.ok(Math.abs(x - 100) < 1e-9 && y === 7 && z < 50 - 3 && z > 50 - 4.6)
  assert.ok(Math.sin(starter.home) < -.8, 'she looks back at the car')
  assert.ok(Math.cos(starter.home) > 0, 'and towards the road')
})

test('the jacket stays up until the signal and passes her shoulder as the clock starts', () => {
  const starter = createStarter(course, () => 0)
  const height = time => {
    starter.freeze(startMoment(time))
    return starter.figure.bones.fingersL.getWorldPosition(new THREE.Vector3()).y
  }
  // The heights are for her as she is drawn, and grow with her.
  const { scale } = starter.figure
  for (let time = .6; time < signalSeconds - .15; time += .05) assert.ok(height(time) > 1.75 * scale, `up at ${time.toFixed(2)}`)
  const shoulder = 1.33 * scale
  assert.ok(height(signalSeconds - .05) > shoulder)
  assert.ok(height(signalSeconds + .05) < shoulder)
  assert.ok(height(signalSeconds + .2) < .9 * scale)
  assert.deepEqual(startMoment(2.1), startMoment(2.1))
})

test('she waves, laughs, jumps and settles without a jolt', () => {
  assert.equal(startMoment(1.5).face, 'laugh')
  let top = 0
  for (let time = 0; time < 14; time += 1 / 120) {
    const now = startMoment(time).pose, next = startMoment(time + 1 / 120).pose
    top = Math.max(top, now.lift ?? 0)
    for (const joint of new Set([...Object.keys(now.turns), ...Object.keys(next.turns)])) {
      const from = now.turns[joint] ?? [0, 0, 0], to = next.turns[joint] ?? [0, 0, 0]
      for (let axis = 0; axis < 3; axis++) assert.ok(Math.abs(to[axis] - from[axis]) < 10, `${joint} at ${time.toFixed(2)}`)
    }
  }
  assert.ok(top > .15 && top < .25)
})

test('she dances with her whole body while she waves: the pelvis travels over planted feet', () => {
  const starter = createStarter(course, () => 0)
  const { bones, scale } = starter.figure
  const at = bone => bone.getWorldPosition(new THREE.Vector3())
  // Across her own left and right, whatever way she faces.
  const left = new THREE.Vector3(Math.cos(starter.home), 0, -Math.sin(starter.home))
  const toes = foot => foot.localToWorld(new THREE.Vector3(0, -.09, .174))
  starter.freeze(startMoment(1))
  const firstL = toes(bones.footL), firstR = toes(bones.footR)
  let low = Infinity, high = -Infinity, headLow = Infinity, headHigh = -Infinity
  for (let time = 1; time < 1.9; time += 1 / 60) {
    starter.freeze(startMoment(time))
    const pelvis = at(bones.hips).dot(left), head = at(bones.head).y
    low = Math.min(low, pelvis)
    high = Math.max(high, pelvis)
    headLow = Math.min(headLow, head)
    headHigh = Math.max(headHigh, head)
    assert.ok(toes(bones.footL).distanceTo(firstL) < .01 && toes(bones.footR).distanceTo(firstR) < .01, `a foot slides at ${time.toFixed(2)}`)
  }
  assert.ok(high - low > .12 * scale, `the pelvis travels ${(high - low).toFixed(3)} m`)
  assert.ok(headHigh - headLow < .04 * scale, 'her head stays level')
})

// The toes of a foot that stands must stay where they are from one frame to the next.
function watchFeet(starter) {
  const toes = name => starter.figure.bones[name].localToWorld(new THREE.Vector3(0, -.09, .174))
  let before, stood = []
  return label => {
    const now = { footL: toes('footL'), footR: toes('footR') }, lifted = starter.lifted
    for (const name of ['footL', 'footR']) {
      if (before && !lifted.includes(name) && !stood.includes(name)) {
        assert.ok(now[name].distanceTo(before[name]) < .01, `${name} slides ${now[name].distanceTo(before[name]).toFixed(3)} m at ${label}`)
      }
    }
    before = now
    stood = [...lifted]
  }
}

test('she walks in from the pavement, fading in, and is at her place and solid before the driving starts', () => {
  const starter = createStarter(course, () => 0)
  const place = starter.figure.group.position.clone(), feet = watchFeet(starter)
  let travelled = 0, last
  for (let frame = 0; frame <= 150; frame++) {
    const progress = frame / 150
    starter.update({ name: 'greet', progress }, 1 / 60, car, eye)
    const now = starter.figure.group.position.clone()
    if (frame === 0) {
      assert.equal(starter.opacity, 0, 'she starts unseen')
      // The asphalt ends 4.6 m from the middle of the road.
      assert.ok(now.z < 50 - 4.6 - .5, `she starts at ${(50 - now.z).toFixed(2)} m from the middle`)
    } else {
      assert.ok(now.distanceTo(last) < .06, `she jumps at ${progress.toFixed(2)}`)
      travelled += now.distanceTo(last)
    }
    if (progress > .3) assert.equal(starter.opacity, 1, `solid at ${progress.toFixed(2)}`)
    if (progress > .8) {
      assert.ok(now.distanceTo(place) < 1e-9 && starter.lifted.length === 0, `at her place at ${progress.toFixed(2)}`)
      assert.equal(starter.figure.group.rotation.y, starter.home)
    }
    feet(progress.toFixed(2))
    last = now
  }
  assert.ok(travelled > 2.5, `she walks ${travelled.toFixed(2)} m`)
  // The start then runs from her place, and a new choice of track walks her in again.
  starter.update({ name: 'start', time: 0 }, 1 / 60, car, eye)
  assert.ok(starter.figure.group.position.distanceTo(place) < 1e-9)
  starter.reset()
  starter.update({ name: 'greet', progress: 0 }, 1 / 60, car, eye)
  assert.equal(starter.opacity, 0)
  starter.update({ name: 'away' }, 1 / 60, car, eye)
  assert.ok(!starter.group.visible)
})

test('she turns after the car with steps, whatever its speed, and her standing foot never slides', () => {
  for (const speed of [.4, 1.5, 4]) {
    const starter = createStarter(course, () => 0)
    const { x, z } = starter.figure.group.position, feet = watchFeet(starter)
    const look = new THREE.Vector3()
    let steps = 0, wasLifted = false, facing = 0
    // Long after the jump, the car circles her.
    for (let frame = 0; frame < 600; frame++) {
      const angle = starter.home + Math.min(2.6, speed * frame / 60)
      look.set(x + 30 * Math.sin(angle), 0, z + 30 * Math.cos(angle))
      starter.update({ name: 'start', time: 14 }, frame % 7 ? 1 / 60 : 1 / 24, look, eye)
      feet(`frame ${frame} at speed ${speed}`)
      const lifted = starter.lifted.length > 0
      if (lifted && !wasLifted) steps++
      wasLifted = lifted
      facing = angle
    }
    const off = Math.atan2(Math.sin(facing - starter.figure.group.rotation.y), Math.cos(facing - starter.figure.group.rotation.y))
    assert.ok(Math.abs(off) < .36, `she ends ${off.toFixed(2)} rad off at speed ${speed}`)
    assert.ok(steps >= 4, `${steps} steps`)
    assert.equal(starter.lifted.length, 0, 'both feet end on the ground')
    assert.ok(starter.figure.group.position.distanceTo(new THREE.Vector3(x, 0, z)) < 1e-9, 'she turns on the spot')
  }
})

test('she is not there until a track is chosen', () => {
  const starter = createStarter(course, () => 0)
  assert.ok(!starter.group.visible)
  starter.update({ name: 'away' }, 1 / 60, car, eye)
  assert.ok(!starter.group.visible)
  starter.update({ name: 'greet', progress: 0 }, 1 / 60, car, eye)
  assert.ok(starter.group.visible)
  starter.update({ name: 'away' }, 1 / 60, car, eye)
  assert.ok(!starter.group.visible)
})

test('Pamela stays at the crossing for the whole drive back, including the approach and parking', () => {
  const starter = createStarter(course, () => 0)
  const home = starter.figure.group.position.clone()
  const chase = new THREE.Vector3()
  starter.update({ name: 'start', time: 12 }, 1 / 60, car, eye)
  for (const x of [-210, -100, -55, 0, 80, 95, 100, 105, 110, 106]) {
    chase.set(x - 6, 3, 50)
    starter.update({ name: 'home' }, 1 / 30, new THREE.Vector3(x, 0, 50), chase)
    assert.ok(starter.group.visible)
    assert.equal(starter.opacity, 1)
    assert.ok(starter.figure.group.position.distanceTo(home) < 1e-6)
  }
  starter.dispose()
})

test('nothing is drawn or simulated once the camera is far away during racing, and a reset brings her back', () => {
  const starter = createStarter(course, () => 0)
  starter.update({ name: 'start', time: 1 }, 1 / 60, car, eye)
  assert.ok(starter.group.visible)
  starter.update({ name: 'start', time: 30 }, 1 / 60, car, new THREE.Vector3(400, 2, 50))
  assert.ok(!starter.group.visible)
  starter.update({ name: 'wait' }, 1 / 60, eye, eye)
  assert.ok(starter.group.visible)
  starter.reset()
  assert.equal(starter.figure.group.rotation.y, starter.home)
})

test('two beeps count in and the third falls on the signal, once each', () => {
  const heard = []
  let time = 0
  for (let i = 0; i < 1200; i++) {
    const next = time + 1 / 120, beep = startBeep(time, next)
    if (beep) heard.push([beep, Math.round(next * 100) / 100])
    time = next
  }
  assert.deepEqual(heard, [['ready', 1], ['ready', 2], ['go', signalSeconds]])
})
