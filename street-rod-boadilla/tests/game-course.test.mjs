import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Vector3 } from 'three'
import { createRallyCar } from '../src/rally-car.ts'
import { createTrack } from '../src/track.ts'
import { createCourse, createDrive, engineRpm, requestShift, sampleCar, stepDrive, visibleClock } from '../src/game/course.ts'
import { drivingControls } from '../src/game/controls.ts'
import { placeCar } from '../src/game/vehicle.ts'

const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))
const course = createCourse(track)
const dt = 1 / 120
const throttle = { throttle: true, brake: false, steer: 0 }

test('engine flares before the launch clutch locks, then falls back to idle', () => {
  assert.ok(engineRpm({ speed: 30, gear: 1 }) > 10000)
  const drive = createDrive(course)
  drive.gear = 1
  assert.equal(engineRpm(drive), 900)
  for (let i = 0; i < 24; ++i) stepDrive(course, drive, throttle, dt)
  assert.ok(engineRpm(drive) > 2500 && drive.speed * 3.6 < 10)
  for (let i = 0; i < 120; ++i) stepDrive(course, drive, { ...throttle, brake: true }, dt)
  assert.equal(drive.speed, 0)
  assert.equal(Math.round(engineRpm(drive)), 900)
})

test('the Palace crossing finishes Track 1 at the actual crossing time', () => {
  for (const lateral of [-2, 2]) {
    const drive = createDrive(course)
    requestShift(drive, 1)
    while (drive.startedAt === undefined) stepDrive(course, drive, throttle, dt)
    const { point: [x, z], direction: [dx, dz] } = track.finish
    drive.point = [x - dx * .05 - dz * lateral, z - dz * .05 + dx * lateral]
    drive.heading = Math.atan2(dz, dx)
    drive.speed = 10
    const time = drive.activeTime
    stepDrive(course, drive, throttle, dt)
    assert.ok(drive.finishedAt > time && drive.finishedAt < time + dt)
    assert.equal(drive.speed, 0)
    assert.ok(Math.hypot(drive.point[0] - x + dz * lateral, drive.point[1] - z - dx * lateral) < 1e-8)
    assert.equal(visibleClock('practice', drive), drive.finishedAt - drive.startedAt)
    assert.equal(visibleClock('race', drive), drive.finishedAt - drive.startedAt)
    const finished = { ...drive }
    stepDrive(course, drive, throttle, dt)
    assert.deepEqual(drive, finished)
  }
})

test('finish timing requires a started run and a forward crossing within its width', () => {
  const { point: [x, z], direction: [dx, dz] } = track.finish
  for (const [startedAt, direction, lateral] of [[undefined, 1, 0], [1, -1, 0], [1, 1, 20]]) {
    const drive = createDrive(course)
    drive.gear = 1
    drive.startedAt = startedAt
    drive.activeTime = 5
    drive.point = [x - dx * .05 * direction - dz * lateral, z - dz * .05 * direction + dx * lateral]
    drive.heading = Math.atan2(dz * direction, dx * direction)
    drive.speed = 10
    stepDrive(course, drive, throttle, dt)
    assert.equal(drive.finishedAt, undefined)
    assert.ok(drive.speed > 10)
  }
})

test('a course requires all checkpoints in order before the finish', () => {
  const route = createCourse(createTrack({
    version: 1, name: 'Test course', points: [[0, 0], [30, 0]], checkpoints: [10, 20],
  }))
  const drive = createDrive(route)
  requestShift(drive, 1)
  while (drive.startedAt === undefined) stepDrive(route, drive, throttle, dt)
  for (const [x, expected] of [[20, 0], [30, 0], [10, 1], [30, 1], [20, 2], [30, 2]]) {
    drive.point = [x - .05, 0]
    drive.speed = 10
    stepDrive(route, drive, throttle, dt)
    assert.equal(drive.checkpoint, expected)
    if (x !== 30 || expected !== 2) assert.equal(drive.finishedAt, undefined)
  }
  assert.ok(drive.finishedAt > drive.startedAt)
})

test('clock waits for the crossing, hides live practice time, and resets per run', () => {
  const drive = createDrive(course)
  for (let i = 0; i < 360; i++) stepDrive(course, drive, { ...throttle, brake: true }, dt)
  assert.deepEqual(drive.point, createDrive(course).point)
  assert.equal(drive.startedAt, undefined)
  assert.equal(visibleClock('race', drive), undefined)
  requestShift(drive, 1)
  while (drive.startedAt === undefined) stepDrive(course, drive, throttle, dt)
  assert.ok(drive.startedAt > 3)
  assert.ok(visibleClock('race', drive) >= 0)
  assert.equal(visibleClock('practice', drive), undefined)
  const reset = createDrive(course)
  const { point: [x, z], direction: [dx, dz] } = track.start
  assert.deepEqual(sampleCar(reset).point, [x - 4 * dx, z - 4 * dz])
  assert.equal(reset.activeTime, 0)
  assert.equal(reset.gear, 0)
  assert.equal(reset.steering, 0)
  assert.equal(reset.startedAt, undefined)
})

test('a brief limiter touch cycles combustion without damage and brake wins over throttle', () => {
  const drive = createDrive(course)
  requestShift(drive, 1)
  let cuts = 0
  for (let i = 0; i < 300; i++) {
    const cut = drive.limiterCut
    stepDrive(course, drive, throttle, dt)
    if (!cut && drive.limiterCut) cuts++
  }
  assert.ok(cuts > 1)
  assert.equal(drive.damage, 0)
  assert.ok(drive.speed * 3.6 > 61 && drive.speed * 3.6 < 65)
  for (let i = 0; i < 240; i++) stepDrive(course, drive, { ...throttle, brake: true }, dt)
  assert.equal(drive.speed, 0)
})

test('Space works with both steering layouts and clears on release, blur and pause', () => {
  function send(target, type, fields) {
    return target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields))
  }
  const lifecycle = new AbortController()
  const window = new EventTarget()
  const document = new EventTarget()
  const canvas = new EventTarget()
  const original = [globalThis.window, globalThis.document]
  Object.assign(globalThis, { window, document })
  try {
    const controls = drivingControls(canvas, lifecycle.signal, {
      acceptsKeys: () => true, escape: () => {},
    })
    send(window, 'keydown', { code: 'KeyW' })
    assert.equal(controls.read().throttle, true)
    send(window, 'keydown', { code: 'KeyA' })
    assert.equal(controls.read().steer, -1)
    send(window, 'keyup', { code: 'KeyA' })
    send(window, 'keydown', { code: 'KeyD' })
    assert.equal(controls.read().steer, 1)
    assert.equal(send(window, 'keydown', { code: 'Space' }), false)
    assert.deepEqual(controls.read(), { throttle: true, brake: false, steer: 1, handbrake: true })
    send(window, 'keyup', { code: 'Space' })
    assert.equal(controls.read().handbrake, false)
    send(window, 'keydown', { code: 'Space' })
    send(window, 'blur', {})
    assert.equal(controls.read().throttle, false)
    assert.equal(controls.read().steer, 0)
    assert.equal(controls.read().handbrake, false)
    send(window, 'keydown', { code: 'ArrowLeft' })
    send(window, 'keydown', { code: 'ArrowDown' })
    send(window, 'keydown', { code: 'Space' })
    assert.deepEqual(controls.read(), { throttle: false, brake: true, steer: -1, handbrake: true })
    controls.clear()
    assert.equal(controls.read().handbrake, false)
    lifecycle.abort()
    send(window, 'keydown', { code: 'ArrowUp' })
    assert.equal(controls.read().throttle, false)
  } finally {
    Object.assign(globalThis, { window: original[0], document: original[1] })
    lifecycle.abort()
  }
})

test('wheel contacts follow the ground and reset when the car leaves a slope', () => {
  const car = createRallyCar()
  const radius = car.wheels[0].pivot.position.y
  const ground = (x, z) => 100 + .14 * x - .12 * z + .018 * Math.sin(x + z)
  const direction = [.8, -.6]
  for (let i = 0; i < 10; i++) placeCar(car, radius, ground, [0, 0], direction)
  for (const { pivot } of car.wheels) {
    const contact = car.group.localToWorld(new Vector3(pivot.position.x, pivot.position.y - radius, pivot.position.z))
    assert.ok(Math.abs(contact.y - ground(contact.x, contact.z)) < .012)
  }
  const nose = new Vector3(0, 0, -1).applyQuaternion(car.group.quaternion)
  assert.ok(Math.abs(nose.x / Math.hypot(nose.x, nose.z) - .8) < .001)
  placeCar(car, radius, () => 101, [0, 0], direction)
  assert.deepEqual(car.wheels.map(({ pivot }) => pivot.position.y), [radius, radius, radius, radius])
  car.setSteering(.25)
  car.roll(2)
  assert.deepEqual(car.wheels.map(({ pivot }) => pivot.rotation.y), [.25, .25, 0, 0])
  assert.ok(car.wheels.every(({ axle }) => axle.rotation.x < 0))
})

test('a start signal starts the clock on time, whether the car waits or goes early', () => {
  for (const input of [{ throttle: false, brake: false, steer: 0 }, throttle]) {
    const drive = createDrive(course)
    drive.signalAt = 3
    requestShift(drive, 1)
    for (let i = 0; i < 360; ++i) stepDrive(course, drive, input, dt)
    assert.equal(drive.startedAt, undefined)
    assert.equal(visibleClock('race', drive), undefined)
    assert.equal(drive.speed > 1, input.throttle, 'the signal never holds the car')
    stepDrive(course, drive, input, dt)
    assert.equal(drive.startedAt, 3)
    assert.equal(visibleClock('race', drive), drive.activeTime - 3)
  }
})

test('a checkpoint crossed before the start signal still counts', () => {
  const near = { ...course, checkpoints: [{ ...course.start, point: course.start.point.map((v, i) => v + 2 * course.start.direction[i]) }] }
  const drive = createDrive(near)
  drive.signalAt = 30
  requestShift(drive, 1)
  for (let i = 0; i < 1200; ++i) stepDrive(near, drive, throttle, dt)
  assert.equal(drive.checkpoint, 1)
  assert.equal(drive.startedAt, undefined)
})
