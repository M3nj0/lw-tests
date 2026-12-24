import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, crashTier, footprint, heightBand, kinds, tiers, zoneAt, zones } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { approach, stageImpact, stageSpeeds } from '../src/game/dev/crash-stage.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }
const radius = .15

function field(...points) {
  const obstacles = createObstacles()
  for (const at of points) obstacles.add({ kind: 'bollard', at, radius, base: 0, bottom: 0, top: .64 })
  return obstacles
}

function rolling(kmh, obstacles, seed = 1, slip = 0) {
  const car = createDrive(course, undefined, seed, obstacles)
  car.speed = car.forwardSpeed = kmh / 3.6
  car.sideslip = slip
  return car
}

function run(car, ticks, input = coast, each) {
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

// The gap between the car and a bollard, negative when they overlap.
function gap({ point: [x, z], heading }, [px, pz]) {
  const cos = Math.cos(heading), sin = Math.sin(heading)
  const ahead = (px - x) * cos + (pz - z) * sin, right = (pz - z) * cos - (px - x) * sin
  return Math.hypot(Math.max(0, Math.abs(ahead) - footprint.length), Math.max(0, Math.abs(right) - footprint.width)) - radius
}

const staged = (zone, kmh, seed = 1) => {
  const stage = stageImpact(zone, kmh, radius)
  const at = [stage.ahead, stage.right], obstacles = field(at)
  const car = rolling(stage.speed * 3.6, obstacles, seed, stage.sideslip)
  car.point = [0, 0]
  if (stage.reverse) car.forwardSpeed = -car.speed
  return { car, at, obstacles }
}

test('no speed, angle or offset lets a bollard slip through the car', () => {
  for (const kmh of [30, 90, 220]) for (const slip of [0, .3, -.8]) for (let i = 0; i < 40; i++) {
    const offset = -1.6 + i * .08
    const at = [5 + Math.sin(slip) * -offset + 1.1, Math.sin(slip) * 6 + offset]
    const obstacles = field(at)
    const car = rolling(kmh, obstacles, 1, slip)
    car.point = [0, 0]
    run(car, 60, coast, () => { if (obstacles.get(1) && !car.contacts.some(({ outcome }) => outcome > 2)) assert.ok(gap(car, at) > -.01, `${kmh} km/h, slip ${slip}, offset ${offset}: ${gap(car, at)}`) })
  }
})

test('a contact names the zone of the car, the height and the tier', () => {
  for (const zone of zones) for (const tier of tiers) {
    const { car } = staged(zone, stageSpeeds[tier])
    run(car, 60)
    const [contact] = car.contacts
    assert.equal(contact?.zone, zone, `${zone} ${tier}`)
    assert.equal(contact.tier, tier, `${zone} at ${contact.closing * 3.6}`)
    assert.equal(contact.band, 'bumper')
    assert.equal(contact.kind, 'bollard')
    assert.ok(Math.abs(Math.hypot(contact.normalAhead, contact.normalRight) - 1) < 1e-9)
    const { ahead, right } = contact
    assert.ok(Math.abs(Math.max(Math.abs(ahead) / footprint.length, Math.abs(right) / footprint.width) - 1) < 1e-9, 'on the outline')
  }
})

test('the tiers, zones and height bands change where the plan says', () => {
  const at = kmh => crashTier(kmh / 3.6)
  assert.deepEqual([0, 19.9, 20.1, 59.9, 60.1, 119.9, 120.1, 300].map(at),
    ['scrape', 'scrape', 'hit', 'hit', 'crash', 'crash', 'wreck', 'wreck'])
  assert.deepEqual([[2, 0], [2, .8], [2, -.8], [0, .9], [0, -.9], [-2, .8], [-2, -.8], [-2, 0]].map(([a, r]) => zoneAt(a, r)),
    ['front', 'front-right', 'front-left', 'right', 'left', 'rear-right', 'rear-left', 'rear'])
  assert.deepEqual([[0, .2], [0, .64], [0, 4], [.9, 1.1], [1.9, 2.4]].map(([a, b]) => heightBand(a, b)),
    ['under', 'bumper', 'bumper', 'body', 'above'])
})

test('what the car clears does not touch it', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [6, 0], radius, base: 0, bottom: 1.9, top: 2.4 })
  obstacles.add({ kind: 'bollard', at: [12, 0], radius, base: 0, bottom: 0, top: .1 })
  assert.equal(run(rolling(50, obstacles), 240).contactCount, 0)
  const jumping = rolling(50, field([6, 0]))
  jumping.bodyY += 1.5
  jumping.verticalSpeed = 3
  run(jumping, 60)
  assert.equal(jumping.contactCount, 0)
})

test('the car never gains speed from a contact and its numbers stay finite', () => {
  for (const zone of zones) for (const kmh of [3, 14, 32, 55, 90, 150, 220]) for (const input of [coast, gas]) {
    const { car } = staged(zone, kmh)
    let speed = car.speed, count = 0
    run(car, 360, input, () => {
      if (car.contactCount > count) assert.ok(car.speed <= speed + .1, `${zone} ${kmh}: ${speed} to ${car.speed}`)
      count = car.contactCount
      speed = car.speed
      for (const value of [...car.point, car.heading, car.speed, car.sideslip, car.yawRate, car.vx, car.vz, car.bodyY, car.pitch, car.roll]) assert.ok(Number.isFinite(value))
      assert.ok(Math.abs(car.sideslip) < Math.PI / 2, `${zone} ${kmh}: slip ${car.sideslip}`)
    })
  }
})

test('an off-centre hit turns the car towards the bollard', () => {
  for (const [zone, side] of [['front-left', -1], ['front-right', 1]]) {
    const { car } = staged(zone, 32)
    const before = car.heading
    run(car, 60)
    assert.ok((car.heading - before) * side > .1, `${zone}: ${car.heading - before}`)
  }
  const { car } = staged('front', 32)
  run(car, 60)
  assert.ok(Math.abs(car.heading) < .15)
})

test('a slow car stops at a bollard, and pushing on neither moves it nor makes the car tremble', () => {
  const at = [6, 0], obstacles = field(at)
  const car = rolling(12, obstacles)
  car.gear = 1
  run(car, 360, gas)
  const { point, heading } = car
  run(car, 240, gas, () => {
    assert.ok(gap(car, at) > -.001 && gap(car, at) < .02)
    assert.ok(Math.hypot(car.point[0] - point[0], car.point[1] - point[1]) < .01 && Math.abs(car.heading - heading) < .01)
    assert.ok(car.speed < .1)
  })
  assert.equal(car.contactCount, 2, 'the blow, and one lasting contact after the bounce')
})

test('the crash generator has its own state, and a seed repeats its crash', () => {
  const crash = seed => {
    const { car } = staged('front-right', 150, seed)
    run(car, 120, gas)
    return JSON.stringify([car.contacts, car.point, car.heading, car.speed, car.crashRng])
  }
  assert.equal(crash(7), crash(7))
  assert.notEqual(crash(7), crash(8))
  const { car } = staged('front', 150, 7)
  const { rng } = car
  run(car, 60)
  assert.equal(car.rng, rng, 'the engine failures keep their numbers')
  assert.equal(car.failures, 0)
})

test('a drive without obstacles, or far from them, stays the same', () => {
  const drive = obstacles => {
    const car = rolling(80, obstacles)
    car.gear = 3
    run(car, 240, { ...gas, steer: 1 })
    return [car.point, car.heading, car.speed, car.bodyY]
  }
  assert.deepEqual(drive(field([500, 500])), drive(undefined))
})

test('the grid returns the neighbourhood of a point and follows walls across cells', () => {
  const obstacles = createObstacles()
  const near = obstacles.add({ kind: 'bollard', at: [1, 1], radius, base: 0, bottom: 0, top: .64 })
  const wall = obstacles.add({ kind: 'bollard', at: [-20, 5], to: [40, 35], radius: .2, base: 0, bottom: 0, top: 2 })
  const ids = (x, z) => obstacles.near(x, z, 1, []).map(({ id }) => id).sort()
  assert.deepEqual(ids(1, 1), [near])
  assert.deepEqual(ids(10, 20), [wall])
  assert.deepEqual(ids(-15, 30), [])
  assert.deepEqual(ids(200, 200), [])
  obstacles.remove(near)
  assert.deepEqual(ids(1, 1), [])
  assert.equal(obstacles.size, 1)
})

test('a wall stops the flank along its whole length', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [-10, 2], to: [60, 2], radius: .13, base: 0, bottom: 0, top: .84 })
  const car = rolling(60, obstacles, 1, .2)
  car.point = [0, 0]
  run(car, 120, coast, () => assert.ok(car.point[1] < 2 - .13 - footprint.width + .3))
  assert.ok(car.contactCount >= 1 && car.contacts[0].incidence > .8)
  assert.ok(car.speed * 3.6 > 35, `a glancing wall lets the car go on: ${car.speed * 3.6}`)
})

test('each kind has fixed bits and an outcome for every speed', () => {
  for (const { outcomes } of Object.values(kinds)) {
    outcomes.forEach(({ index, bit }, i) => assert.ok(index === i && bit === 1 << i))
    for (let kmh = 0; kmh < 300; kmh++) assert.ok(outcomes.some(({ from, to, rare }) => !rare && kmh >= from && kmh < to))
  }
})

test('the lab finds the road 60 m before the bollards', () => {
  const legs = [{ lengthMeters: 200, sample: distance => ({ point: [distance, 0], direction: [1, 0] }) }]
  const { point } = approach(legs, [{ point: [150, 5] }, { point: [180, 5] }])
  assert.ok(150 - point[0] >= 60 && 150 - point[0] < 68)
})
