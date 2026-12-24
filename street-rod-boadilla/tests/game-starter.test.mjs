import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createStarter, signalSeconds, startMoment } from '../src/game/starter.ts'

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

test('nothing is drawn or simulated once the camera is far away, and a reset brings her back', () => {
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
