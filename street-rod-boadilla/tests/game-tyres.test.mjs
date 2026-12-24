import assert from 'node:assert/strict'
import test from 'node:test'
import { blowEngine, createDrive, stepDrive } from '../src/game/course.ts'
import { bit } from '../src/game/failure.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createSkidMarks } from '../src/game/skid-marks.ts'
import { tyreLevels } from '../src/game/sound.ts'

const gate = x => ({ point: [x, 0], direction: [1, 0] })
const course = { start: gate(4), checkpoints: [], finish: gate(1000) }
const coast = { throttle: false, brake: false, steer: 0 }
const slide = { ...coast, handbrake: true }

function rolling(ground) {
  const car = createDrive(course, ground)
  car.speed = car.forwardSpeed = 24
  return car
}

test('tyre scrub builds into a stronger squeal with speed and slip, and stops at rest', () => {
  const hard = tyreLevels(1, 24)
  for (const light of [tyreLevels(.25, 24), tyreLevels(1, 6)]) {
    assert.ok(hard.scrub > light.scrub && light.scrub > 0)
    assert.ok(hard.squeal / hard.scrub > light.squeal / light.scrub)
  }
  for (const silent of [tyreLevels(1, 0), tyreLevels(0, 24)]) {
    assert.equal(silent.scrub + silent.squeal, 0)
  }
})

test('only slipping contacts contribute to skid, including lateral slip without wheel lock', () => {
  const car = rolling()
  stepDrive(course, car, coast, tickSeconds)
  assert.deepEqual(car.wheels.map(w => w.skid), [0, 0, 0, 0])
  for (let i = 0; i < 30; i++) stepDrive(course, car, slide, tickSeconds)
  assert.deepEqual(car.wheels.map(w => w.skid), [0, 0, 1, 1])
  car.ground = () => NaN
  stepDrive(course, car, slide, tickSeconds)
  assert.equal(car.skid, 0)
  const sideways = rolling()
  sideways.sideslip = .3
  stepDrive(course, sideways, coast, tickSeconds)
  assert.ok(sideways.wheels.every(w => w.slip === 0 && w.skid > .8))
  assert.equal(sideways.skid, Math.max(...sideways.wheels.map(w => w.skid)))
})

test('rubber tracks follow only the locked rears and conform to the driving surface', () => {
  const marks = createSkidMarks()
  const ground = (x, z) => 12 + .03 * x + .08 * z
  const car = rolling(ground)
  function run(input) {
    for (let i = 0; i < 30; i++) {
      stepDrive(course, car, input, tickSeconds)
      marks.update(car)
    }
  }
  run(coast)
  const { geometry } = marks.mesh
  assert.equal(geometry.drawRange.count, 0)
  run(slide)
  const position = geometry.attributes.position
  const vertices = geometry.drawRange.count / 6 * 4
  assert.ok(vertices > 80)
  for (let i = 0; i < vertices; i++) {
    const x = position.getX(i), z = position.getZ(i)
    assert.ok(Math.abs(Math.abs(z) - .754) < .13)
    const clearance = position.getY(i) - ground(x, z)
    assert.ok(clearance > 0 && clearance < .025)
  }
  assert.ok(Math.abs(position.getX(vertices - 1) - (car.point[0] - 1.22)) < .001)
  assert.ok(position.getZ(vertices - 1) * position.getZ(vertices - 5) < 0)
  marks.dispose()
})

test('a seized engine draws rubber from the front wheels only while the clutch is closed', () => {
  const marks = createSkidMarks()
  const car = rolling()
  car.gear = 3
  blowEngine(car, bit.seize, .5)
  function run(input) {
    for (let i = 0; i < 30; i++) {
      stepDrive(course, car, input, tickSeconds)
      marks.update(car)
    }
  }
  run({ ...coast, clutch: true })
  const { geometry } = marks.mesh
  assert.equal(geometry.drawRange.count, 0)
  run(coast)
  const { position } = geometry.attributes
  const vertices = geometry.drawRange.count / 6 * 4
  assert.ok(vertices > 20)
  assert.ok(Math.abs(position.getX(vertices - 1) - (car.point[0] + 1.22)) < .001)
  assert.ok(position.getZ(vertices - 1) * position.getZ(vertices - 5) < 0)
  marks.dispose()
})

test('marks break across missing contacts, expire, reuse bounded geometry and reset cleanly', () => {
  const marks = createSkidMarks()
  const { geometry, material } = marks.mesh
  const car = rolling()
  const wheel = car.wheels[0]
  wheel.skid = 1
  function move() {
    car.point[0] += .3
    car.activeTime += tickSeconds
    marks.update(car)
    return geometry.drawRange.count
  }
  assert.equal(move(), 0)
  assert.equal(move(), 6)
  for (const [object, key, value] of [[car, 'airborne', true], [wheel, 'contact', false], [wheel, 'load', 0],
    [wheel, 'recovering', true], [wheel, 'skid', 0], [car, 'ground', () => NaN]]) {
    const previous = object[key]
    const before = geometry.drawRange.count
    object[key] = value
    assert.equal(move(), before)
    object[key] = previous
    assert.equal(move(), before)
    assert.equal(move(), before + 6)
  }
  const capacity = geometry.index.count
  for (let i = 0; i < capacity / 6 + 10; i++) move()
  assert.equal(geometry.drawRange.count, capacity)
  assert.equal(geometry.attributes.position.data.updateRanges.length, 1)
  wheel.skid = 0
  car.activeTime += 30
  assert.equal(move(), 0)
  wheel.skid = 1
  move()
  move()
  marks.clear()
  assert.equal(move(), 0)
  const disposed = []
  for (const resource of [geometry, material]) resource.addEventListener('dispose', () => disposed.push(resource))
  marks.dispose()
  assert.equal(disposed.length, 2)
})

test('folded front wheels leave rubber on both sides', () => {
  const marks = createSkidMarks()
  const car = rolling()
  blowEngine(car, bit.bonnetBlast, .8)
  for (let i = 0; i < 90; i++) {
    stepDrive(course, car, coast, tickSeconds)
    marks.update(car)
  }
  const { drawRange, index, attributes: { position } } = marks.mesh.geometry
  const sides = new Set(Array.from({ length: drawRange.count }, (_, i) => Math.sign(position.getZ(index ? index.getX(i) : i))))
  assert.ok(sides.has(1) && sides.has(-1))
})
