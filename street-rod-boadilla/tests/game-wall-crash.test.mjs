import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, kinds } from '../src/game/collision.ts'
import { harmBit } from '../src/game/damage-outcomes.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'

const dt = 1 / 120, degrees = 180 / Math.PI
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }, gas = { ...coast, throttle: true }
const bits = Object.fromEntries(kinds.wall.outcomes.map(({ id, bit }) => [id, bit]))

// Drive square into a wall, forwards or in reverse, and watch.
function crash(kmh, { seed = 1, seconds = 6, plan = kmh >= 120 ? bits.breach : 0, input = coast, reverse = false, each } = {}) {
  const obstacles = createObstacles(), speed = kmh / 3.6
  obstacles.add({ kind: 'wall', at: [-80, 0], to: [80, 0], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9 })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), {
    point: [0, -3], heading: reverse ? -Math.PI / 2 : Math.PI / 2, speed, forwardSpeed: reverse ? -speed : speed, vz: speed, gear: reverse ? 0 : 4, crashPlan: plan,
  })
  // This is about how the car moves. A dead engine or a lost wheel is a matter for the damage suite.
  car.harm.plan = harmBit.lensCracked
  let steepest = 0, turned = 0, nearest = Infinity, last = car.heading, over = 0
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    steepest = Math.max(steepest, Math.abs(car.pitch) * degrees)
    over = Math.max(over, Math.abs(car.roll) * degrees)
    turned += Math.abs(car.heading - last) < 1 ? car.heading - last : 0
    last = car.heading
    nearest = Math.min(nearest, -car.point[1])
    each?.(car, i)
  }
  return { car, steepest, turned: Math.abs(turned) * degrees, nearest, over }
}

test('square on, a hit dips the nose, a crash lifts the tail and a wreck throws it high', () => {
  const [hit, crashed, harder, wreck] = [45, 70, 110, 170].map(kmh => Array.from({ length: 12 }, (_, i) => crash(kmh, { seed: i + 1 }).steepest).sort((a, b) => a - b))
  assert.ok(hit.at(-1) < 8, `${hit.at(-1)}°`)
  assert.ok(crashed[0] > 9 && crashed.at(-1) < 25, crashed.join())
  assert.ok(harder[0] > crashed[0] + 5)
  assert.ok(wreck[0] > 24 && wreck.at(-1) > 55, wreck.join())
})

test('a crash comes down on its wheels a metre or two from the wall and can drive on', () => {
  for (const kmh of [65, 90, 115]) {
    const { car } = crash(kmh, { seed: 3 })
    assert.equal(car.flight.flying, false)
    assert.ok(Math.abs(car.pitch) < .02 && Math.abs(car.roll) < .02)
    assert.ok(-car.point[1] > 2.4 && -car.point[1] < 5, `${-car.point[1]} m`)
    car.gear = -1
    const [, z] = car.point
    for (let i = 0; i < 240; i++) stepDrive(course, car, gas, dt)
    assert.ok(car.point[1] < z - 2, 'it backs away')
  }
})

test('wrecks end in different ways, and none of them stays on its nose or in the wall', () => {
  let nose = 0, roof = 0, spun = 0, wheels = 0
  for (let seed = 1; seed <= 40; seed++) {
    const { car, steepest, turned, nearest, over } = crash(150, { seed, seconds: 8 })
    assert.ok(nearest > .4, `seed ${seed}, ${nearest} m`)
    assert.ok(Math.abs(car.pitch) < .6, `seed ${seed} stands at ${car.pitch * degrees}°`)
    if (steepest > 50) nose++
    if (over > 150) roof++
    else if (turned > 60) spun++
    if (!car.flight.flying) wheels++
  }
  assert.ok(nose >= 8 && roof >= 3 && spun >= 4 && wheels >= 24, [nose, roof, spun, wheels].join())
})

test('in reverse the nose goes up instead', () => {
  let highest = 0
  const { car } = crash(90, { reverse: true, each: ({ pitch }) => { highest = Math.max(highest, pitch * degrees) } })
  assert.ok(highest > 10, `${highest}°`)
  assert.equal(car.flight.flying, false)
})

test('a car stuck in a wall spins its wheels, goes nowhere and keeps its engine', () => {
  const { car } = crash(160, { plan: bits.embed, seconds: 1 })
  assert.ok(car.pinned > 0)
  const spot = [...car.point], spin = car.wheels.map(wheel => wheel.spin)
  assert.ok(-spot[1] < 2.05, 'its nose is in the wall')
  for (let i = 0; i < 120 * 30; i++) stepDrive(course, car, { ...gas, steer: i % 400 < 200 ? 1 : -1 }, dt)
  assert.deepEqual([...car.point], spot)
  assert.equal(car.speed, 0)
  assert.equal(car.failures, 0)
  assert.equal(car.engineFailed, false)
  car.wheels.forEach((wheel, i) => assert.equal(Math.abs(wheel.spin - spin[i]) > 10, wheel.ahead > 0))
})

test('only a car that goes in straight gets stuck, about one wreck in ten', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'wall', at: [-80, 0], to: [80, 0], radius: .15, base: 0, bottom: 0, top: 15 })
  const car = Object.assign(createDrive(course, undefined, 1, obstacles), { point: [-3, -4], heading: 55 / degrees, speed: 55, forwardSpeed: 55, vx: 55 * Math.cos(55 / degrees), vz: 55 * Math.sin(55 / degrees), gear: 5, crashPlan: bits.embed })
  for (let i = 0; i < 60; i++) stepDrive(course, car, coast, dt)
  assert.equal(car.pinned, 0)
  let stuck = 0
  for (let seed = 1; seed <= 600; seed++) if (crash(150, { seed, plan: 0, seconds: .2 }).car.pinned) stuck++
  assert.ok(stuck > 35 && stuck < 90, `${stuck} of 600`)
})

test('the same drive crashes the same way', () => {
  const [a, b] = [1, 2].map(() => crash(170, { seed: 11 }).car)
  assert.deepEqual([a.point, a.heading, a.flight], [b.point, b.heading, b.flight])
})
