import assert from 'node:assert/strict'
import test from 'node:test'
import { energyOf, stepFlight, takeOff, toWorld } from '../src/game/chassis.ts'
import { createObstacles, kinds } from '../src/game/collision.ts'
import { coastOut, createDrive, stepDrive } from '../src/game/course.ts'
import { stageImpact, stageRow } from '../src/game/dev/crash-stage.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const radius = .15
const tear = kinds.bollard.outcomes.find(({ id }) => id === 'tear').bit

function plant(places) {
  const obstacles = createObstacles()
  for (const { ahead, right } of places) obstacles.add({ kind: 'bollard', at: [ahead, right], radius, base: 0, bottom: 0, top: .64 })
  return obstacles
}

function rolling(kmh, places = [], seed = 1) {
  const car = createDrive(course, undefined, seed, plant(places))
  car.point = [0, 0]
  car.speed = car.forwardSpeed = car.vx = kmh / 3.6
  return car
}

// A car in the air, with its nose up or its right side up by an angle, falling or turning.
function aloft({ height = 1, kmh = 0, aside = 0, pitch = 0, roll = 0, pitchRate = 0, rollRate = 0, yawRate = 0, climb = 0, places, seed } = {}) {
  const car = rolling(kmh, places, seed)
  Object.assign(car, { bodyY: height, pitch, roll, pitchRate, rollRate, yawRate, vz: aside, verticalSpeed: climb })
  takeOff(car)
  return car
}

function run(car, seconds, each, input = coast) {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

const numbers = car => [...car.point, car.bodyY, car.heading, car.pitch, car.roll, car.speed, car.vx, car.vz, car.verticalSpeed, car.yawRate, ...Object.values(car.flight).map(Number)]
const upright = car => Math.cos(car.pitch) * Math.cos(car.roll)

test('a flight never gains energy, however the car tumbles', () => {
  for (let seed = 0; seed < 40; seed++) {
    const wave = k => Math.sin(seed * 12.9898 + k * 78.233)
    const car = aloft({ height: 1.5 + wave(0), kmh: 90 + 80 * wave(1), aside: 12 * wave(2), pitch: 1.4 * wave(3), roll: 3 * wave(4), pitchRate: 4 * wave(5), rollRate: 6 * wave(6), yawRate: 3 * wave(7) })
    let energy = energyOf(car)
    run(car, 8, () => {
      if (!car.flight.flying) return
      const now = energyOf(car)
      // Pushing a corner out of the ground may lift the car by a few millimetres.
      assert.ok(now <= energy + .09, `${seed}: ${energy} to ${now}`)
      energy = now
    })
  }
})

test('in the air the car follows an arc, keeps its spin and ignores the pedals', () => {
  const fly = input => {
    const car = aloft({ height: 4, kmh: 120, climb: 3, rollRate: 1.2, yawRate: .5 })
    car.gear = 3
    return run(car, .6, undefined, input)
  }
  const car = fly(coast)
  assert.ok(car.flight.flying && Math.abs(car.rollRate - 1.2) < .3 && car.verticalSpeed < -2)
  assert.ok(car.wheels.every(({ offset, load, contact }) => offset < -.1 && !load && !contact), 'the wheels hang')
  const pushed = fly({ throttle: true, brake: false, steer: 1 }), braked = fly({ throttle: false, brake: true, steer: -1, handbrake: true })
  for (const other of [pushed, braked]) assert.deepEqual([other.point, other.bodyY, other.heading, other.roll], [car.point, car.bodyY, car.heading, car.roll])
  assert.ok(pushed.rpm > car.rpm, 'the engine revs free')
  assert.ok(pushed.wheels[0].spin !== car.wheels[0].spin)
})

test('a dropped car lands on its wheels, squats and stands', () => {
  for (const height of [.5, 1, 2.5]) for (const lean of [0, .15]) {
    const car = aloft({ height, pitch: lean, roll: -lean })
    let lowest = 0
    run(car, 4, () => { lowest = Math.min(lowest, car.bodyY) })
    assert.ok(!car.flight.flying && car.landingCount >= 1 && car.landingCount <= 2 && car.landingSpeed > 1.2, `${height}, ${lean}: ${car.landingCount}, ${car.landingSpeed}`)
    assert.ok(lowest < -.02, `it sinks into its springs: ${lowest}`)
    for (const value of [car.bodyY, car.pitch, car.roll, car.verticalSpeed, car.speed]) assert.ok(Math.abs(value) < .02, `${value}`)
  }
})

test('taking off and landing keep the place, the speed and the heading', () => {
  const car = rolling(110)
  Object.assign(car, { bodyY: .3, pitch: .2, roll: -.15, pitchRate: .4, rollRate: -.6, yawRate: .3, verticalSpeed: 2, heading: .4, vx: 28, vz: 9 })
  const before = { ...car, point: [...car.point] }
  takeOff(car)
  stepFlight(car, 1e-9)
  for (const key of ['bodyY', 'pitch', 'roll', 'pitchRate', 'rollRate', 'yawRate', 'verticalSpeed', 'heading', 'vx', 'vz']) assert.ok(Math.abs(car[key] - before[key]) < 1e-6, `${key}: ${before[key]} to ${car[key]}`)
  assert.ok(Math.hypot(car.point[0] - before.point[0], car.point[1] - before.point[1]) < 1e-6)
  let last, landed = false
  run(car, 3, () => {
    const now = [car.point[0], car.point[1], car.bodyY, car.heading, car.vx, car.vz]
    if (last && !car.flight.flying && !landed) {
      landed = true
      const [x, z, y, heading, vx, vz] = last
      assert.ok(Math.abs(now[2] - y) < .06 && Math.abs(now[3] - heading) < .03)
      assert.ok(Math.abs(Math.hypot(now[0] - x, now[1] - z) / dt - Math.hypot(vx, vz)) < 1)
      assert.ok(Math.hypot(now[4] - vx, now[5] - vz) < 1.5, `${vx}, ${vz} to ${now[4]}, ${now[5]}`)
    }
    last = now
  })
  assert.ok(landed)
})

test('a bollard under the nose lifts it, and a harder blow throws the whole car', () => {
  const vault = kmh => {
    const car = rolling(kmh, [stageImpact('front', kmh, radius)])
    car.crashPlan = tear
    let height = 0, nose = 0, front = 0, rear = 0, away = 0
    run(car, 3, () => {
      height = Math.max(height, car.bodyY)
      nose = Math.max(nose, car.pitch)
      front += !car.wheels[0].contact && !car.wheels[1].contact
      rear += !car.wheels[2].contact && !car.wheels[3].contact
      if (car.flight.flying) away += car.speed * dt
    })
    return { car, height, nose, front, rear, away }
  }
  const crash = vault(90), wreck = vault(150)
  assert.ok(crash.nose > .12 && crash.front > 20, `the nose jumps: ${crash.nose}, ${crash.front}`)
  assert.ok(wreck.height > .4 && wreck.nose > .3 && wreck.away > 15, `${wreck.height}, ${wreck.nose}, ${wreck.away}`)
  for (const { car, front, rear } of [crash, wreck]) assert.ok(front > rear && !car.flight.flying && upright(car) > .99 && car.speed > 15)
  assert.equal(vault(45).car.flight.launches, 0)
  // Backwards it is the tail that jumps.
  const { ahead, right } = stageImpact('rear', 120, radius), back = rolling(120, [{ ahead, right }])
  back.forwardSpeed = -back.speed
  let tail = 0
  run(back, 2, () => { tail = Math.min(tail, back.pitch) })
  assert.ok(tail < -.2)
})

test('every bollard of a row adds to the climb, and one under a corner rolls the car away from it', () => {
  const peak = places => {
    const car = rolling(150, places)
    let height = 0
    run(car, 1.2, () => { height = Math.max(height, car.flight.altitude) })
    return { height, hits: car.contactCount }
  }
  const row = stageRow(150, radius)
  const one = peak(row.slice(0, 1)), all = peak(row)
  assert.ok(all.hits > 1 && all.height > 1.3 * one.height, `${one.height}, ${all.height}`)
  for (const [zone, side] of [['front-left', -1], ['front-right', 1]]) {
    const car = rolling(150, [stageImpact(zone, 150, radius)])
    run(car, .6)
    assert.ok(side * car.roll > .3, `${zone}: ${car.roll}`)
  }
})

test('a car that crosses the finish in the air comes down and rolls to a stop', () => {
  const car = aloft({ height: 2, kmh: 90 }), short = { ...course, finish: { point: [4, 0], direction: [1, 0] } }
  car.startedAt = 0
  for (let i = 0; i < 60; i++) stepDrive(short, car, coast, dt)
  const time = car.finishedAt
  assert.ok(time > 0 && car.flight.flying)
  let ticks = 0
  while (coastOut(car, dt) && ticks < 2000) ticks++
  assert.ok(!car.flight.flying && car.speed === 0 && ticks < 1200 && Math.abs(car.bodyY) < .05)
  assert.equal(car.finishedAt, time)
})

test('the same seed and input give the same flight', () => {
  const flight = seed => JSON.stringify(numbers(run(rolling(190, stageRow(190, radius), seed), 5)))
  assert.equal(flight(3), flight(3))
  assert.notEqual(flight(3), flight(4))
})

test('a minute of tumbling leaves only finite numbers', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const car = aloft({ height: 6, kmh: 220, aside: 20, pitch: seed, roll: 2 * seed, pitchRate: 7, rollRate: -5, yawRate: 4, seed })
    run(car, 60, i => { if (i % 60 === 0) for (const value of numbers(car)) assert.ok(Number.isFinite(value)) })
    assert.ok(!car.flight.flying || car.flight.asleep, 'it comes to rest')
  }
})

test('a point of the car is in the same place for the springs and for the box', () => {
  const car = rolling(0)
  Object.assign(car, { bodyY: .5, pitch: .3, roll: -.2, heading: 1.1 })
  const before = toWorld(car, .8, 1.2, -1.7, {})
  takeOff(car)
  const after = toWorld(car, .8, 1.2, -1.7, {})
  for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(before[axis] - after[axis]) < 1e-9)
})
