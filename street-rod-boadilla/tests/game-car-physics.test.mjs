import assert from 'node:assert/strict'
import test from 'node:test'
import { carPhysics } from '../src/game/car-physics.ts'
import { setAttitude, takeOff } from '../src/game/chassis.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createDrive, lockedRpm, requestShift } from '../src/game/course.ts'
import { createMotion, stepMotion } from '../src/game/dynamics.ts'
import { updateHomeDrive } from '../src/game/home-drive.ts'
import { createShiftJudge } from '../src/game/shift-grade.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'
import { createTrack } from '../src/track.ts'

const gate = x => ({ point: [x, 0], direction: [1, 0] })
const course = { start: gate(4), checkpoints: [], finish: gate(20000) }
const flat = () => 0
const gas = { throttle: true, brake: false, steer: 0 }
const coast = { ...gas, throttle: false }
const brake = { ...coast, brake: true }
const drive = model => createDrive(course, flat, 51, undefined, undefined, model)

function sprint(model) {
  const car = drive(model), times = {}
  const targets = [30, 60, 100, 160, 210, 280]
  requestShift(car, 1)
  let peak = 0
  for (let tick = 1; tick <= 90 / tickSeconds; tick++) {
    if (!car.shiftTime && car.gear < 5 && car.rpm >= carPhysics[car.model].maxRpm - 100) requestShift(car, car.gear + 1)
    stepMotion(car, gas, tickSeconds)
    const kmh = car.speed * 3.6
    for (const target of targets) if (kmh >= target) times[target] ??= tick * tickSeconds
    peak = Math.max(peak, kmh)
  }
  assert.equal(car.engineFailed, false)
  return { times, peak }
}

function stop(model, fromKmh) {
  const car = drive(model), speed = fromKmh / 3.6
  car.speed = car.forwardSpeed = car.vx = speed
  let ticks = 0
  while (car.speed && ticks++ < 10 / tickSeconds) stepMotion(car, brake, tickSeconds)
  assert.equal(car.speed, 0)
  return car.point[0]
}

function turningResponse(model, kmh, holdTicks) {
  const car = drive(model), speed = kmh / 3.6
  car.speed = car.forwardSpeed = car.vx = speed
  let turnIn = 0, path = 0
  for (let tick = 0; tick < holdTicks; tick++) {
    path = Math.atan2(car.vz, car.vx)
    stepMotion(car, { ...coast, steer: 1 }, tickSeconds)
    if (tick === 7) turnIn = Math.abs(car.heading)
  }
  const bendRate = Math.abs(Math.atan2(car.vz, car.vx) - path) / tickSeconds
  const radius = car.speed / bendRate, heading = Math.abs(car.heading), lock = Math.abs(car.steering)
  for (let tick = 0; tick < 6; tick++) stepMotion(car, coast, tickSeconds)
  return { radius, turnIn, heading, remainingLock: Math.abs(car.steering) / lock }
}

function rebound(model, roll) {
  const car = drive(model)
  Object.assign(car, { speed: 19, forwardSpeed: 19, vx: 19, bodyY: 1.75, verticalSpeed: -2 })
  takeOff(car)
  setAttitude(car, roll)
  car.flight.wz = 2
  let rise = 0
  for (let i = 0; i < 240; i++) {
    stepMotion(car, coast, tickSeconds)
    if (car.flight.slams) rise = Math.max(rise, car.verticalSpeed)
  }
  assert.ok(car.flight.slams > 0)
  return rise
}

function roadBump(model, kmh, height, length) {
  const center = 35
  const ground = x => Math.abs(x - center) < length / 2
    ? height / 2 * (1 + Math.cos((x - center) * 2 * Math.PI / length))
    : 0
  const car = createMotion([0, 0], 0, ground, 51, undefined, undefined, model)
  const speed = kmh / 3.6
  car.speed = car.forwardSpeed = car.vx = speed
  const rideHeight = car.bodyY
  let clearance = 0, airborneTicks = 0, flightTicks = 0, rise = 0
  for (let tick = 0; tick < 5 / tickSeconds; tick++) {
    stepMotion(car, coast, tickSeconds)
    clearance = Math.max(clearance, car.bodyY - ground(car.point[0]) - rideHeight)
    if (car.airborne) airborneTicks++
    if (car.flight.flying) flightTicks++
    if (car.point[0] > center + length / 2 + 2) rise = Math.max(rise, car.verticalSpeed)
  }
  assert.ok(car.point[0] > center + length)
  assert.equal(car.airborne, false)
  return { clearance, airborne: airborneTicks * tickSeconds, flight: flightTicks * tickSeconds, rise }
}

test('adding Torino does not change the default hatch’s measured launch, acceleration or braking', () => {
  const car = drive()
  assert.equal(car.model, 'hatch')
  const expected = new Map([
    [120, [8.348315528570023, 4589.843467716603, 3.159395053462415, 1]],
    [600, [39.0291243954679, 6099.261138630161, 107.75939184033662, 4]],
    [1440, [60.959916831218585, 7159.261077681273, 470.84286483337286, 5]],
    [1800, [17.515240625559027, 1860.4232283853928, 589.1944424153395, 5]],
  ])
  requestShift(car, 1)
  for (let tick = 1; tick <= 1800; tick++) {
    if (!car.shiftTime && car.gear < 5 && car.rpm >= 7600) requestShift(car, car.gear + 1)
    stepMotion(car, tick < 1450 ? gas : brake, tickSeconds)
    if (expected.has(tick)) assert.deepEqual([car.speed, car.rpm, car.point[0], car.gear], expected.get(tick))
  }
})

test('Torino is heavier, launches gently and still reaches 300 km/h', () => {
  assert.ok(carPhysics.torino.mass > carPhysics.hatch.mass)
  const hatch = sprint(), torino = sprint('torino')
  assert.ok(torino.times[60] >= 3.25 && torino.times[60] <= 3.65, JSON.stringify(torino))
  assert.ok(torino.times[100] >= 4.7 && torino.times[100] <= 5.3, JSON.stringify(torino))
  assert.ok(torino.times[210] - torino.times[160] < hatch.times[210] - hatch.times[160])
  assert.ok(hatch.peak < 220.01 && Math.abs(torino.peak - 300) < .1, JSON.stringify({ hatch, torino }))
})

test('Mini is the lightest car, has the quickest sprint and tops out at 180 km/h', () => {
  const mini = sprint('mini'), hatch = sprint(), torino = sprint('torino')
  assert.ok(carPhysics.mini.mass < carPhysics.hatch.mass * .75)
  assert.ok(mini.times[30] < hatch.times[30] * .93, JSON.stringify({ mini, hatch }))
  for (const speed of [60, 100, 160]) {
    assert.ok(mini.times[speed] < Math.min(hatch.times[speed], torino.times[speed]),
      JSON.stringify({ mini, hatch, torino }))
  }
  assert.ok(Math.abs(mini.peak - 180) < .1, JSON.stringify(mini))
})

test('Mini turns in farther, makes a tighter turn and centers its steering sooner at street speed', () => {
  const hatch = turningResponse('hatch', 25, 100), mini = turningResponse('mini', 25, 100)
  const results = JSON.stringify({ hatch, mini })
  assert.ok(mini.turnIn > hatch.turnIn * 1.3, results)
  assert.ok(mini.radius < hatch.radius * .8, results)
  assert.ok(mini.remainingLock < hatch.remainingLock * .8, results)
})

test('Mini keeps a measured steering response at high speed', () => {
  const hatch = turningResponse('hatch', 150, 30), mini = turningResponse('mini', 150, 30)
  const results = JSON.stringify({ hatch, mini })
  assert.ok(Math.abs(mini.heading / hatch.heading - 1) < .05, results)
  assert.ok(Math.abs(mini.turnIn / hatch.turnIn - 1) < .05, results)
  assert.ok(Math.abs(mini.remainingLock - hatch.remainingLock) < .005, results)
})

test('Torino carries its first three gears much farther before the limiter', () => {
  const { maxRpm } = carPhysics.torino
  const redlines = [1, 2, 3, 4, 5].map(gear => maxRpm * 3.6 / lockedRpm(1, gear, 'torino'))
  for (const [index, [min, max]] of [[108, 116], [150, 163], [195, 207], [240, 251], [303, 317]].entries()) {
    assert.ok(redlines[index] >= min && redlines[index] <= max, JSON.stringify(redlines))
  }
})

test('Torino stops in less distance from 100 and 160 km/h on dry level ground', () => {
  for (const speed of [100, 160]) {
    const hatch = stop('hatch', speed), torino = stop('torino', speed)
    assert.ok(torino < hatch * .98 && torino > hatch * .85, `${speed} km/h: ${hatch} m vs ${torino} m`)
  }
})

test('Mini needs about ten percent more distance to stop than the hatch', () => {
  for (const speed of [100, 160]) {
    const hatch = stop('hatch', speed), mini = stop('mini', speed)
    assert.ok(Math.abs(mini / hatch - 1.1) < .01, `${speed} km/h: ${hatch} m vs ${mini} m`)
  }
})

test('the Torino rebounds less than the hatch from the same roll onto flat ground', () => {
  const hatch = rebound('hatch', Math.PI), torino = rebound('torino', Math.PI)
  assert.ok(torino < hatch * .85, `${hatch} m/s vs ${torino} m/s`)
})

test('Torino absorbs a paved speed hump and can still launch off a larger crest', () => {
  const hatch = roadBump('hatch', 120, .28, 5)
  const torino = roadBump('torino', 120, .28, 5)
  const comparison = JSON.stringify({ hatch, torino })
  assert.ok(torino.clearance < hatch.clearance * .88, comparison)
  assert.ok(torino.airborne < hatch.airborne * .88, comparison)
  assert.ok(torino.rise < hatch.rise * .88, comparison)
  const crest = roadBump('torino', 160, .45, 8)
  assert.ok(crest.flight > .3 && crest.flight < .49 && crest.clearance > .4, JSON.stringify(crest))
})

test('Mini clears the same paved speed hump about twenty percent higher than the hatch', () => {
  const hatch = roadBump('hatch', 120, .28, 5), mini = roadBump('mini', 120, .28, 5)
  assert.ok(Math.abs(mini.clearance / hatch.clearance - 1.2) < .025, JSON.stringify({ hatch, mini }))
  assert.ok(mini.flight > hatch.flight)
})

test('a high-speed rollover flies the same arc before it hits the ground in either car', () => {
  const hatch = drive(), torino = drive('torino')
  for (const car of [hatch, torino]) {
    Object.assign(car, { speed: 47, forwardSpeed: 47, vx: 47, bodyY: 3, verticalSpeed: 3 })
    takeOff(car)
    setAttitude(car, Math.PI)
    car.flight.wx = 2
    for (let tick = 0; tick < 30; tick++) stepMotion(car, coast, tickSeconds)
    assert.ok(car.flight.flying && !car.flight.touching)
  }
  assert.equal(torino.flight.y, hatch.flight.y)
  assert.equal(torino.verticalSpeed, hatch.verticalSpeed)
})

test('the RPM forecast, shift grade and return to the bay use the selected gearbox', () => {
  const speed = 146 / 3.6
  const hatch = drive(), torino = drive('torino')
  for (const car of [hatch, torino]) {
    car.gear = 4
    car.speed = car.forwardSpeed = car.vx = speed
    car.rpm = lockedRpm(speed, car.gear, car.model)
  }
  assert.ok(lockedRpm(speed, 3, 'torino') < lockedRpm(speed, 3))
  assert.equal(createShiftJudge().tick(hatch, false, 3), 'horrible')
  assert.equal(createShiftJudge().tick(torino, false, 3), 'perfect')

  const spot = { point: [50, 0], forward: [1, 0], speed: -3, steering: 0 }
  updateHomeDrive(torino, spot)
  assert.equal(torino.gear, -1)
  assert.equal(torino.rpm, Math.max(900, lockedRpm(-3, -1, 'torino')))
  updateHomeDrive(torino, { ...spot, speed: 0 })
  assert.equal(torino.rpm, 900)
  assert.equal(torino.gear, 0)
  assert.equal(torino.model, 'torino')
})

test('a track-limit recovery keeps the Torino’s suspension load, speed and gearbox', () => {
  const track = createTrack({ version: 1, name: 'Straight', points: [[4, 0], [20000, 0]], checkpoints: [] })
  const limits = createTrackLimits(createRoute(track), track)
  const car = drive('torino'), before = car.wheels.map(wheel => wheel.load), speed = 190 / 3.6
  for (let x = 5; x <= 65; x += 2) {
    car.point = [x, 0]
    limits.step(car, tickSeconds)
  }
  Object.assign(car, { point: [65, 20], speed, forwardSpeed: speed, vx: speed, gear: 5 })
  assert.ok(limits.step(car, 2.01))
  assert.equal(car.model, 'torino')
  assert.equal(car.speed, speed)
  assert.equal(car.gear, 4)
  assert.equal(car.rpm, lockedRpm(speed, 4, 'torino'))
  assert.deepEqual(car.wheels.map(wheel => wheel.load), before)
})

function atRpm(model, gear, rpm) {
  const car = drive(model), speed = rpm / lockedRpm(1, gear, model)
  Object.assign(car, { gear, rpm, speed, forwardSpeed: speed, vx: speed })
  return car
}

function upshiftTrial(model, gear, target, hold) {
  const car = atRpm(model, gear, 3700), judge = createShiftJudge()
  const limit = carPhysics[model].maxRpm
  let ticks = 0
  function step(input) {
    assert.ok(++ticks < 2200)
    stepMotion(car, input, tickSeconds)
  }
  while (car.rpm < target && !car.limiterCut) step(gas)
  const rpm = car.rpm
  for (let i = 0; i < hold; i++) {
    judge.tick(car, true)
    step({ ...gas, clutch: true })
  }
  const grade = judge.tick(car, false, gear + 1)
  const end = (limit + 400) / lockedRpm(1, gear, car.model)
  let previous
  do {
    previous = car.speed
    step(gas)
  } while (car.speed < end)
  const time = (ticks - (car.speed - end) / (car.speed - previous)) * tickSeconds
  return { rpm, grade, time }
}

for (const [model, name] of [['torino', 'Torino'], ['mini', 'Mini']]) {
  test(`${name} rewards quick and clean upshifts in each gear`, () => {
    const limit = carPhysics[model].maxRpm
    for (const gear of [1, 2, 3, 4]) {
      for (const hold of [12, 30]) {
        const trials = []
        for (let rpm = 5200; rpm < limit; rpm += rpm < limit - 400 ? 100 : 10) {
          const run = upshiftTrial(model, gear, rpm, hold)
          if (run.rpm < limit) trials.push(run)
        }
        const fastest = trials.reduce((a, b) => a.time < b.time ? a : b)
        const perfect = trials.filter(run => run.grade === 'perfect')
        // The traction-limited Mini can reach the same speed within a tick with more than one shift point.
        const tolerance = model === 'mini' ? tickSeconds : 0
        assert.ok(perfect.some(run => run.time - fastest.time <= tolerance), JSON.stringify({ gear, hold, fastest }))
        assert.ok(perfect.every(run => run.time - fastest.time < .03), `gear ${gear}, clutch held ${hold} ticks`)
      }
      const car = atRpm(model, gear, 3700)
      let perfectTicks = 0
      for (let i = 0; i < 1800 && !car.limiterCut; i++) {
        if (createShiftJudge().tick(atRpm(model, gear, car.rpm), false, gear + 1) === 'perfect') perfectTicks++
        stepMotion(car, gas, tickSeconds)
      }
      assert.ok(perfectTicks >= 12 && perfectTicks <= 18, `gear ${gear}: ${perfectTicks} ticks`)
    }
  })
}
