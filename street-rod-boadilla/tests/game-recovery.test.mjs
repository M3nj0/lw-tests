import assert from 'node:assert/strict'
import test from 'node:test'
import { takeOff } from '../src/game/chassis.ts'
import { createObstacles, letFall } from '../src/game/collision.ts'
import { createDrive, lockedRpm, stepDrive } from '../src/game/course.ts'
import { protectionSeconds, recoveryVisible } from '../src/game/recovery.ts'
import { createTerrainMap } from '../src/game/surfaces.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, finish: { point: [1000, 0], direction: [1, 0] }, checkpoints: [] }
const coast = { throttle: false, brake: false, steer: 0 }

function hatch({ speed = 0, obstacles, terrain, grace = 0 } = {}) {
  const drive = createDrive(course, () => 0, 1, obstacles, terrain)
  assert.equal(drive.collisionGrace, 0)
  return Object.assign(drive, {
    collisionGrace: grace, gear: 3, rpm: Math.max(900, lockedRpm(speed, 3)),
    speed, forwardSpeed: speed, vx: speed,
  })
}

function run(drive, ticks, input = coast) {
  for (let i = 0; i < ticks; i++) stepDrive(course, drive, input, dt)
}

function wall(obstacles, x) {
  return obstacles.add({ kind: 'wall', at: [x, -10], to: [x, 10], base: 0, radius: .12, bottom: 0, top: 8 })
}

test('four 100 ms blinks finish as impact protection expires after exactly 180 ticks', () => {
  const drive = hatch({ speed: 12, grace: protectionSeconds })
  assert.equal(protectionSeconds, 1.5)
  assert.ok(recoveryVisible(drive.collisionGrace))
  const blinks = []
  let visible = true
  for (let tick = 1; tick <= 180; tick++) {
    run(drive, 1)
    if (tick === 179) assert.equal(recoveryVisible(drive.collisionGrace), false)
    if (!recoveryVisible(drive.collisionGrace)) {
      if (visible) blinks.push(0)
      blinks[blinks.length - 1]++
      assert.ok(drive.point[0] > 0)
    }
    visible = recoveryVisible(drive.collisionGrace)
    assert.equal(drive.collisionGrace > 0, tick < 180)
  }
  assert.deepEqual(blinks, [12, 12, 12, 12])
  assert.ok(visible)
})

test('the first protected tick still responds to steering, throttle and braking', () => {
  const drive = hatch({ speed: 14, grace: protectionSeconds })
  const plain = hatch({ speed: 14 })
  const gas = { throttle: true, brake: false, steer: -1 }
  run(drive, 1, gas)
  run(plain, 1, gas)
  assert.ok(drive.steering > 0 && drive.throttle > 0)
  assert.equal(drive.speed, plain.speed)
  assert.deepEqual(drive.point, plain.point)
  const brake = { throttle: false, brake: true, steer: 1 }
  const before = drive.speed
  run(drive, 15, brake)
  run(plain, 15, brake)
  assert.ok(drive.steering < 0 && drive.speed < before)
  assert.deepEqual(drive.point, plain.point)
})

test('walls stay in the map and become solid again immediately after recovery', () => {
  const obstacles = createObstacles()
  const near = wall(obstacles, 5), far = wall(obstacles, 30.48)
  const drive = hatch({ speed: 20, obstacles, grace: protectionSeconds })
  run(drive, 180)
  assert.ok(drive.point[0] > 28 && drive.point[0] < 31)
  assert.equal(drive.contactCount, 0)
  assert.equal(obstacles.size, 2)
  assert.ok(obstacles.get(near) && obstacles.get(far))
  run(drive, 1)
  assert.ok(drive.contacts.some(contact => contact.obstacle === far))
})

test('the hatch passes a wall in flight while gravity and landing still apply', () => {
  const obstacles = createObstacles()
  wall(obstacles, 5)
  const drive = hatch({ speed: 20, obstacles, grace: protectionSeconds })
  const plain = hatch({ speed: 20, obstacles })
  for (const car of [drive, plain]) {
    car.bodyY = 3
    takeOff(car)
    run(car, 48)
  }
  assert.ok(plain.contactCount > 0)
  assert.equal(drive.contactCount, 0)
  assert.ok(drive.flight.flying && drive.point[0] > 7 && drive.bodyY < 3 && drive.verticalSpeed < 0)
  assert.ok(Math.abs(drive.collisionGrace - 1.1) < 1e-8)
  run(drive, 120)
  assert.ok(!drive.flight.flying && drive.landingCount >= 1)
})

test('a raised kerb lifts the wheels only after protection expires', () => {
  const terrain = createTerrainMap([], [
    [[5, -8], [5, 8]], [[20, -8], [20, 8]],
  ])
  const drive = hatch({ speed: 10, terrain, grace: protectionSeconds })
  run(drive, 180)
  assert.equal(drive.kerbCount, 0)
  assert.ok(drive.point[0] > 13 && drive.wheels.every(wheel => wheel.contact))
  run(drive, 85)
  assert.ok(drive.kerbCount > 0)
})

test('falling debris passes through the protected hatch and keeps falling', () => {
  const drive = hatch({ grace: protectionSeconds })
  const plain = hatch()
  for (const car of [drive, plain]) {
    letFall(car, 'masonry', -1, { x: 0, y: 1.6, z: 0, half: .1, radius: .1 },
      { wait: 0, aimAhead: 0, aimRight: 0, spin: 0 })
    run(car, 70)
  }
  const [stone] = drive.loose
  assert.ok(stone.y < .5 && stone.bounces > 0)
  assert.equal(drive.contactCount, 0)
  assert.ok(plain.contactCount > 0)
})
