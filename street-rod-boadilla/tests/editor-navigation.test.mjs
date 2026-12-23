import assert from 'node:assert/strict'
import test from 'node:test'
import { Navigation } from '../src/editor/navigation.ts'

const ground = () => 10
const bounds = { min: -500, max: 500 }
const start = { x: 0, y: 30, z: 0, yaw: 0, pitch: 0 }
const createNavigation = flying => new Navigation(start, flying, ground, bounds)

test('Q climbs and E descends in flight while Shift accelerates travel', () => {
  const normal = createNavigation(true)
  const fast = createNavigation(true)
  normal.press('KeyW', 0)
  fast.press('KeyW', 0)
  fast.press('ShiftLeft', 0)
  normal.update(1)
  fast.update(1)
  assert.ok(normal.position.z < 0)
  assert.ok(fast.position.z < normal.position.z * 2)

  fast.press('KeyQ', 1000)
  fast.update(1)
  const risen = fast.position.y
  assert.ok(risen > start.y)
  fast.release('KeyQ')
  fast.press('KeyE', 2000)
  fast.update(1)
  assert.ok(fast.position.y < risen)
})

test('Shift accelerates walking and Control slows it', () => {
  const onFoot = () => new Navigation({ ...start, y: 11.7 }, false, ground, bounds)
  const normal = onFoot()
  const fast = onFoot()
  const slow = onFoot()
  for (const navigation of [normal, fast, slow]) navigation.press('KeyW', 0)
  fast.press('ShiftRight', 0)
  slow.press('ControlRight', 0)
  for (const navigation of [normal, fast, slow]) navigation.update(1)
  assert.ok(fast.position.z < normal.position.z)
  assert.ok(slow.position.z > normal.position.z)
})

test('the default speed level is 4 and level 2 restores the original movement speed', () => {
  const normal = createNavigation(true)
  const original = createNavigation(true)
  original.setSpeedLevel(2)
  for (const navigation of [normal, original]) {
    navigation.press('KeyW', 0)
    navigation.press('KeyQ', 0)
    navigation.update(1)
  }
  assert.equal(original.position.z, -32)
  assert.equal(normal.position.z, -64)
  assert.equal(original.position.y, start.y + 32)
  assert.equal(normal.position.y, start.y + 64)
})

test('movement speed levels are bounded between zero and ten', () => {
  const navigation = createNavigation(true)
  navigation.press('KeyW', 0)
  navigation.press('KeyQ', 0)
  navigation.setSpeedLevel(-1)
  navigation.update(1)
  assert.deepEqual(navigation.position, start)
  navigation.setSpeedLevel(11)
  navigation.update(1)
  assert.equal(navigation.position.z, -160)
  assert.equal(navigation.position.y, start.y + 160)
})

test('double Space switches modes and ground mode lands and jumps', () => {
  const navigation = createNavigation(true)
  navigation.press('Space', 1000)
  navigation.release('Space')
  navigation.press('Space', 1250)
  navigation.release('Space')
  assert.equal(navigation.flying, false)
  for (let frame = 0; frame < 180; frame++) navigation.update(1 / 60)
  assert.equal(navigation.position.y, 11.7)

  navigation.press('Space', 4500)
  navigation.update(.1)
  assert.ok(navigation.position.y > 11.7)
  navigation.release('Space')
  navigation.press('Space', 4700)
  assert.equal(navigation.flying, true)
})

test('wheel movement follows the center of the view in both directions', () => {
  const view = { ...start, yaw: -Math.PI / 2, pitch: -Math.PI / 6 }
  const navigation = new Navigation(view, true, ground, bounds)
  navigation.dolly(10)
  assert.ok(Math.abs(navigation.position.x - 20 * Math.cos(view.pitch)) < 1e-8)
  assert.ok(Math.abs(navigation.position.y - 20) < 1e-8)
  assert.ok(Math.abs(navigation.position.z) < 1e-8)
  navigation.dolly(-10)
  for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(navigation.position[axis] - view[axis]) < 1e-8)
})

test('wheel movement respects the road surface and a zero movement speed', () => {
  const view = { ...start, y: 11.7, pitch: -Math.PI / 4 }
  const navigation = new Navigation(view, false, ground, bounds)
  navigation.setSpeedLevel(0)
  navigation.dolly(10)
  assert.deepEqual(navigation.position, view)
  navigation.setSpeedLevel(4)
  navigation.dolly(10)
  assert.ok(navigation.position.z < -10)
  assert.equal(navigation.position.y, 11.7)
})

test('diagonal movement is normalized, turns follow the mouse, and clearing input stops movement', () => {
  const straight = createNavigation(true)
  const diagonal = createNavigation(true)
  straight.press('KeyW', 0)
  diagonal.press('KeyW', 0)
  diagonal.press('KeyD', 0)
  straight.update(1)
  diagonal.update(1)
  assert.ok(Math.abs(straight.position.z + Math.hypot(diagonal.position.x, diagonal.position.z)) < 1e-6)
  assert.ok(diagonal.position.x > 0)
  const x = diagonal.position.x
  const z = diagonal.position.z
  diagonal.clear()
  diagonal.look(300, -40000)
  diagonal.update(1)
  assert.equal(diagonal.position.x, x)
  assert.equal(diagonal.position.z, z)
  assert.ok(diagonal.position.yaw < 0)
  assert.ok(diagonal.position.pitch < Math.PI / 2)
})
