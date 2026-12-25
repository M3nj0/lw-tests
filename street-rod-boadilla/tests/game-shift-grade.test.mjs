import assert from 'node:assert/strict'
import test from 'node:test'
import { tickSeconds } from '../src/game/clock.ts'
import { createMotion, lockedRpm, stepMotion } from '../src/game/dynamics.ts'
import { maxRpm } from '../src/game/failure.ts'
import { createShiftJudge } from '../src/game/shift-grade.ts'

function rolling(gear, rpm) {
  const car = createMotion([0, 0], 0, () => 0)
  car.gear = gear
  car.rpm = rpm
  car.speed = car.forwardSpeed = car.vx = rpm / lockedRpm(1, gear)
  return car
}

function grade(from, to, rpm, extra = {}) {
  const car = Object.assign(rolling(from, rpm), extra)
  return createShiftJudge().tick(car, false, to)
}

test('all seven grades reward progressively better timing, including a one-tick gesture', () => {
  const marks = [1800, 3600, 4900, 5900, 6800, 7200, 7550]
  assert.deepEqual(marks.map(rpm => grade(2, 3, rpm)),
    ['horrible', 'poor', 'okay', 'good', 'great', 'excellent', 'perfect'])
})

test('the first clutch tick captures revs, the accepted release scores once and cancellation drops the sample', () => {
  const judge = createShiftJudge()
  const car = rolling(2, 7500)
  assert.equal(judge.tick(car, true), undefined)
  car.rpm = 900
  assert.equal(judge.tick(car, true), undefined)
  assert.equal(judge.tick(car, false, 3), 'perfect')
  assert.equal(car.gear, 3)
  assert.equal(judge.tick(car, false), undefined)
  judge.tick(car, true)
  judge.tick(car, false)
  Object.assign(car, rolling(3, 7650))
  assert.equal(judge.tick(car, false, 4), 'perfect')
  judge.tick(car, true)
  judge.reset()
  Object.assign(car, rolling(4, 1900))
  assert.equal(judge.tick(car, false, 5), 'horrible')
})

test('no grade for launch, reverse, neutral, a rejected shift or staying in gear', () => {
  const car = createMotion([0, 0], 0, () => 0)
  const judge = createShiftJudge()
  for (const gear of [-1, 0, 1, 1, 0]) {
    assert.equal(judge.tick(car, false, gear), undefined)
    assert.equal(car.gear, gear)
  }
  assert.equal(grade(2, -1, 7100), undefined)
  const absent = rolling(2, 7600)
  absent.pilot.aboard = false
  assert.equal(judge.tick(absent, false, 3), undefined)
})

test('free revs, skipped ratios and riding the limiter cannot earn perfect', () => {
  const judge = createShiftJudge()
  const car = rolling(1, 2400)
  judge.tick(car, true)
  car.rpm = 7690
  assert.equal(judge.tick(car, false, 2), 'horrible')
  assert.equal(grade(1, 2, 2300, { rpm: 7600 }), 'horrible')
  assert.notEqual(grade(1, 3, 7690), 'perfect')
  assert.notEqual(grade(2, 3, maxRpm, { limiterCut: true }), 'perfect')
  assert.equal(grade(2, 3, 7590, { limiterExposure: 1.3 }), 'horrible')
})

test('a downshift rewards landing in the torque plateau and rejects mechanical over-revs', () => {
  const car = rolling(4, 2300)
  const judge = createShiftJudge()
  judge.tick(car, true)
  car.forwardSpeed = 5200 / lockedRpm(1, 3)
  assert.equal(judge.tick(car, false, 3), 'perfect')
  assert.equal(grade(4, 3, 6500), 'horrible')
  assert.equal(grade(4, 3, 990), 'horrible')
})

const gas = { throttle: true, brake: false, steer: 0 }
const clutch = { ...gas, clutch: true }

// Compare the time to the same road speed beyond the old gear's limiter.
function run(gear, target, hold) {
  const car = rolling(gear, 4400)
  const judge = createShiftJudge()
  let ticks = 0
  function advance(input) {
    assert.ok(++ticks < 1800, 'target speed unreachable')
    stepMotion(car, input, tickSeconds)
  }
  while (car.rpm < target && !car.limiterCut) advance(gas)
  const rpm = car.rpm
  for (let i = 0; i < hold; i++) {
    judge.tick(car, true)
    advance(clutch)
  }
  const mark = judge.tick(car, false, gear + 1)
  const end = (maxRpm + 400) / lockedRpm(1, gear)
  let previous
  do {
    previous = car.speed
    advance(gas)
  } while (car.speed < end)
  return { rpm, mark, time: (ticks - (car.speed - end) / (car.speed - previous)) * tickSeconds }
}

for (const gear of [1, 2, 3, 4]) {
  test(`gear ${gear} rewards the quickest clean upshift with a playable timing window`, () => {
    for (const hold of [12, 30]) {
      const trials = []
      for (let rpm = 5000; rpm < maxRpm; rpm += rpm < 7400 ? 100 : 20) {
        const trial = run(gear, rpm, hold)
        if (trial.rpm < maxRpm) trials.push(trial)
      }
      const fastest = trials.reduce((a, b) => a.time < b.time ? a : b)
      assert.equal(fastest.mark, 'perfect', JSON.stringify(fastest))
      assert.ok(trials.filter(t => t.mark === 'perfect').every(t => t.time - fastest.time < .03))
    }
    const car = rolling(gear, 4400)
    let perfectTicks = 0
    for (let i = 0; i < 1800 && !car.limiterCut; i++) {
      if (grade(gear, gear + 1, car.rpm) === 'perfect') perfectTicks++
      stepMotion(car, gas, tickSeconds)
    }
    assert.ok(perfectTicks >= 12 && perfectTicks <= 18, String(perfectTicks))
  })
}
