import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bit, broadsideThrow, engineLife, failureMoment } from '../src/game/failure.ts'
import { comboBit, silence } from '../src/game/combos.ts'
import test from 'node:test'
import { bridgeCoordinates, correctedRoadElevation } from '../src/editor/corridor-profile.ts'
import { createTerrain } from '../src/editor/terrain.ts'
import { blowEngine, createCourse, createDrive, lockedRpm, requestShift, stepDrive } from '../src/game/course.ts'
import { createDrivingGround } from '../src/game/ground.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { createTrack } from '../src/track.ts'

const dt = 1 / 120
const straight = createCourse(createTrack({ version: 1, name: 'Straight', points: [[0, 0], [5000, 0]], checkpoints: [] }))
const throttle = { throttle: true, brake: false, steer: 0 }
const coast = { ...throttle, throttle: false }
const brake = { ...throttle, brake: true }

function driveTicks(car, ticks, input = throttle) {
  for (let i = 0; i < ticks; i++) stepDrive(straight, car, input, dt)
}

function rolling(kmh, gear = 5, course = straight, ground) {
  const car = createDrive(course, ground)
  car.speed = kmh / 3.6
  car.gear = gear
  car.rpm = lockedRpm(car.speed, gear)
  car.verticalSpeed = car.speed * Math.sin(car.pitch)
  return car
}

test('reverse propels the car backwards, reverses the steering response and rolls the wheels', () => {
  for (const steer of [-1, 1]) {
    const car = createDrive(straight)
    const start = car.point[0]
    requestShift(car, -1)
    driveTicks(car, 120)
    assert.ok(car.point[0] < start - 1 && car.vx < -3 && car.forwardSpeed < -3)
    assert.ok(car.speed * 3.6 < 20, 'reverse allows small corrections on a keyboard')
    assert.ok(car.speed > 0 && car.rpm > 900 && lockedRpm(car.forwardSpeed, -1) > 0)
    assert.ok(car.wheels.every(wheel => wheel.spin > 0))
    assert.equal(car.startedAt, undefined)
    driveTicks(car, 36, { ...throttle, steer })
    assert.ok(car.heading * steer < -.15 && car.point[1] * steer > 0)
    driveTicks(car, 240, brake)
    assert.equal(car.speed, 0)
  }
})

test('the short reverse gear reaches its own limiter on a long straight', () => {
  const car = createDrive(straight)
  requestShift(car, -1)
  let peak = 0
  for (let i = 0; i < 360; i++) {
    driveTicks(car, 1)
    peak = Math.max(peak, car.speed * 3.6)
  }
  assert.ok(peak > 38 && peak < 42)
  assert.ok(car.limiterExposure > 0 && car.damage === 0)
  assert.ok(car.point[0] < -20 && car.vx < 0 && car.forwardSpeed < 0)
})

test('direction changes are locked out at speed, including in neutral and with the clutch open', () => {
  const car = rolling(50, 2)
  requestShift(car, -1)
  assert.equal(car.gear, 2)
  driveTicks(car, 240, brake)
  requestShift(car, -1)
  driveTicks(car, 96)
  const speed = car.speed
  for (const clutch of [true, false]) {
    if (!clutch) requestShift(car, 0)
    requestShift(car, 1)
    assert.equal(car.gear, clutch ? -1 : 0)
    const before = car.point[0]
    driveTicks(car, 36, { ...coast, clutch })
    assert.ok(car.point[0] < before && car.vx < -speed * .9)
    assert.equal(car.clutch, 0)
  }
  driveTicks(car, 120, brake)
  requestShift(car, 1)
  driveTicks(car, 120)
  assert.ok(car.vx > 0)
})

test('a loaded tall gear bogs and pulses under throttle, then recovers on downshift', () => {
  function sample(car) {
    const rpm = [], acceleration = []
    for (let i = 0; i < 80; i++) {
      const speed = car.speed
      driveTicks(car, 1)
      rpm.push(car.rpm)
      acceleration.push((car.speed - speed) / dt)
    }
    return { rpm, acceleration }
  }
  for (const kmh of [0, 40]) {
    const car = rolling(kmh, 5)
    car.rpm = Math.max(900, car.rpm)
    driveTicks(car, 60)
    const { rpm, acceleration } = sample(car)
    assert.ok(Math.max(...rpm) < 1800)
    assert.ok(Math.max(...rpm) - Math.min(...rpm) > 150)
    assert.ok(Math.max(...acceleration) - Math.min(...acceleration) > .5)
    assert.ok(Math.min(...acceleration) < 0 && Math.max(...acceleration) > 0)
    assert.ok(car.speed * 3.6 < kmh + 4)
    requestShift(car, 1)
    driveTicks(car, 60)
    assert.ok(car.rpm > 2300 && car.speed * 3.6 > kmh + 6)
    assert.equal(car.damage, 0)
  }
})

test('spare revs at the start pull harder than a start from idle', () => {
  const [idle, revved] = [900, 7000].map(rpm => {
    const car = rolling(0, 1)
    car.rpm = rpm
    driveTicks(car, 24)
    return car
  })
  assert.ok(revved.speed > idle.speed * 1.8)
  assert.ok(revved.rpm > 5500, 'the clutch keeps slipping through the launch')
  assert.ok(revved.wheels[0].slip > .2 && idle.wheels[0].slip < .05, 'only spare revs spin the driven wheels')
  assert.ok(idle.rpm > 2500, 'the engine still flares from idle')
})

test('a change at crawling speed brakes the old direction before powering the new one', () => {
  for (const sign of [-1, 1]) {
    const car = createDrive(straight)
    car.speed = .4
    car.forwardSpeed = sign * car.speed
    requestShift(car, -sign)
    assert.equal(car.gear, -sign)
    driveTicks(car, 1)
    assert.ok(car.vx * sign > 0)
    for (let i = 0; i < 120 && car.speed > 0; i++) {
      driveTicks(car, 1)
      assert.ok(car.vx * sign >= 0)
    }
    assert.equal(car.speed, 0)
    driveTicks(car, 48)
    assert.ok(car.vx * sign < 0)
  }
})

test('a loaded fifth locks to the wheel speed below 3000 RPM and releasing the clutch takes time', () => {
  const car = rolling(72)
  driveTicks(car, 120)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, 5)) < 20)
  driveTicks(car, 30, { ...throttle, clutch: true })
  const revs = car.rpm
  driveTicks(car, 1)
  assert.ok(car.clutch < .25 && car.rpm > revs - 200)
  driveTicks(car, 48)
  assert.equal(car.clutch, 1)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, 5)) < 20)
})

test('a new run free-revs in neutral without moving until first gear engages', () => {
  const car = createDrive(straight, x => -.05 * x)
  const start = car.point
  assert.equal(car.gear, 0)
  assert.equal(car.rpm, 900)
  driveTicks(car, 60)
  assert.ok(car.rpm > 5000 && car.throttle > 0)
  for (let i = 0; i < 60 && !car.limiterCut; i++) driveTicks(car, 1)
  assert.ok(car.limiterCut)
  assert.equal(car.clutch, 0)
  assert.equal(car.speed, 0)
  assert.deepEqual(car.point, start)
  assert.equal(car.startedAt, undefined)
  assert.ok(car.wheels.every(w => w.spin === 0))
  driveTicks(car, 180, coast)
  assert.equal(car.rpm, 900)
  assert.equal(car.damage, 0)
  requestShift(car, 1)
  driveTicks(car, 180)
  assert.ok(car.speed > 5 && car.clutch > 0)
  assert.ok(car.startedAt > 0)
})

test('selecting neutral disconnects the engine while coasting, steering and braking', () => {
  const car = rolling(160)
  requestShift(car, 2)
  requestShift(car, 0)
  assert.equal(lockedRpm(car.speed, 0), 0)
  driveTicks(car, 120, { ...coast, steer: 1 })
  assert.equal(car.rpm, 900)
  assert.equal(car.damage, 0)
  assert.equal(car.clutch, 0)
  assert.ok(car.heading > 0 && car.speed > 0 && car.speed < 160 / 3.6)
  driveTicks(car, 600, brake)
  assert.equal(car.speed, 0)
})

test('a car left to roll in neutral stops soon, and revving the engine does not carry it further', () => {
  const rollOut = pedals => {
    const car = rolling(30, 0)
    let ticks = 0
    // Short blips keep the engine clear of the damage that sustained revs do.
    while (car.speed && ticks < 60 / dt) driveTicks(car, 1, pedals(ticks++))
    assert.ok(!car.engineFailed)
    return { time: ticks * dt, distance: car.point[0] }
  }
  const quiet = rollOut(() => coast), revved = rollOut(tick => tick % 120 < 30 ? throttle : coast)
  assert.ok(quiet.time > 30 && quiet.time < 40, `${quiet.time} s from 30 km/h`)
  assert.deepEqual(revved, quiet)
})

test('a rolling car gains resistance only below 29 km/h and off the brake, in proportion to its surface', () => {
  const lost = (kmh, gear, input, surface = 'asphalt') => {
    const car = rolling(kmh, gear)
    car.shiftTime = .16
    for (const wheel of car.wheels) wheel.surface = surfaceNumber[surface]
    const { speed } = car
    driveTicks(car, 1, input)
    return (speed - car.speed) / dt
  }
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`)
  const before = kmh => .015 * 9.81 + .47 * (kmh / 3.6) ** 2 / 1100
  for (const kmh of [29, 40, 90, 200]) for (const input of [coast, throttle]) near(lost(kmh, 0, input), before(kmh))
  for (const input of [coast, throttle]) {
    near(lost(14.4, 0, input), before(14.4) + .09)
    near(lost(3.6, 0, input), before(3.6) + .1575)
  }
  near(lost(14.4, 0, coast, 'grass') - lost(14.4, 0, coast), 6 * (.015 * 9.81 + .09))
  // In gear the throttle ends it, here before the clutch bites and the engine pulls.
  near(lost(14.4, 1, throttle), before(14.4))
  // Under the brake only the air tells two speeds on either side of the limit apart.
  near(lost(40, 0, brake) - lost(14.4, 0, brake), before(40) - before(14.4))
})

test('holding the lever frees the engine until release, even without changing gear', () => {
  const car = createDrive(straight)
  requestShift(car, 1)
  driveTicks(car, 120, { ...throttle, clutch: true })
  assert.equal(car.gear, 1)
  assert.equal(car.clutch, 0)
  assert.equal(car.speed, 0)
  assert.ok(car.rpm > 7300)
  driveTicks(car, 60)
  assert.ok(car.speed > 0 && car.clutch > 0)
  assert.equal(car.damage, 0)
  assert.equal(car.limiterExposure, 0)
})

test('the limiter allows a brief burst but sustained revs can destroy an uncoupled engine', () => {
  for (const clutch of [false, true]) {
    const car = createDrive(straight)
    car.failurePlan = bit.puff
    if (clutch) requestShift(car, 1)
    const input = { ...throttle, clutch }
    driveTicks(car, 210, input)
    assert.ok(car.limiterExposure > .8)
    assert.equal(car.damage, 0)
    driveTicks(car, 120, input)
    assert.ok(car.damage > 0 && !car.engineFailed)
    driveTicks(car, 1200, input)
    assert.ok(car.engineFailed && car.damage === 1)
    assert.equal(car.rpm, 0)
    requestShift(car, 1)
    driveTicks(car, 120)
    assert.equal(car.speed, 0)
  }
})

test('timely shifts deliver 220 km/h in fifth and sustain real travel without damage', () => {
  const car = createDrive(straight)
  requestShift(car, 1)
  const start = car.point[0]
  for (const [kmh, min, max] of [[60, 1.4, 2], [100, 3, 4], [160, 6, 8], [219.5, 0, 14]]) {
    while (car.speed * 3.6 < kmh && car.activeTime < max) {
      if (car.rpm >= 7400 && car.gear < 5 && !car.shiftTime) requestShift(car, car.gear + 1)
      driveTicks(car, 1)
    }
    assert.ok(car.activeTime >= min && car.activeTime <= max && car.speed * 3.6 >= kmh)
  }
  assert.equal(car.gear, 5)
  assert.ok(car.point[0] - start < 560)
  const cruise = car.point[0]
  for (let i = 1; i <= 1200; ++i) {
    driveTicks(car, 1)
    assert.ok(Math.abs(car.speed * 3.6 - 220) <= .5)
    if (i === 600) assert.ok(Math.abs(car.point[0] - cruise - 305.56) < 1)
  }
  assert.equal(car.damage, 0)
  assert.equal(car.skid, 0)
  assert.ok(Math.abs(car.rpm - 7178) < 1)
})

test('shifting disengages the clutch and drops RPM without removing momentum', () => {
  const car = rolling(92, 2)
  requestShift(car, 3)
  assert.equal(car.gear, 3)
  driveTicks(car, 6)
  assert.equal(car.clutch, 0)
  assert.ok(car.speed > 91 / 3.6)
  driveTicks(car, 20)
  assert.ok(car.rpm > 5200 && car.rpm < 5600)
  assert.equal(car.clutch, 1)
})

test('a short limiter touch is harmless, sustained abuse permanently disables only this engine', () => {
  const car = createDrive(straight)
  car.failurePlan = bit.puff
  requestShift(car, 1)
  for (let i = 0; i < 300 && !car.limiterCut; i++) driveTicks(car, 1)
  assert.ok(car.limiterCut)
  const cut = car.activeTime
  driveTicks(car, 120)
  const clean = { ...car, wheels: car.wheels.map(wheel => ({ ...wheel })) }
  requestShift(clean, 2)
  driveTicks(clean, 120)
  assert.equal(clean.damage, 0)
  assert.equal(clean.limiterExposure, 0)
  for (let i = 0; i < 1200 && !car.engineFailed; i++) driveTicks(car, 1)
  assert.ok(car.engineFailed && car.damage === 1)
  assert.equal(car.failureCause, 'limiter')
  assert.ok(car.activeTime - cut > 9 && car.activeTime - cut < 11)
  const speed = car.speed
  requestShift(car, 3)
  driveTicks(car, 240, { ...throttle, steer: -1 })
  assert.ok(car.speed > 0 && car.speed < speed && car.heading < 0)
  assert.equal(car.rpm, 0)
  driveTicks(car, 300, brake)
  assert.equal(car.speed, 0)
  assert.equal(createDrive(straight).damage, 0)
})

test('forecasting does no harm and one mechanical hit is applied at clutch bite', () => {
  for (const [kmh, gear, rpm, damage] of [[120, 3, 6948, 0], [160, 3, 9263, .51], [140, 2, 11285, 1]]) {
    const car = rolling(kmh)
    car.failurePlan = bit.puff
    assert.ok(Math.abs(lockedRpm(car.speed, gear) - rpm) < 3)
    assert.equal(car.damage, 0)
    requestShift(car, gear)
    driveTicks(car, 7, coast)
    assert.equal(car.damage, 0)
    driveTicks(car, 1, coast)
    assert.ok(Math.abs(car.damage - damage) < .02)
    assert.equal(car.engineFailed, damage === 1)
    assert.equal(car.failureCause, damage === 1 ? 'forced' : undefined)
    assert.ok(car.speed * 3.6 > kmh - 1)
    requestShift(car, gear)
    driveTicks(car, 12, coast)
    assert.ok(Math.abs(car.damage - damage) < .04)
  }
})

test('a bad shift keeps its cause through a delayed shutdown and the false-alarm combo', () => {
  const delayed = rolling(140)
  delayed.failurePlan = bit.geyser
  requestShift(delayed, 2)
  driveTicks(delayed, 8, coast)
  assert.equal(delayed.failures, bit.geyser)
  assert.equal(delayed.engineFailed, false)
  assert.equal(delayed.failureCause, 'forced')
  driveTicks(delayed, 190, coast)
  assert.equal(delayed.engineFailed, true)
  assert.equal(delayed.failureCause, 'forced')

  const alarm = rolling(180)
  alarm.failurePlan = bit.hollywood
  alarm.comboPlan = comboBit.falseAlarm
  requestShift(alarm, 1)
  driveTicks(alarm, 8, coast)
  assert.equal(alarm.engineFailed, true)
  assert.equal(alarm.held, bit.hollywood)
  assert.equal(alarm.failureCause, 'forced')
  driveTicks(alarm, Math.ceil(silence / dt) + 1, coast)
  assert.equal(alarm.held, 0)
  assert.ok(alarm.failures & bit.hollywood)
  assert.equal(alarm.failureCause, 'forced')

  const staged = createDrive(straight)
  blowEngine(staged, bit.hollywood, .8)
  assert.equal(staged.engineFailed, true)
  assert.equal(staged.failureCause, undefined)
})

test('braking wins over throttle and stops without reverse or creep', () => {
  for (const [kmh, min, max] of [[100, 25, 32], [200, 95, 120]]) {
    const car = rolling(kmh)
    const start = car.point[0]
    driveTicks(car, 600, brake)
    assert.equal(car.speed, 0)
    assert.ok(car.point[0] - start >= min && car.point[0] - start <= max)
    const stopped = car.point
    driveTicks(car, 60, brake)
    assert.deepEqual(car.point, stopped)
  }
})

test('full throttle still turns the path tightly, with a wider radius at speed', () => {
  for (const steer of [-1, 1]) {
    for (const [kmh, gear, min, max] of [[60, 2, 12, 21], [90, 3, 25, 40], [160, 4, 80, 125]]) {
      const car = rolling(kmh, gear)
      const start = car.point[0]
      driveTicks(car, 120, { ...throttle, steer })
      const [x, z] = car.point
      const radius = ((x - start) ** 2 + z ** 2) / (2 * z * steer)
      assert.ok(radius > min && radius < max, `${kmh} km/h turned with radius ${radius} m`)
      assert.ok((car.heading + car.sideslip) * steer > 18 * Math.PI / 180)
      assert.ok(car.speed * 3.6 > kmh - 10)
      const heading = car.heading
      driveTicks(car, 72)
      assert.ok(Math.abs(car.heading - heading) < .24)
      assert.ok(Math.abs(car.sideslip) < .03)
    }
  }
})

test('the handbrake locks the rear wheels and rotates into a recoverable slide on either side', () => {
  for (const steer of [-1, 1]) {
    const normal = rolling(80, 2), sliding = rolling(80, 2), foot = rolling(80, 2)
    driveTicks(normal, 72, { ...throttle, steer })
    driveTicks(sliding, 72, { ...throttle, steer, handbrake: true })
    driveTicks(foot, 72, { ...brake, steer })
    assert.ok(sliding.speed < normal.speed && sliding.speed > foot.speed)
    assert.ok((sliding.heading - normal.heading) * steer > .35)
    assert.ok(sliding.sideslip * -steer > .32 && Math.abs(sliding.sideslip) < .65)
    assert.ok(Math.abs(foot.sideslip) < Math.abs(sliding.sideslip))
    assert.ok(sliding.wheels.every(w => w.ahead > 0 ? Math.abs(w.slip) < .2 : w.slip < -.8))
    assert.ok(sliding.skid > .8)
    const exitSpeed = sliding.speed
    driveTicks(sliding, 18, { ...throttle, steer: -steer })
    driveTicks(sliding, 66)
    assert.ok(sliding.heading * steer > .2 && Math.abs(sliding.sideslip) < .04)
    assert.ok(sliding.speed > exitSpeed && sliding.skid === 0)
  }
  const straight = rolling(80, 2)
  driveTicks(straight, 120, { ...coast, handbrake: true })
  assert.equal(straight.heading, 0)
  assert.ok(straight.speed * 3.6 < 65 && straight.speed * 3.6 > 40)
})

test('a high-speed slide settles without a sudden change in travel direction on release', () => {
  const car = rolling(220)
  driveTicks(car, 120, { ...throttle, steer: 1, handbrake: true })
  assert.ok(car.sideslip < -.35 && car.heading < 1)
  for (let i = 0; i < 72; i++) {
    const direction = car.heading + car.sideslip
    driveTicks(car, 1)
    const turn = car.heading + car.sideslip - direction
    assert.ok(Math.abs(turn) < .006)
  }
  assert.ok(Math.abs(car.sideslip) < .03 && car.speed * 3.6 > 165)
})

test('brake steering breaks grip and countersteer recovers on either side', () => {
  for (const steer of [-1, 1]) {
    const car = rolling(90)
    let skid = 0, slip = 0
    for (let i = 0; i < 216; i++) {
      driveTicks(car, 1, { throttle: false, brake: i < 42, steer: i < 72 ? steer : i < 96 ? -steer : 0 })
      skid = Math.max(skid, car.skid)
      slip = Math.max(slip, -steer * car.sideslip * 180 / Math.PI)
    }
    assert.ok(slip > 10 && slip < 25 && skid > .5)
    assert.ok(Math.abs(car.sideslip) < 5 * Math.PI / 180)
    assert.equal(car.skid, 0)
  }
  const car = rolling(180)
  driveTicks(car, 12, { ...coast, steer: 1 })
  driveTicks(car, 144, coast)
  assert.ok(Math.abs(car.sideslip) < 5 * Math.PI / 180)
})

test('a single-wheel bump compresses that spring and a one-metre fall gives one damped touchdown', () => {
  let bump = 0
  const car = createDrive(straight, (x, z) => x > -4 && z < 0 ? bump : 0)
  driveTicks(car, 120, coast)
  assert.ok(car.wheels.every(w => w.contact && Math.abs(w.offset) < .01))
  bump = .06
  // The wheel climbs the step over a few ticks, and the spring takes up most of it.
  driveTicks(car, 8, coast)
  assert.ok(car.wheels[0].offset - car.wheels[1].offset > .04)
  driveTicks(car, 88, coast)
  assert.ok(Math.abs(car.verticalSpeed) < .01)
  bump = 0
  driveTicks(car, 120, coast)
  car.bodyY += 1
  driveTicks(car, 40, coast)
  assert.ok(car.airborne && car.wheels.every(w => !w.contact && w.load === 0))
  assert.ok(car.wheels.every(w => w.spin === 0))
  driveTicks(car, 28, coast)
  assert.equal(car.landingCount, 1)
  assert.ok(Math.abs(car.landingSpeed - 4) < .4)
  for (let i = 0; i < 120; i++) {
    driveTicks(car, 1, coast)
    assert.ok(car.wheels.every(w => car.bodyY + w.offset > -.03))
    assert.ok(car.bodyY < .15)
  }
  assert.equal(car.landingCount, 1)
})

test('airborne wheels load the engine until neutral or an open clutch frees it', () => {
  function jump(gear, clutch = false) {
    const car = rolling(90, 5)
    car.bodyY += 6
    driveTicks(car, 1, coast)
    assert.ok(car.airborne)
    if (gear === 0) requestShift(car, gear)
    const start = car.rpm
    let half
    for (let i = 1; i <= 120; i++) {
      const before = car.wheels[0].spin
      driveTicks(car, 1, { ...throttle, clutch })
      if (i === 60) half = car.rpm - start
      if (gear && !clutch) {
        const tyreSpeed = (before - car.wheels[0].spin) * .34 / dt
        assert.ok(Math.abs(lockedRpm(tyreSpeed, gear) - car.rpm) < .001)
      }
    }
    assert.ok(car.airborne && car.damage === 0)
    return { car, half, full: car.rpm - start }
  }
  const { car, half, full } = jump(5)
  assert.ok(half > 500 && half < 1300, `gained ${half} RPM in half a second`)
  assert.ok(full > 1000 && full < 2600)
  assert.equal(car.clutch, 1)
  assert.equal(car.limiterExposure, 0)
  for (const free of [jump(0), jump(5, true)]) {
    assert.equal(free.car.clutch, 0)
    assert.ok(Math.abs(free.half - 4500) < .01 && free.car.limiterExposure > 0)
    assert.deepEqual(free.car.point, car.point)
    assert.equal(free.car.speed, car.speed)
  }
  driveTicks(car, 42)
  assert.equal(car.landingCount, 1)
  assert.ok(Math.abs(car.rpm - lockedRpm(car.forwardSpeed, car.gear)) < 30)
})

test('a midair downshift, steering and braking cannot affect horizontal travel until contact', () => {
  const car = rolling(140)
  car.failurePlan = bit.puff
  car.bodyY += 1
  driveTicks(car, 1, coast)
  requestShift(car, 2)
  driveTicks(car, 45, { ...brake, steer: 1, handbrake: true })
  assert.ok(car.airborne && car.speed * 3.6 > 138)
  assert.equal(car.damage, 0)
  assert.equal(car.skid, 0)
  assert.equal(car.heading, 0)
  driveTicks(car, 20, coast)
  assert.equal(car.landingCount, 1)
  assert.equal(car.engineFailed, true)
})

function seized(kmh = 140) {
  const car = rolling(kmh)
  car.failurePlan = bit.seize
  requestShift(car, 2)
  driveTicks(car, 8, coast)
  assert.equal(car.engineFailed, true)
  assert.equal(car.rpm, 0)
  return car
}

function deceleration(car, ticks, input) {
  const { speed } = car
  driveTicks(car, ticks, input)
  return (speed - car.speed) / (ticks * dt)
}

test('a seized engine locks the driven wheels until the clutch or neutral frees them', () => {
  const car = seized()
  driveTicks(car, 30, coast)
  assert.equal(car.seized, true)
  for (const { ahead, slip, skid } of car.wheels) {
    if (ahead > 0) assert.ok(slip < -.8 && skid > .8)
    else assert.ok(Math.abs(slip) < .05)
  }
  const locked = deceleration(car, 60, coast)
  assert.ok(locked > 6 && locked < 12, `${locked} m/s²`)
  const open = { ...coast, clutch: true }
  driveTicks(car, 30, open)
  assert.equal(car.seized, false)
  assert.equal(car.skid, 0)
  assert.ok(car.wheels.every(({ slip }) => slip > -.2))
  assert.ok(deceleration(car, 30, open) < 1.5)
  driveTicks(car, 12, coast)
  assert.equal(car.seized, true)
  requestShift(car, 0)
  driveTicks(car, 60, coast)
  assert.equal(car.seized, false)
  assert.equal(car.skid, 0)
})

test('locked front wheels barely steer', () => {
  const turned = [false, true].map(clutch => {
    const car = seized()
    driveTicks(car, 60, { ...coast, steer: 1, clutch })
    return Math.abs(car.heading)
  })
  assert.ok(turned[0] > 0 && turned[0] < turned[1] / 2, `${turned}`)
})

test('a seized car skids straight to a complete stop', () => {
  const car = seized()
  driveTicks(car, 120 * 8, coast)
  assert.equal(car.heading, 0)
  assert.equal(car.speed, 0)
  assert.equal(car.skid, 0)
  const [x] = car.point
  driveTicks(car, 60)
  assert.equal(car.point[0], x)
})

function dying(plan) {
  const car = createDrive(straight)
  car.failurePlan = plan
  requestShift(car, 0)
  for (let i = 0; i < 120 * 20 && !car.failures; i++) driveTicks(car, 1)
  assert.equal(car.engineFailed, false)
  assert.equal(car.damage, 1)
  return car
}

test('a head gasket leaves an engine that fades for seconds, fails only once and then stops', () => {
  const car = dying(bit.smokeScreen)
  const healthy = createDrive(straight)
  for (const each of [car, healthy]) {
    requestShift(each, 1)
    driveTicks(each, 120)
  }
  assert.ok(car.speed > 1 && car.speed < .7 * healthy.speed, `${car.speed} of ${healthy.speed}`)
  const { failures, rng } = car
  requestShift(car, 0)
  const life = engineLife(car.failures, car.failureSeed)
  assert.ok(life >= 6 && life <= 10)
  while (!car.engineFailed) {
    assert.ok(car.failureAge < life)
    driveTicks(car, 1)
  }
  assert.ok(car.failureAge >= life && car.failureAge < life + 2 * dt)
  assert.equal(car.failures, failures)
  assert.equal(car.rng, rng)
})

test('a burst radiator stops the engine in 1.5 s, and an outright failure at once', () => {
  const car = dying(bit.geyser)
  driveTicks(car, 178, coast)
  assert.equal(car.engineFailed, false)
  driveTicks(car, 4, coast)
  assert.equal(car.engineFailed, true)
  const mixed = createDrive(straight)
  blowEngine(mixed, bit.smokeScreen | bit.seize, .5)
  assert.equal(mixed.engineFailed, true)
})

test('the Hollywood blast throws the car up and it lands on its wheels', () => {
  for (const kmh of [0, 100, 220]) for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(kmh, kmh ? 5 : 1)
    const rest = car.bodyY
    car.rng = seed
    blowEngine(car, bit.hollywood, .9)
    let peak = 0
    driveTicks(car, 24, coast)
    assert.ok(car.airborne)
    for (let i = 0; i < 120 * 4; i++) {
      driveTicks(car, 1, coast)
      peak = Math.max(peak, car.bodyY - rest)
      assert.ok([car.bodyY, car.pitch, car.roll, car.speed, ...car.point].every(Number.isFinite))
    }
    assert.ok(peak > 1.1 && peak < 3.1, `${kmh} km/h, seed ${seed}: ${peak} m`)
    assert.ok(!car.airborne && car.landingCount >= 1)
    assert.ok(Math.abs(car.pitch) < .2 && Math.abs(car.roll) < .2, `${car.pitch} ${car.roll}`)
    assert.ok(Math.abs(car.bodyY - rest) < .1)
  }
})

test('the blast waits for the smaller explosions', () => {
  const car = rolling(100)
  blowEngine(car, bit.hollywood | bit.bonnetBlast, .9)
  driveTicks(car, 54, coast)
  assert.ok(!car.airborne && Math.abs(car.verticalSpeed) < .5)
  driveTicks(car, 1, coast)
  assert.ok(car.verticalSpeed > 4)
})

test('folded front wheels drop the nose, hop briefly and settle', () => {
  const still = rolling(0, 0), rears = still.wheels.slice(2).map(w => w.offset)
  blowEngine(still, bit.bonnetBlast, .8)
  driveTicks(still, 240, coast)
  assert.equal(still.frontDrop, .113)
  const down = Math.atan(.113 / 2.44)
  assert.ok(Math.abs(Math.abs(still.pitch) - down) < .2 * down, `${still.pitch}`)
  // An ejected engine pushes the nose down too, so it gives the sign.
  const pushed = rolling(0, 0)
  blowEngine(pushed, bit.engineEject, .8)
  driveTicks(pushed, 6, coast)
  assert.equal(Math.sign(still.pitch), Math.sign(pushed.pitch))
  still.wheels.slice(2).forEach((w, i) => assert.ok(Math.abs(w.offset - rears[i]) < .01))
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(100)
    car.rng = seed
    blowEngine(car, bit.bonnetBlast, .8)
    let airborne = 0
    for (let i = 0; i < 240; i++) {
      driveTicks(car, 1, coast)
      airborne += car.airborne ? dt : 0
    }
    assert.ok(airborne < .5, `${airborne} s in the air`)
    assert.ok(!car.airborne && Math.abs(car.verticalSpeed) < .1 && Math.abs(car.pitchRate) < .1)
  }
})

test('folded front wheels drag, hardly steer and scrub the road', () => {
  function broken(mask, input) {
    const car = rolling(100)
    blowEngine(car, mask, .8)
    requestShift(car, 0)
    driveTicks(car, 120, coast)
    const { speed, heading } = car
    driveTicks(car, 60, input)
    return { car, slowed: (speed - car.speed) * 2, turned: Math.abs(car.heading - heading) }
  }
  const folded = broken(bit.bonnetBlast, coast), dead = broken(bit.puff, coast)
  const extra = folded.slowed - dead.slowed
  assert.ok(extra > 2.5 && extra < 5, `${extra}`)
  const [skidFront, , rear] = folded.car.wheels.map(w => w.skid)
  assert.ok(skidFront >= .7 && rear === 0)
  const steer = { ...coast, steer: 1 }
  assert.ok(broken(bit.bonnetBlast, steer).turned < .4 * broken(bit.puff, steer).turned)
})

test('the leaving engine pushes the car down and back at its moment', () => {
  for (const [mask, moment] of [[bit.engineEject, 0], [bit.engineEject | bit.bonnetBlast, .15]]) {
    const car = rolling(100)
    blowEngine(car, mask, .8)
    let speed = car.speed, dropped = []
    for (let i = 0; i < 60; i++) {
      driveTicks(car, 1, coast)
      if (speed - car.speed > 1.4) dropped.push(car.failureAge)
      speed = car.speed
    }
    assert.equal(dropped.length, 1)
    assert.ok(Math.abs(dropped[0] - moment) <= 1.5 * dt, `${dropped[0]}`)
  }
})

test('the broadside throws the car sideways to its seeded side and lets it straighten', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const car = rolling(140)
    car.rng = seed
    blowEngine(car, bit.broadside, .8)
    const { side, seconds } = broadsideThrow(car.failureSeed)
    let peak = 0, reached = Infinity
    const scrubbed = car.wheels.map(() => 0)
    for (let i = 0; i < 120 * 4; i++) {
      driveTicks(car, 1, coast)
      if (side * car.sideslip > .9) reached = Math.min(reached, i * dt)
      if (i * dt < seconds) peak = Math.max(peak, side * car.sideslip)
      assert.ok(Math.abs(car.sideslip) < 1.45, `seed ${seed}: ${car.sideslip}`)
      assert.ok([car.bodyY, car.pitch, car.roll, car.speed, car.heading, car.yawRate, ...car.point].every(Number.isFinite))
      car.wheels.forEach((w, n) => { scrubbed[n] = Math.max(scrubbed[n], w.skid) })
    }
    assert.ok(reached < 1.2 && peak > .9, `seed ${seed}: ${peak} at ${reached}`)
    assert.ok(scrubbed.every(skid => skid > .5))
    assert.ok(Math.abs(car.sideslip) < .1 || car.speed < .1)
  }
})

test('the clutch frees the wheels of the broadside but does not cancel the slide', () => {
  const car = rolling(140)
  blowEngine(car, bit.broadside, .8)
  driveTicks(car, 90, { ...coast, clutch: true })
  assert.equal(car.seized, false)
  assert.ok(Math.abs(car.sideslip) > .6)
  const slow = rolling(8, 1)
  blowEngine(slow, bit.broadside, .8)
  driveTicks(slow, 60, coast)
  assert.ok(Math.abs(slow.sideslip) < .02)
})

test('the tank blast kicks the tail up at its moment and the car lands on its wheels', () => {
  for (const kmh of [0, 100, 220]) for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(kmh, kmh ? 5 : 1)
    const rest = car.bodyY
    car.rng = seed
    blowEngine(car, bit.tankBlast, .9)
    const moment = failureMoment(car.failures, car.failureSeed, 'tankBlast')
    driveTicks(car, Math.floor(moment / dt) - 1, coast)
    assert.ok(Math.abs(car.verticalSpeed) < .5 && !car.airborne)
    const before = car.pitch
    driveTicks(car, 24, coast)
    assert.ok(car.airborne && car.pitch < before - .05, `${before} to ${car.pitch}`)
    driveTicks(car, 480, coast)
    assert.ok(!car.airborne && car.landingCount >= 1)
    assert.ok(Math.abs(car.pitch) < .2 && Math.abs(car.roll) < .2 && Math.abs(car.bodyY - rest) < .1)
  }
})

test('the slide reaches its angle before the Hollywood blast lifts the car', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(140)
    car.rng = seed
    blowEngine(car, bit.hollywood | bit.broadside, .8)
    let peak = 0
    for (let i = 0; i < 1.2 / dt; i++) {
      driveTicks(car, 1, coast)
      peak = Math.max(peak, Math.abs(car.sideslip))
    }
    assert.ok(peak > .9, `seed ${seed}: ${peak}`)
  }
})

const six = [bit.hollywood, bit.bonnetBlast, bit.engineEject, bit.fireTrails, bit.broadside, bit.tankBlast]
const combinations = size => Array.from({ length: 64 }, (_, pick) => six.filter((_, i) => pick >> i & 1))
  .filter(picked => picked.length === size).map(picked => picked.reduce((mask, one) => mask | one))

for (const [size, seeds] of [[4, 20], [5, 20], [6, 50]]) test(`any ${size} rare failures at once stay finite and end on the wheels`, () => {
  for (const mask of combinations(size)) for (const kmh of [60, 140, 220]) for (let seed = 1; seed <= seeds; seed++) {
    const car = rolling(kmh)
    car.rng = seed
    blowEngine(car, mask, 1)
    for (let i = 0; i < 1200; i++) {
      driveTicks(car, 1, coast)
      assert.ok(Math.abs(car.sideslip) < 1.5, `${mask}, ${kmh} km/h, seed ${seed}: ${car.sideslip}`)
      assert.ok([car.bodyY, car.pitch, car.roll, car.speed, car.heading, car.yawRate, ...car.point].every(Number.isFinite))
    }
    assert.ok(!car.airborne && Math.abs(car.pitch) < .2 && Math.abs(car.roll) < .2)
    assert.ok(car.speed < .1 || Math.abs(car.sideslip) < .1)
  }
})

test('the same seed and input repeat a whole failure, field by field', () => {
  const [one, other] = [7, 7].map(seed => {
    const car = rolling(220)
    car.rng = car.seed = seed
    requestShift(car, 1)
    driveTicks(car, 1200, { ...coast, steer: .3 })
    return car
  })
  assert.ok(one.failures)
  const plain = ({ ground: _, ...state }) => JSON.stringify(state)
  assert.equal(plain(one), plain(other))
})

test('oil from a thrown rod loosens the tail under steering until it wears off', () => {
  function slip(mask, wait, steer = 1) {
    const car = rolling(80)
    blowEngine(car, mask, .5)
    requestShift(car, 0)
    driveTicks(car, wait, coast)
    car.speed = 80 / 3.6
    driveTicks(car, 60, { ...coast, steer })
    return car
  }
  const oiled = slip(bit.rodThrow, 12), dry = slip(bit.puff, 12)
  assert.ok(Math.abs(oiled.sideslip) > 1.5 * Math.abs(dry.sideslip), `${oiled.sideslip} against ${dry.sideslip}`)
  assert.equal(slip(bit.rodThrow, 12, 0).heading, 0)
  const worn = slip(bit.rodThrow, 120 * 5), plain = slip(bit.puff, 120 * 5)
  assert.ok(Math.abs(worn.sideslip - plain.sideslip) < 1e-3)
})

test('gate timing follows the path of a sliding, airborne car after engine failure', () => {
  const car = rolling(100)
  car.bodyY += 1
  driveTicks(car, 3, coast)
  car.heading = .35
  car.sideslip = -.35
  car.engineFailed = true
  car.startedAt = 0
  car.point = [4999.9, 5.499]
  const time = car.activeTime
  driveTicks(car, 1, coast)
  assert.ok(car.airborne && car.finishedAt > time && car.finishedAt < time + dt)
  assert.deepEqual(car.point, [5000, 5.499])
  assert.equal(car.speed, 0)
})

function json(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const terrain = createTerrain(readFileSync('public/map-details/elevations.bin').buffer, [], {})
const { bridge } = json('public/map-details/corridors/nacedero.json')
const surface = correctedRoadElevation(terrain.ground, bridge)
const tiles = json('public/map-details/index.json').terrain
const ground = createDrivingGround(surface, tiles, bridge)

test('deck hits are cached once and stream or missed hits use the corrected surface', () => {
  const deck = bridgeCoordinates(bridge)
  const center = deck.point(deck.length / 2)
  const base = surface(...center)
  let rays = 0
  const cached = createDrivingGround(surface, tiles, bridge, (x, z) => {
    rays++
    return surface(x, z) + .08
  })
  const initial = rays
  assert.ok(initial > 0)
  for (let i = 0; i < 10; ++i) assert.ok(Math.abs(cached(...center) - base - .08) < .001)
  assert.equal(rays, initial)
  for (const bad of [base - 3, base + 5, NaN]) {
    const fallback = createDrivingGround(surface, tiles, bridge, () => bad)
    assert.equal(fallback(...center), base)
  }
})

function onMap(point, direction, kmh) {
  const start = { point: point.map((p, i) => p + 4 * direction[i]), direction }
  return rolling(kmh, 5, { ...straight, start }, ground)
}

test('one right turn under power clears the tight approach to the first Track 1 roundabout', () => {
  const track = createTrack(json('public/tracks/track-1-v1-draft.json'))
  const course = createCourse(track)
  const leg = track.legs[0]
  const { point, direction } = leg.sample(300)
  const car = onMap(point, direction, 60)
  car.gear = 2
  car.rpm = lockedRpm(car.speed, car.gear)
  const entry = car.heading
  let distance = 300
  // Hold right for 1.1 seconds and release. The route is only a measuring stick.
  for (let i = 0; i < 270; ++i) {
    distance += stepDrive(course, car, { ...throttle, steer: i < 132 ? 1 : 0 }, dt)
    const { point: [x, z] } = leg.sample(distance)
    assert.ok(Math.hypot(car.point[0] - x, car.point[1] - z) < 2)
  }
  assert.ok(distance > 340 && car.speed * 3.6 > 80)
  assert.ok(Math.abs((car.heading - entry) * 180 / Math.PI - 72) < 6)
})

test('the first mapped crest launches the car at speed and stays planted at 30 km/h', () => {
  const track = createTrack(json('public/tracks/track-1-v1-draft.json'))
  const { point, direction } = track.legs[0].sample(245)
  for (const kmh of [30, 140, 160]) {
    const car = onMap(point, direction, kmh)
    let flight = 0, gap = 0, distance = 0
    // The following crest begins a second launch about 59 m from this start.
    for (let i = 0; i < 1500 && distance < 55; i++) {
      distance += stepDrive(straight, car, kmh === 30 && car.speed < 8 ? throttle : coast, dt)
      flight = Math.max(flight, car.flightTime)
      gap = Math.max(gap, car.bodyY - ground(...car.point))
    }
    assert.ok(distance >= 55)
    if (kmh === 30) assert.equal(flight, 0)
    else {
      assert.ok(flight >= .12 && gap > .15)
      assert.equal(car.landingCount, 1)
      assert.ok(!car.airborne)
    }
  }
})

test('crossing the Nacedero deck and its approaches in either lane avoids a seam jump', () => {
  const deck = bridgeCoordinates(bridge)
  const direction = deck.point(1).map((p, i) => p - bridge.start[i])
  for (const offset of [-1.5, 0, 1.5]) {
    for (const kmh of [60, 100]) {
      const car = onMap(deck.point(-34, offset), direction, kmh)
      let distance = 0
      for (let i = 0; i < 1000 && distance < 82; i++) {
        distance += stepDrive(straight, car, coast, dt)
        const { distance: along } = deck.project(...car.point)
        if (along >= 0 && along <= deck.length) assert.ok(Math.abs(car.bodyY - deck.deck(along) - .075) < .16)
      }
      assert.ok(distance >= 82)
      assert.equal(car.landingCount, 0)
    }
  }
})

test('bad heights and missing tiles preserve finite poses and free horizontal motion', () => {
  const sample = createDrivingGround(() => 100, ['-1_0'], bridge)
  assert.ok(Number.isNaN(sample(2, 0)) && Number.isNaN(sample(5000, 0)))
  const car = rolling(100, 5, straight, x => x < 0 ? 100 : x < 2 ? -50 : x < 10 ? NaN : x < 11 ? 500 : 100)
  driveTicks(car, 120, coast)
  assert.ok(car.point[0] > 20 && car.point[1] === 0)
  assert.ok(Math.abs(car.bodyY - 100) < .05)
  assert.equal(car.landingCount, 0)
})
