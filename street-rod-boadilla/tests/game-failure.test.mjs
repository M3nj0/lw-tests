import assert from 'node:assert/strict'
import test from 'node:test'
import { bit, catalogue, drawFailure, failureParam, failureSeverity, failureTier, nextRandom, outcomesIn } from '../src/game/failure.ts'
import { createDrive, lockedRpm, requestShift, stepDrive } from '../src/game/course.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'
import { tickSeconds } from '../src/game/clock.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }

function rolling(kmh, seed) {
  const car = createDrive(course, undefined, seed)
  car.speed = car.forwardSpeed = kmh / 3.6
  car.gear = 5
  car.rpm = lockedRpm(car.speed, 5)
  return car
}

function moneyShift(car, gear = 1) {
  requestShift(car, gear)
  for (let i = 0; i < 20 && !car.failures; i++) stepDrive(course, car, coast, tickSeconds)
  return car
}

function overrev(car) {
  for (let i = 0; i < 120 * 20 && !car.failures; i++) stepDrive(course, car, gas, tickSeconds)
  return car
}

test('severity follows the cause, the shaft speed and the road speed', () => {
  for (const [cause, kmh, gear, expected, tier] of [
    ['limiter', 0, 0, .1, 'mild'], ['limiter', 200, 0, .2, 'mild'], ['forced', 70, 1, .19, 'mild'],
    ['forced', 140, 2, .45, 'serious'], ['forced', 120, 1, .56, 'serious'], ['forced', 220, 3, .67, 'serious'],
    ['forced', 130, 1, .77, 'extreme'], ['forced', 150, 1, .82, 'extreme'], ['forced', 220, 2, .89, 'extreme'], ['forced', 200, 1, .98, 'extreme'],
  ]) {
    const severity = failureSeverity(cause, gear ? lockedRpm(kmh / 3.6, gear) : 7700, kmh / 3.6)
    assert.ok(Math.abs(severity - expected) < .01, `${cause} ${kmh} in ${gear}: ${severity}`)
    assert.equal(failureTier(severity), tier)
  }
  assert.equal(failureSeverity('forced', lockedRpm(220 / 3.6, 1), 220 / 3.6), 1)
})

test('any gear forced past twice the maximum revs is extreme, and nothing below that is', () => {
  for (const kmh of [0, 60, 120, 220]) {
    for (let rpm = 8000; rpm <= 30000; rpm += 50) {
      const tier = failureTier(failureSeverity('forced', rpm, kmh / 3.6))
      assert.equal(tier === 'extreme', rpm > 2 * 7700, `${rpm} RPM at ${kmh} km/h: ${tier}`)
    }
  }
  for (const [gear, below, above] of [[1, 125, 132], [2, 188, 198]]) {
    for (const [kmh, extreme] of [[below, false], [above, true]]) {
      const car = moneyShift(rolling(kmh), gear)
      assert.equal(failureTier(car.failureSeverity) === 'extreme', extreme, `${kmh} into ${gear}`)
    }
  }
})

test('the seeded generator is stable and stays inside its range', () => {
  const state = { rng: 1 }
  // Changing these values changes what a recorded drive does. It needs a new generator id.
  assert.deepEqual([nextRandom(state), nextRandom(state), nextRandom(state)],
    [0.6270739405881613, 0.002735721180215478, 0.5274470399599522])
  const a = { rng: 77 }, b = { rng: 77 }
  for (let i = 0; i < 2000; i++) {
    const value = nextRandom(a)
    assert.equal(value, nextRandom(b))
    assert.ok(value >= 0 && value < 1)
    const param = failureParam(77, i % 16, i)
    assert.equal(param, failureParam(77, i % 16, i))
    assert.ok(param >= 0 && param < 1)
  }
  assert.notEqual(failureParam(77, 2, 0), failureParam(77, 2, 1))
  assert.notEqual(failureParam(77, 2, 0), failureParam(77, 3, 0))
})

test('the catalogue keeps its fixed indexes and mutual exclusions', () => {
  assert.equal(Object.keys(bit).length, 16)
  assert.equal(new Set(Object.values(bit)).size, 16)
  for (const [i, outcome] of catalogue.entries()) {
    assert.equal(outcome.bit, bit[outcome.id])
    assert.equal(outcome.bit, 1 << outcome.index)
    if (i) assert.ok(outcome.index > catalogue[i - 1].index)
    assert.equal(outcome.excludes & outcome.bit, 0)
    for (const other of catalogue) {
      assert.equal(Boolean(outcome.excludes & other.bit), Boolean(other.excludes & outcome.bit))
    }
  }
})

test('every draw is possible, compatible and as violent as its cause', () => {
  for (const severity of [.1, .3, .5, .69, .8, 1]) {
    for (let seed = 1; seed <= 2000; seed++) {
      const mask = drawFailure({ rng: seed, cylinders: 4 }, severity)
      const drawn = outcomesIn(mask)
      assert.ok(drawn.length > 0)
      assert.equal(drawn.reduce((sum, outcome) => sum | outcome.bit, 0), mask)
      assert.ok(drawn.every(outcome => !(outcome.excludes & mask)))
      assert.ok(drawn.some(outcome => !outcome.addOn))
      if (severity < .35) assert.ok(drawn.every(outcome => !outcome.rare))
    }
  }
})

test('a real money shift and real limiter abuse fail with their own severity', () => {
  const shifted = moneyShift(rolling(220))
  assert.ok(shifted.engineFailed && shifted.failures)
  assert.ok(shifted.failureSeverity > .99)
  const abused = overrev(createDrive(course))
  assert.ok(abused.engineFailed && abused.failures)
  assert.ok(Math.abs(abused.failureSeverity - .1) < 1e-9)
  assert.equal(abused.throttle, 0)
  assert.equal(abused.limiterCut, false)
  assert.equal(abused.failureAge, 0)
  stepDrive(course, abused, gas, tickSeconds)
  assert.equal(abused.failureAge, tickSeconds)
})

test('the same seed repeats a failure and other seeds vary it', () => {
  const [a, b] = [9, 9].map(seed => moneyShift(rolling(220, seed)))
  for (const key of ['failures', 'failureSeed', 'rng', 'failureAge']) assert.equal(a[key], b[key])
  assert.equal(a.seed, 9)
  assert.notEqual(moneyShift(rolling(220, 10)).failureSeed, a.failureSeed)
  const masks = new Set()
  for (let seed = 1; seed <= 50; seed++) masks.add(drawFailure({ rng: seed, cylinders: 4 }, .5))
  assert.ok(masks.size >= 2)
})

test('an armed failure replaces one draw', () => {
  const car = createDrive(course)
  car.failurePlan = bit.backfireBlast
  overrev(car)
  assert.equal(car.failures, bit.backfireBlast)
  assert.equal(car.failurePlan, 0)
})

test('the failure state is flat numbers that survive a shallow copy', () => {
  const car = createDrive(course, undefined, 5)
  const copy = { ...car }
  for (const key of ['seed', 'rng', 'failures', 'failureSeverity', 'failureSeed', 'failureAge', 'failurePlan', 'cylinders']) {
    assert.equal(typeof car[key], 'number')
    assert.equal(copy[key], car[key])
  }
  assert.equal(car.cylinders, 4)
})

function stage(mask, reduced = false) {
  const particles = [], bangs = [], pops = [], heat = []
  const effects = createFailureEffects({
    particles: { emit: particle => particles.push({ ...particle }) },
    sound: { bang: levels => bangs.push(levels), pop: strength => pops.push(strength) },
    car: {
      tailpipe(index, position, backward) {
        position.set(0, .2, index ? .42 : -.42)
        backward.set(-1, 0, 0)
      },
      anchor: (_, target) => target,
      setExhaustHeat: level => heat.push(level),
      restore() {},
    },
    random: () => .5,
  })
  const drive = createDrive(course)
  effects.observe(drive)
  effects.render(drive, 1 / 60, reduced)
  assert.equal(effects.running, 0)
  drive.failures = mask
  drive.failureSeverity = .5
  effects.observe(drive)
  effects.observe(drive)
  return {
    effects, drive, particles, bangs, pops, heat,
    play(seconds) { for (let i = 0; i < Math.round(seconds * 60); i++) effects.render(drive, 1 / 60, reduced) },
  }
}

test('the puff leaves dark smoke balls with a soft thump and then ends', () => {
  const { effects, particles, bangs, play } = stage(bit.puff)
  play(.5)
  const dark = particles.filter(p => !p.glow && p.r < .1)
  assert.ok(dark.length >= 30)
  assert.ok(dark.every(p => Math.abs(Math.abs(p.z) - .42) < .1))
  assert.equal(particles.filter(p => p.glow).length, 0)
  assert.deepEqual(bangs.map(levels => levels.crack), [0])
  play(6)
  assert.equal(effects.running, 0)
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
})

test('the backfire blast shoots flames, heats the pipes and respects reduced motion', () => {
  for (const reduced of [false, true]) {
    const { effects, particles, bangs, pops, heat, play } = stage(bit.backfireBlast, reduced)
    play(.3)
    assert.equal(bangs.length, 1)
    assert.equal(heat[0], 1)
    assert.ok(particles.filter(p => p.glow && !p.shape).length > 50)
    assert.equal(particles.some(p => p.shape === 2), !reduced)
    play(4)
    assert.equal(pops.length, 3)
    assert.equal(heat.at(-1), 0)
    assert.equal(effects.running, 0)
  }
})

test('reset stops every show and lets the same outcome play again', () => {
  const { effects, drive, particles, bangs, heat, play } = stage(bit.puff | bit.backfireBlast)
  assert.equal(effects.running, 2)
  play(.1)
  effects.reset()
  assert.equal(effects.running, 0)
  assert.equal(heat.at(-1), 0)
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
  effects.observe(drive)
  assert.equal(effects.running, 2)
  assert.equal(bangs.length, 4)
})
