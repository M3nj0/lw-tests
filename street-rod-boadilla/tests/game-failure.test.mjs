import * as THREE from 'three'
import assert from 'node:assert/strict'
import test from 'node:test'
import { bit, catalogue, drawFailure, dyingFraction, endingMask, engineLife, failureParam, failureSeverity, failureTier, nextRandom, outcomesIn, rareCount, maxRpm, broadsideThrow, failureMoment, pickOutcome } from '../src/game/failure.ts'
import { blowEngine, createDrive, lockedRpm, requestShift, stepDrive } from '../src/game/course.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'
import { explode, fireIntensity, shows } from '../src/game/failure-shows.ts'
import { blastParts, enginePartShapes, lowerParts, topParts } from '../src/game/engine-parts.ts'
import { createFlash } from '../src/game/flash.ts'
import { createProps } from '../src/game/props.ts'
import { createDebris } from '../src/game/debris.ts'
import { createParticles } from '../src/game/particles.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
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
  for (let i = 0; i < 300 && !car.failures; i++) stepDrive(course, car, coast, tickSeconds)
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
    ['forced', 130, 1, .77, 'extreme'], ['forced', 150, 1, .83, 'extreme'], ['forced', 190, 2, .69, 'serious'], ['forced', 220, 2, .89, 'extreme'], ['forced', 200, 1, .98, 'extreme'],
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
      assert.equal(tier === 'extreme', rpm > 2 * maxRpm, `${rpm} RPM at ${kmh} km/h: ${tier}`)
    }
  }
  for (const [gear, below, above] of [[1, 125, 132], [2, 188, 198]]) {
    for (const [kmh, extreme] of [[below, false], [above, true]]) {
      const car = moneyShift(rolling(kmh), gear)
      assert.equal(failureTier(car.failureSeverity) === 'extreme', extreme, `${kmh} into ${gear}`)
    }
  }
})

const rares = catalogue.reduce((mask, { rare, bit: one }) => rare ? mask | one : mask, 0)
const headliners = mask => outcomesIn(mask & rares).length
const draws = severity => Array.from({ length: 4000 }, (_, i) => drawFailure({ rng: i + 1, cylinders: 4 }, severity))
const mean = severity => draws(severity).reduce((sum, mask) => sum + headliners(mask), 0) / 4000

test('the number of rare outcomes grows with speed, from the line to all six in first gear', () => {
  for (const gear of [1, 2, 3, 4, 5]) {
    let last = 0
    for (let kmh = 0; kmh <= 220; kmh++) {
      const rpm = lockedRpm(kmh / 3.6, gear), count = rareCount(failureSeverity('forced', rpm, kmh / 3.6))
      assert.equal(count === 0, rpm <= 15400, `${kmh} km/h into ${gear}`)
      assert.equal(count === 6, gear === 1 && kmh >= 210, `${kmh} km/h into ${gear}`)
      assert.ok(count >= last)
      last = count
    }
  }
  for (const [kmh, gear, expected] of [
    [127, 1, 0], [128, 1, 1.53], [130, 1, 1.6], [150, 1, 2.5], [170, 1, 3.63], [180, 1, 4.27], [190, 1, 4.96],
    [200, 1, 5.68], [210, 1, 6], [220, 1, 6], [191, 2, 0], [192, 2, 2.42], [220, 2, 3.63], [220, 3, 0],
  ]) {
    const drawn = mean(failureSeverity('forced', lockedRpm(kmh / 3.6, gear), kmh / 3.6))
    assert.ok(Math.abs(drawn - expected) < .04, `${kmh} km/h into ${gear}: ${drawn}`)
  }
})

test('the top of the scale always gives all six rare outcomes', () => {
  for (const severity of [.99, 1]) assert.ok(draws(severity).every(mask => headliners(mask) === 6))
})

test('below the top the count follows its curve', () => {
  for (const [severity, expected] of [[.7, 1], [.77, 1.59], [.83, 2.5], [.89, 3.65], [.92, 4.3], [.95, 5], [.98, 5.74]]) {
    const n = rareCount(severity)
    assert.ok(Math.abs(n - expected) < .006, `${severity}: ${n}`)
    for (const mask of draws(severity)) assert.ok([Math.floor(n), Math.ceil(n)].includes(headliners(mask)))
    assert.ok(Math.abs(mean(severity) - n) < .04, `${severity}: ${mean(severity)}`)
  }
  // The draw at the line itself has not changed.
  assert.deepEqual(draws(.7).slice(0, 5), [1280, 2112, 1664, 2128, 16416])
})

test('every rare outcome takes part', () => {
  const masks = draws(.86)
  for (const { id, bit: one } of outcomesIn(rares)) {
    const count = masks.filter(mask => mask & one).length
    assert.ok(count / 4000 >= .35, `${id}: ${count}`)
  }
})

test('each outcome is picked as often as its weight says', () => {
  const state = { rng: 5, cylinders: 4 }
  for (const [tier, rare, shares] of [
    ['mild', false, { puff: 29, limp: 25, backfireBlast: 25, smokeScreen: 12, geyser: 5, seize: 5 }],
    ['extreme', true, { hollywood: 20, bonnetBlast: 20, engineEject: 13, fireTrails: 17, broadside: 17, tankBlast: 13 }],
  ]) {
    const counts = {}
    for (let i = 0; i < 4000; i++) {
      const [{ id }] = outcomesIn(pickOutcome(state, 0, tier, false, rare))
      counts[id] = (counts[id] ?? 0) + 1
    }
    assert.deepEqual(Object.keys(counts).sort(), Object.keys(shares).sort())
    for (const [id, share] of Object.entries(shares)) assert.ok(Math.abs(counts[id] / 40 - share) < 3, `${id}: ${counts[id]}`)
  }
  const before = state.rng
  assert.equal(pickOutcome(state, rares, 'extreme', false, true), 0)
  assert.equal(state.rng, before)
})

test('real shifts give rare outcomes past twice the maximum revs and never below', () => {
  function shift(kmh, gear, seed) { return moneyShift(rolling(kmh, seed), gear) }
  for (let seed = 1; seed <= 200; seed++) {
    const worst = shift(220, 1, seed)
    assert.ok(worst.failureSeverity >= .99 && headliners(worst.failures) === 6)
    for (const [kmh, gear, least] of [[135, 1, 1], [180, 1, 4], [200, 2, 2]]) {
      const { failureSeverity: severity, failures } = shift(kmh, gear, seed)
      assert.ok(severity >= .7 && [least, least + 1].includes(headliners(failures)), `${kmh} into ${gear}`)
    }
    for (const [kmh, gear] of [[150, 2], [220, 3]]) {
      const { failureSeverity: severity, failures } = shift(kmh, gear, seed)
      assert.ok(severity < .7 && headliners(failures) === 0, `${kmh} into ${gear}`)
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
      if (severity < .35) assert.ok(drawn.every(outcome => !outcome.rare && outcome.id !== 'bonnetPop'))
    }
  }
})

test('a real money shift and real limiter abuse fail with their own severity', () => {
  const shifted = moneyShift(rolling(220))
  assert.ok(shifted.engineFailed && shifted.failures)
  assert.ok(shifted.failureSeverity > .99)
  assert.ok(overrev(createDrive(course)).failures)
  const abused = createDrive(course)
  abused.failurePlan = bit.puff
  overrev(abused)
  assert.ok(abused.engineFailed)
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

test('a gear forced past twice the maximum revs blows even a dying engine, once', () => {
  for (const plan of [bit.smokeScreen, bit.geyser]) for (let seed = 1; seed <= 100; seed++) {
    const car = rolling(200, seed)
    blowEngine(car, plan, .3)
    for (let i = 0; i < 24; i++) stepDrive(course, car, coast, tickSeconds)
    assert.equal(car.engineFailed, false)
    const { failureSeed } = car
    moneyShift(car)
    for (let i = 0; i < 20 && car.failureSeed === failureSeed; i++) stepDrive(course, car, coast, tickSeconds)
    assert.notEqual(car.failureSeed, failureSeed)
    assert.ok(car.failureSeverity >= .95 && car.engineFailed && headliners(car.failures) >= 3)
    const { rng } = car
    for (let i = 0; i < 240; i++) stepDrive(course, car, coast, tickSeconds)
    assert.equal(car.rng, rng)
  }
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
  for (const key of ['seed', 'rng', 'failures', 'failureSeverity', 'failureSeed', 'failureAge', 'failurePlan', 'combos', 'comboPlan', 'cylinders']) {
    assert.equal(typeof car[key], 'number')
    assert.equal(copy[key], car[key])
  }
  assert.equal(car.cylinders, 4)
})

// Drive with timely shifts and return the top speed in km/h.
function topSpeed(car, seconds) {
  let peak = 0
  for (let i = 0; i < seconds * 120; i++) {
    if (car.rpm >= 7300 && car.gear < 5 && !car.shiftTime) requestShift(car, car.gear + 1)
    stepDrive(course, car, gas, tickSeconds)
    peak = Math.max(peak, car.speed * 3.6)
  }
  return peak
}

function limping(cylinders, kmh = 0, gear = 1) {
  const car = rolling(kmh)
  car.gear = gear
  car.rpm = Math.max(900, lockedRpm(car.speed, gear))
  if (cylinders < 4) {
    blowEngine(car, bit.limp, .1)
    if (cylinders === 2) blowEngine(car, bit.limp, .1)
  }
  assert.equal(car.cylinders, cylinders)
  return car
}

test('limiter abuse can cost one cylinder and leave a car that tops out at 110 km/h', () => {
  let car
  // Mild severity still drops a second cylinder for some seeds.
  for (let seed = 1; !car || car.cylinders !== 3; seed++) {
    car = createDrive(course, undefined, seed)
    car.failurePlan = bit.limp
    overrev(car)
  }
  assert.equal(car.engineFailed, false)
  assert.equal(car.damage, .6)
  assert.ok(Math.abs(car.failureSeverity - .1) < 1e-9)
  requestShift(car, 1)
  const peak = topSpeed(car, 40)
  assert.ok(peak > 100 && peak <= 111, `${peak} km/h`)
  assert.equal(car.engineFailed, false)
})

test('a harder failure drops two cylinders and the car crawls', () => {
  let seed = 1, car
  for (; ; seed++) {
    car = createDrive(course, undefined, seed)
    blowEngine(car, bit.limp, .6)
    if (failureParam(car.failureSeed, 1, 0) < .96) break
  }
  assert.equal(car.cylinders, 2)
  assert.equal(car.damage, .8)
  assert.equal(car.engineFailed, false)
  requestShift(car, 1)
  const peak = topSpeed(car, 40)
  assert.ok(peak > 38 && peak <= 45, `${peak} km/h`)
})

test('lost cylinders cost half and then four fifths of the pull', () => {
  function gain(cylinders, kmh, gear) {
    const car = limping(cylinders, kmh, gear)
    const start = car.speed
    for (let i = 0; i < 60; i++) stepDrive(course, car, gas, tickSeconds)
    return car.speed - start
  }
  const three = gain(3, 80, 3) / gain(4, 80, 3), two = gain(2, 25, 1) / gain(4, 25, 1)
  assert.ok(three > .4 && three < .58, `${three}`)
  assert.ok(two > .12 && two < .28, `${two}`)
})

test('three cylinders give half of the healthy pull and two give a fifth', () => {
  function gain(cylinders, kmh, gear) {
    const car = rolling(kmh)
    car.gear = gear
    car.rpm = lockedRpm(car.speed, gear)
    Object.assign(car, cylinders === 4 ? {} : { cylinders, damage: cylinders === 3 ? .6 : .8 })
    for (let i = 0; i < 60; i++) stepDrive(course, car, gas, tickSeconds)
    return car.speed - kmh / 3.6
  }
  const three = gain(3, 50, 2) / gain(4, 50, 2), two = gain(2, 15, 1) / gain(4, 15, 1)
  assert.ok(three > .475 && three < .52, `${three}`)
  assert.ok(two > .19 && two < .24, `${two}`)
  // The lab can ask for a third loss. It never gives a cylinder back.
  for (let seed = 1; seed <= 50; seed++) {
    const car = rolling(50, seed)
    car.cylinders = 2
    blowEngine(car, bit.limp, .1)
    assert.equal(car.cylinders, 2)
  }
})

test('a limping engine can lose another cylinder, and on two cylinders it dies', () => {
  const car = limping(3)
  car.failurePlan = bit.limp
  car.failures = 0
  requestShift(car, 0)
  overrev(car)
  assert.equal(car.cylinders, 2)
  assert.equal(car.engineFailed, false)
  for (let seed = 1; seed <= 200; seed++) {
    const last = createDrive(course, undefined, seed)
    last.cylinders = 2
    last.damage = .999
    last.limiterExposure = 5
    last.limiterCut = true
    last.rpm = 7700
    overrev(last)
    assert.ok(last.failures & endingMask)
    // A head gasket keeps it going for a few seconds more.
    for (let i = 0; i < 1201 && !last.engineFailed; i++) stepDrive(course, last, coast, tickSeconds)
    assert.equal(last.engineFailed, true)
  }
})

test('losing a cylinder at speed never brakes the car', () => {
  const lame = limping(3, 180, 5), coasting = rolling(180)
  for (let i = 0; i < 240; i++) {
    stepDrive(course, lame, gas, tickSeconds)
    stepDrive(course, coasting, coast, tickSeconds)
  }
  assert.ok(lame.speed < 180 / 3.6 && lame.speed >= coasting.speed - 1e-6)
})

test('a missing cylinder shakes the idle', () => {
  function swing(cylinders) {
    const car = limping(cylinders)
    requestShift(car, 0)
    const values = []
    for (let i = 0; i < 240; i++) {
      stepDrive(course, car, coast, tickSeconds)
      values.push(car.shudder)
    }
    return Math.max(...values) - Math.min(...values)
  }
  assert.equal(swing(4), 0)
  assert.ok(swing(3) > .4)
  assert.ok(swing(2) > swing(3))
})

test('limping only ever joins a dropped exhaust', () => {
  for (const { id, excludes } of catalogue) if (id === 'limp') {
    assert.equal(excludes, 0xffff & ~bit.limp & ~bit.exhaustDrop)
  }
  assert.ok(catalogue.some(({ id }) => id === 'limp'))
  for (let seed = 1; seed <= 2000; seed++) {
    assert.ok(!(drawFailure({ rng: seed, cylinders: 2 }, .1) & (bit.limp | bit.hollywood)))
  }
})

// Stand-ins for the parts of an explosion that only matter on screen.
function silentBlast() {
  const quiet = () => {}
  return {
    props: { launch: quiet, update: quiet, clear: quiet }, fireballs: { ignite: quiet, advance: quiet, clear: quiet },
    fire: { lay: quiet, lift: quiet, advance: quiet, clear: quiet }, decals: { stamp: quiet, advance: quiet, clear: quiet }, flash: { flash: quiet, advance: quiet, clear: quiet }, scene: new THREE.Scene(),
  }
}

function stage(mask, reduced = false, live = 0, realFlash) {
  const laid = [], ticks = [], whistles = [], chunks = [], clangs = [], bonnet = [], beats = [], particles = [], bangs = [], booms = [], drops = [], scrapes = [], fires = [], soots = [], balls = [], stamps = [], flashes = [], launches = [], pops = [], heat = [], burning = [], pieces = {}
  const effects = createFailureEffects({
    particles: { emit: particle => particles.push({ ...particle }), stats: () => ({ live }) },
    debris: { throw: chunk => chunks.push(chunk), update() {}, clear() { chunks.length = 0 } },
    oil: { lay: (...strip) => laid.push(strip), lift() {}, advance() {}, clear() { laid.length = 0 } },
    fire: { lay: (...strip) => burning.push(strip), lift() {}, advance() {}, clear() { burning.length = 0 } },
    props: { launch: (part, _, flight) => {
      launches.push([part, flight])
      return pieces[part] = { at: { x: 0, y: 2, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, landed: false }
    }, update() {}, clear() {} },
    fireballs: { ignite: ball => balls.push(ball), advance() {}, clear() {} },
    decals: { stamp: kind => stamps.push(kind), advance() {}, clear() {} },
    flash: realFlash ?? { flash: strength => flashes.push(strength), advance() {}, clear() {} },
    scene: new THREE.Scene(),
    ground: () => 0,
    sound: {
      bang: levels => bangs.push(levels), boom: strength => booms.push(strength), pop: strength => pops.push(strength), clang: level => clangs.push(level), steam() {}, tick: level => ticks.push(level),
      whistle: level => whistles.push(level), scrape: level => scrapes.push(level), fire: level => fires.push(level),
    },
    car: {
      outlets: [new THREE.Vector3(), new THREE.Vector3()],
      tailpipe(index, position, backward) {
        position.set(0, .2, index ? .42 : -.42)
        backward.set(-1, 0, 0)
      },
      anchor: (_, target) => target,
      setExhaustHeat: level => heat.push(level),
      setBonnet: angle => bonnet.push(angle),
      setExhaustDrop: angle => drops.push(angle),
      setSoot: area => soots.push(area),
      detach: part => pieces[part] ? undefined : part,
      restore() {
        heat.push(0)
        bonnet.push(0)
      },
    },
    camera: { direct: (beat, scale) => beats.push([beat, scale]) },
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
    effects, drive, beats, laid, ticks, whistles, chunks, clangs, bonnet, particles, bangs, booms, drops, scrapes, fires, soots, balls, stamps, flashes, launches, pops, heat, pieces, burning,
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

test('each failure moves the camera once, by an amount that follows its severity', () => {
  for (const [id, beat] of Object.entries({
    puff: { push: .4, hold: .5, attack: .25, release: 1.2 },
    backfireBlast: { push: -.5, fov: 2, hold: .15, attack: .04, release: .5 },
    limp: { rise: -.15, hold: .4, release: .8 },
    geyser: { push: -1, look: 1.2, attack: .3, hold: 2.5, release: 1.5 },
    rodThrow: { roll: -.05, rise: -.3, hold: 1.5, release: 1.2 },
    bonnetPop: { push: .8, look: .4, roll: .03, hold: .3, release: .9 },
    hollywood: { fov: 5, push: -2, look: 1.5, roll: -.08, attack: .05, hold: 1.2, release: 1.5 },
    exhaustDrop: { rise: -.5, push: .6, attack: .25, hold: 1.2, release: 1.5 },
    engineFire: { yaw: -.35, push: -.5, attack: 1.2, hold: 4, release: 2 },
    seize: { push: 1.2, rise: -.2, hold: .35, attack: .1, release: .8 },
  })) {
    const { beats, play } = stage(bit[id])
    play(2)
    assert.deepEqual(beats.filter(([{ shake }]) => !shake), [[beat, .75]], id)
  }
})

test('every explosion booms and shakes the camera, and nothing else booms', () => {
  // A soft puff, a leaking gasket and a falling pipe.
  const quiet = ['puff', 'smokeScreen', 'exhaustDrop']
  for (const { id, bit: mask } of catalogue) {
    const { beats, booms, play } = stage(mask)
    // The tank waits for its fuse.
    play(id === 'tankBlast' ? 2.6 : .1)
    const explodes = !quiet.includes(id)
    assert.equal(booms.length, explodes ? 1 : 0, id)
    // The shake keeps its full strength in a mild failure too.
    assert.deepEqual(beats.filter(([{ shake }]) => shake >= .8).map(([, scale]) => scale), explodes ? [undefined] : [], id)
  }
})

test('all 16 failures have a show, a camera move, a felt shake and an explosion of their own size', () => {
  const sizes = {
    limp: .45, seize: .5, geyser: .5, broadside: .5, engineFire: .6, backfireBlast: .8, rodThrow: .9, bonnetPop: 1,
    fireTrails: 1.2, bonnetBlast: 1.4, engineEject: 1.5, hollywood: 2, tankBlast: 2,
  }
  const parts = new Set(enginePartShapes().map(([name]) => name))
  const throwers = []
  assert.deepEqual(catalogue.map(({ index }) => index), Array.from({ length: 16 }, (_, i) => i))
  assert.equal(outcomesIn(rares).length, 6)
  for (const { id, rare, bit: mask } of catalogue) {
    assert.ok(shows[id], id)
    const { drive, beats, booms, chunks, play } = stage(mask)
    drive.speed = drive.vx = 20
    play(5)
    // The second, smaller blast of Hollywood belongs to its show.
    assert.equal(booms[0], sizes[id], id)
    assert.equal(booms.length, id === 'hollywood' ? 2 : id in sizes ? 1 : 0, id)
    assert.ok(beats.some(([beat]) => !beat.shake), id)
    assert.ok(beats.every(([{ shake }]) => !shake || shake >= .5), id)
    if (rare && id !== 'broadside') assert.ok(sizes[id] > 1)
    if (!rare) assert.ok(!(sizes[id] > 1))
    assert.ok(chunks.every(({ part }) => parts.has(part)), id)
    if (chunks.length) throwers.push(id)
  }
  assert.deepEqual(throwers, ['bonnetPop', 'rodThrow', 'hollywood', 'bonnetBlast', 'engineEject'])
})

test('all six rare failures at once play in order and throw no part twice', () => {
  const { effects, drive, booms, flashes, launches, chunks, balls, pieces, play } = stage(rares)
  Object.assign(drive, { speed: 40, vx: 40, frontDrop: .113, sideslip: .8 })
  play(3)
  assert.deepEqual(booms.filter(strength => strength > .5), [1.4, 1.2, 1.5, 2, 2])
  assert.deepEqual(flashes, [1, 1])
  assert.deepEqual(launches.map(([part]) => part), ['bonnet', 'engine', 'rearBumper'])
  assert.equal(balls.length, 5)
  const thrown = name => chunks.filter(({ part }) => part === name).length
  for (const name of ['airFilter', 'carburettor', 'rockerCover', 'camshaft']) assert.equal(thrown(name), 1, name)
  assert.equal(chunks.length, topParts.length + lowerParts.length + 8)
  assert.equal(topParts.length + lowerParts.length, blastParts.length)
  pieces.engine.landed = true
  play(.1)
  assert.ok(chunks.length <= 42)
  effects.reset()
  assert.equal(effects.running, 0)
})

test('any four, five or six rare failures keep the same order', () => {
  const six = outcomesIn(rares).map(outcome => outcome.bit)
  const masks = Array.from({ length: 64 }, (_, pick) => six.reduce((mask, one, i) => pick >> i & 1 ? mask | one : mask, 0))
    .filter(mask => headliners(mask) >= 4)
  assert.equal(masks.length, 22)
  for (const mask of masks) {
    const has = id => Boolean(mask & bit[id])
    const { drive, booms, launches, chunks, pieces, play } = stage(mask)
    if (has('hollywood')) assert.equal(failureMoment(mask, drive.failureSeed, 'hollywood'), .45)
    if (has('engineEject')) assert.equal(failureMoment(mask, drive.failureSeed, 'engineEject'), has('bonnetBlast') ? .15 : 0)
    Object.assign(drive, { speed: 40, vx: 40, frontDrop: has('bonnetBlast') ? .113 : 0, sideslip: has('broadside') ? .8 : 0 })
    play(3)
    if (pieces.engine) pieces.engine.landed = true
    play(.1)
    const names = outcomesIn(mask).map(({ id }) => id).join(', ')
    const order = [['bonnetBlast', 1.4], ['fireTrails', 1.2], ['engineEject', 1.5], ['hollywood', 2], ['tankBlast', 2]]
    assert.deepEqual(booms.filter(strength => strength > .5), order.filter(([id]) => has(id)).map(([, strength]) => strength), names)
    assert.deepEqual(launches.map(([part]) => part),
      ['bonnet', has('engineEject') && 'engine', has('tankBlast') && 'rearBumper'].filter(Boolean), names)
    for (const part of ['airFilter', 'carburettor', 'rockerCover', 'camshaft']) {
      assert.ok(chunks.filter(chunk => chunk.part === part).length <= 1, `${names}: ${part}`)
    }
    assert.ok(chunks.length <= 42, `${names}: ${chunks.length}`)
  }
})

test('lasting smoke thins out in a crowded picture and bursts do not', () => {
  const count = (mask, live) => {
    const { drive, particles, play } = stage(mask, false, live)
    Object.assign(drive, { speed: 20, vx: 20, seized: true })
    const burst = particles.length
    play(2)
    return { burst, steady: particles.length - burst }
  }
  for (const id of ['seize', 'bonnetPop', 'engineFire', 'smokeScreen']) {
    const free = count(bit[id], 1000), full = count(bit[id], 1500)
    assert.equal(full.burst, free.burst, id)
    assert.ok(full.steady < .5 * free.steady, `${id}: ${full.steady} of ${free.steady}`)
  }
})

test('two fires in the same place burn like the stronger one', () => {
  const flames = mask => {
    const { drive, particles, play } = stage(mask)
    drive.failureSeed = 1
    play(6)
    const before = particles.length
    play(2)
    return particles.slice(before).filter(p => p.glow && !p.shape).length
  }
  const one = flames(bit.engineFire), both = flames(bit.engineFire | bit.hollywood)
  assert.ok(both < 1.25 * one, `${both} against ${one}`)
})

test('a stronger explosion shakes harder and holds it for longer', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9)
  for (const [strength, amount, hold] of [[.45, .835, 0], [1, 1, 0], [1.5, 1.15, .125], [2, 1.3, .25]]) {
    let sent
    explode({ sound: { boom() {} }, beat() {}, shake: (...args) => { sent = args } }, strength)
    near(sent[0], amount)
    near(sent[1], hold)
  }
})

test('a failure leans to one side, fixed by its seed', t => {
  const sides = []
  t.mock.method(shows.puff, 'start', ({ side }) => sides.push(side))
  const { effects, drive } = stage(0)
  drive.failures = bit.puff
  for (let seed = 1; seed <= 50; seed++) for (let i = 0; i < 2; i++) {
    effects.reset()
    drive.failureSeed = seed
    effects.observe(drive)
  }
  for (let i = 0; i < 100; i += 2) assert.equal(sides[i], sides[i + 1])
  assert.deepEqual([...new Set(sides)].sort(), [-1, 1])
})

test('a seizure throws sparks once and smokes only while the wheels are locked and moving', () => {
  const { drive, particles, bangs, play } = stage(bit.seize)
  assert.equal(bangs.length, 1)
  assert.equal(particles.filter(p => p.glow && p.shape === 1).length, 20)
  function smoke(seized, speed) {
    Object.assign(drive, { seized, speed })
    const before = particles.length
    play(1)
    return particles.length - before
  }
  assert.equal(smoke(false, 20), 0)
  const locked = smoke(true, 20)
  assert.ok(locked > 100 && locked < 200, `${locked}`)
  assert.ok(particles.slice(-locked).every(p => !p.glow && Math.abs(p.r - .8) < .1))
  assert.equal(smoke(true, 1), 0)
  assert.equal(smoke(false, 20), 0)
  assert.ok(smoke(true, 20) > 50)
  assert.equal(bangs.length, 1)
})

test('the bonnet springs open while parts, steam and oil fly', () => {
  const { effects, particles, chunks, clangs, bangs, bonnet, play } = stage(bit.bonnetPop)
  assert.equal(chunks.length, 17)
  assert.ok(['piston', 'rod', 'carburettor', 'airFilter'].every(part => chunks.some(chunk => chunk.part === part)))
  assert.equal(bangs.length, 1)
  assert.equal(clangs.length, 1)
  assert.equal(particles.filter(p => p.shape === 1 && !p.glow).length, 40)
  play(.6)
  assert.ok(Math.abs(bonnet.at(-1) - 1.257) < 5 * Math.PI / 180)
  play(12)
  const count = particles.length
  assert.ok(count > 150 && count < 170, `${count}`)
  play(1)
  assert.equal(particles.length, count)
  assert.equal(effects.running, 1)
  effects.reset()
  assert.equal(bonnet.at(-1), 0)
  assert.equal(chunks.length, 0)
})

function describe(car) {
  return car.group.children.map(child => ({
    name: child.name, visible: child.visible, position: child.position.toArray(), rotation: child.rotation.toArray(),
    colors: child.geometry?.attributes.color?.array.slice(),
  }))
}

test('restore gives back the car as it was before every failure', () => {
  const fresh = createDrivingCar(() => 0, () => 0), car = createDrivingCar(() => 0, () => 0)
  const quiet = () => {}
  for (const outcome of catalogue) {
    const effects = createFailureEffects({
      ...silentBlast(), props: createProps(() => 0), particles: { emit: quiet, stats: () => ({ live: 0 }) }, debris: createDebris(() => 0), ground: () => 0,
      oil: { lay: quiet, lift: quiet, advance: quiet, clear: quiet }, camera: { direct: quiet }, car,
      sound: { bang: quiet, boom: quiet, pop: quiet, clang: quiet, steam: quiet, tick: quiet, whistle: quiet, scrape: quiet, fire: quiet },
    })
    const drive = createDrive(course)
    drive.failures = outcome.bit
    drive.failureSeverity = 1
    effects.observe(drive)
    for (let i = 0; i < 180; i++) effects.render(drive, 1 / 60, false)
    if (outcome.id === 'bonnetPop') assert.notDeepEqual(describe(car), describe(fresh))
    car.restore()
    assert.deepEqual(describe(car), describe(fresh), outcome.id)
  }
})

test('only the delayed outcomes leave the engine running down', () => {
  const life = mask => engineLife(mask, 77)
  assert.equal(life(0), Infinity)
  assert.equal(life(bit.seize | bit.limp), Infinity)
  assert.equal(life(bit.geyser), 1.5)
  assert.equal(life(bit.geyser | bit.smokeScreen), 1.5)
  assert.ok(life(bit.smokeScreen) >= 6 && life(bit.smokeScreen) <= 10)
  const state = { failures: bit.geyser, failureSeed: 77, failureAge: .75, engineFailed: false }
  assert.equal(dyingFraction(state), .5)
  assert.equal(dyingFraction({ ...state, failureAge: 9 }), 1)
  assert.equal(dyingFraction({ ...state, engineFailed: true }), 0)
  assert.equal(dyingFraction({ ...state, failures: bit.puff }), 0)
})

test('the smoke screen pours while the engine dies and clears 8 s later', () => {
  const { effects, drive, beats, particles, play } = stage(bit.smokeScreen)
  const life = engineLife(bit.smokeScreen, drive.failureSeed)
  assert.deepEqual(beats, [[{ rise: .6, push: -.8, attack: .8, hold: life, release: 2 }, .75]])
  play(4)
  assert.ok(Math.abs(particles.length / 2 / 4 - 45) < 5)
  play(life)
  const count = particles.length
  play(3)
  assert.ok(particles.length > count && particles.length < count + 50)
  play(2)
  assert.equal(effects.running, 0)
  const dead = stage(bit.smokeScreen | bit.seize)
  dead.play(4)
  const poured = dead.particles.length
  dead.play(1)
  assert.ok(dead.particles.length < poured + 20)
})

test('the geyser shoots up from the nose and settles into wisps', () => {
  const { effects, particles, whistles, play } = stage(bit.geyser)
  play(.5)
  assert.equal(whistles.length, 1)
  assert.ok(particles.length > 30 && particles.every(p => p.vy > 5.5))
  play(2.1)
  const count = particles.length
  play(10)
  assert.ok(particles.length > count + 40 && particles.length < count + 80)
  play(9.5)
  assert.equal(effects.running, 0)
})

test('a thrown rod oils the road only while the car moves', () => {
  for (const speed of [0, 60]) {
    const { drive, laid, chunks, ticks, play, effects } = stage(bit.rodThrow)
    assert.equal(chunks.length, 6)
    drive.speed = drive.vx = speed
    play(1.1)
    assert.equal(ticks.length, 10)
    const trail = laid.filter(([track]) => track === 0)
    if (!speed) assert.equal(laid.length, 0)
    else {
      assert.ok(trail.length > 60)
      assert.ok(trail.every(strip => Math.abs(strip[6] - strip[3] - .5) < 1e-9 && strip[7] === 1))
    }
    play(5)
    const drops = laid.filter(([track]) => track === 1)
    assert.equal(drops.length > 20, speed > 0)
    play(15)
    assert.equal(effects.running, 0)
  }
})

for (const mix of [['smokeScreen', 'geyser', 'rodThrow'], ['engineFire', 'exhaustDrop', 'smokeScreen']]) test(`${mix.join(', ')} together stay within the particle budget`, () => {
  const quiet = () => {}, particles = createParticles()
  const effects = createFailureEffects({
    ...silentBlast(), particles, debris: createDebris(() => 0), ground: () => 0, camera: { direct: quiet }, car: createDrivingCar(() => 0, () => 0),
    oil: { lay: quiet, lift: quiet, advance: quiet, clear: quiet },
    sound: { bang: quiet, boom: quiet, pop: quiet, clang: quiet, steam: quiet, tick: quiet, whistle: quiet, scrape: quiet, fire: quiet },
  })
  const drive = createDrive(course)
  drive.failures = mix.reduce((mask, id) => mask | bit[id], 0)
  drive.speed = 20
  effects.observe(drive)
  let peak = 0
  for (let i = 0; i < 60 * 8; i++) {
    particles.advance(1 / 60)
    effects.render(drive, 1 / 60, false)
    peak = Math.max(peak, particles.stats().live)
  }
  assert.ok(peak > 300 && peak < 700, `${peak}`)
})

test('a dropped exhaust hangs, and sparks and scrapes only while it moves', () => {
  const { effects, drive, particles, drops, scrapes, play } = stage(bit.exhaustDrop)
  const sparks = () => particles.filter(p => p.shape === 1).length
  play(.5)
  assert.ok(Math.abs(drops.at(-1) - .43) < .05)
  assert.equal(sparks(), 0)
  assert.ok(scrapes.every(level => level === 0))
  drive.speed = 20
  play(1)
  assert.ok(sparks() > 150 && sparks() < 300, `${sparks()}`)
  assert.equal(scrapes.at(-1), .8)
  drive.airborne = true
  const count = particles.length
  play(1)
  assert.equal(particles.length, count)
  assert.equal(scrapes.at(-1), 0)
  assert.ok(Math.max(...drops) <= .47)
  assert.equal(effects.running, 1)
  effects.reset()
  assert.equal(effects.running, 0)
})

test('the engine fire builds, burns, smoulders and blackens the nose once', () => {
  for (const [age, level] of [[0, 0], [3, 1], [25, 1], [31, .12], [60, .12]]) assert.ok(Math.abs(fireIntensity(age) - level) < 1e-9)
  for (const reduced of [false, true]) {
    const { particles, fires, soots, play } = stage(bit.engineFire, reduced)
    play(1.9)
    assert.deepEqual(soots, [])
    play(2)
    assert.deepEqual(soots, ['front'])
    assert.equal(fires.at(-1), 1)
    assert.ok(particles.filter(p => p.glow && !p.shape).length > 90)
    assert.equal(particles.some(p => p.shape === 2), !reduced)
    play(30)
    assert.equal(fires.at(-1), .12)
    assert.equal(soots.length, 1)
  }
})

test('only an extreme failure can draw a rare outcome', () => {
  for (const { rare, weights } of catalogue) if (rare) assert.deepEqual(weights.slice(0, 2), [0, 0])
  for (const severity of [.1, .35, .5, .6, .69]) for (let seed = 1; seed <= 4000; seed++) {
    assert.equal(drawFailure({ rng: seed, cylinders: 4 }, severity) & rares, 0)
  }
  assert.ok(drawFailure({ rng: 1, cylinders: 4 }, .8) & rares)
})

test('a dropped exhaust only ever joins another failure', () => {
  let joined = 0
  for (const severity of [.1, .5, .9, 1]) for (let seed = 1; seed <= 2000; seed++) {
    const mask = drawFailure({ rng: seed, cylinders: 4 }, severity)
    assert.notEqual(mask, bit.exhaustDrop)
    if (mask & bit.limp) assert.equal(mask & ~(bit.limp | bit.exhaustDrop), 0)
    if (mask === (bit.limp | bit.exhaustDrop)) joined++
  }
  assert.ok(joined > 0)
})

test('the Hollywood blast plays each step once and in order, however long the frames are', () => {
  for (const frame of [1 / 60, .4]) {
    const { effects, drive, booms, balls, stamps, flashes, launches, soots, chunks, particles } = stage(bit.hollywood)
    for (let age = 0; age < 22; age += frame) effects.render(drive, frame, false)
    assert.deepEqual(booms, [2, .5])
    assert.deepEqual(flashes, [1])
    assert.deepEqual(balls.map(({ radius }) => radius), [2.5, 1.4])
    assert.deepEqual(stamps, ['scorch', 'glow', 'ring'])
    assert.deepEqual(soots, ['front'])
    assert.deepEqual(launches.map(([part, { guide }]) => [part, guide.back]), [['bonnet', 3.4]])
    assert.deepEqual(chunks.map(({ part }) => part), blastParts)
    const columns = particles.filter(p => p.size === 1 && p.r < .1).length
    assert.ok(columns > 35 && columns < 45, `${columns}`)
  }
  const waiting = stage(bit.hollywood | bit.bonnetBlast)
  waiting.play(.4)
  assert.equal(waiting.flashes.length, 0)
  waiting.play(.2)
  assert.equal(waiting.flashes.length, 1)
})

test('no explosion flashes on any frame under reduced motion', () => {
  for (const mask of [bit.hollywood, bit.tankBlast]) for (const reduced of [false, true]) {
    const flash = createFlash()
    const { effects, drive } = stage(mask, reduced, 0, flash)
    let lit = 0
    for (let i = 0; i < 300; i++) {
      effects.render(drive, 1 / 60, reduced)
      if (flash.mesh.visible) lit++
    }
    if (reduced) assert.equal(lit, 0)
    else assert.ok(lit > 5)
    flash.dispose()
  }
})

test('the bonnet blast throws the bonnet once with the top of the engine', () => {
  const { booms, launches, chunks, beats, drive, scrapes, particles, play } = stage(bit.bonnetBlast)
  play(3)
  assert.deepEqual(booms, [1.4])
  assert.deepEqual(launches.map(([part, { guide }]) => [part, guide.back, Math.abs(guide.side)]), [['bonnet', 3.4, .8]])
  assert.deepEqual(chunks.map(({ part }) => part), topParts)
  assert.equal(beats.filter(([{ shake }]) => !shake).length, 1)
  assert.ok(scrapes.every(level => level === 0))
  Object.assign(drive, { frontDrop: .113, speed: 25 })
  const before = particles.length
  play(1)
  assert.equal(scrapes.at(-1), 1)
  assert.ok(particles.slice(before).filter(p => p.shape === 1).length > 100)
})

test('the engine leaves after the bonnet, sheds its top and burns where it lands', () => {
  const small = ['sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve', 'sparkPlug', 'valve']
  for (const [mask, launched, thrown, shed] of [
    [bit.engineEject, ['bonnet', 'engine'], [], ['rockerCover', 'carburettor', 'airFilter']],
    [bit.engineEject | bit.bonnetBlast, ['bonnet', 'engine'], topParts, []],
  ]) for (let round = 0; round < 2; round++) {
    const { effects, drive, booms, launches, chunks, beats, stamps, pieces, particles, play } = stage(mask)
    // The same show can run again in a later failure.
    if (round) {
      effects.reset()
      for (const list of [booms, launches, beats, stamps, chunks]) list.length = 0
      delete pieces.bonnet
      delete pieces.engine
      drive.failureAge = 0
      effects.observe(drive)
    }
    play(2)
    assert.deepEqual(booms, thrown.length ? [1.4, 1.5] : [1.5])
    assert.deepEqual(launches.map(([part]) => part), launched)
    assert.deepEqual(chunks.map(({ part }) => part), [...thrown, ...small, ...shed])
    const moves = beats.filter(([{ shake }]) => !shake).length
    assert.ok(!stamps.includes('scorch'))
    pieces.engine.landed = true
    play(1)
    assert.equal(beats.filter(([{ shake }]) => !shake).length, moves + 1)
    assert.equal(beats.filter(([{ shake }]) => shake === .5).length, 1)
    assert.equal(stamps.filter(kind => kind === 'scorch').length, 1)
    assert.deepEqual(chunks.slice(-4).map(({ part }) => part), ['piston', 'rod', 'piston', 'rod'])
    assert.equal(booms.length, thrown.length ? 2 : 1)
    const onBlock = () => particles.filter(({ x, y }) => y > 1.5 && Math.abs(x) < 1).length
    const burning = onBlock()
    play(1)
    assert.ok(onBlock() > burning + 20)
  }
})

test('burning fuel is laid behind both rear tyres only while the car moves on the road', () => {
  const { effects, drive, burning, booms, beats, chunks, fires, particles, play } = stage(bit.fireTrails)
  play(.5)
  assert.equal(burning.length, 0)
  drive.speed = 30
  drive.vx = 30
  play(1)
  const rows = burning.length
  assert.deepEqual([...new Set(burning.map(([track]) => track))].sort(), [0, 1])
  assert.ok(particles.filter(p => p.glow && p.vx > 20).length > 150)
  drive.airborne = true
  play(.5)
  assert.equal(burning.length, rows)
  drive.airborne = false
  play(4)
  const done = burning.length
  assert.ok(done > rows)
  assert.equal(fires.at(-1), .25)
  play(5.5)
  assert.equal(burning.length, done)
  assert.equal(fires.at(-1), 0)
  play(6)
  assert.equal(effects.running, 0)
  assert.deepEqual(booms, [1.2])
  assert.equal(beats.filter(([{ shake }]) => !shake).length, 1)
  assert.equal(chunks.length, 0)
})

test('the broadside smokes on all four tyres while the car is sideways', () => {
  const { drive, particles, booms, beats, chunks, play } = stage(bit.broadside)
  const { side, seconds } = broadsideThrow(drive.failureSeed)
  const [{ yaw, roll, hold }] = beats.find(([{ shake }]) => !shake)
  assert.ok(Math.sign(yaw) === -side && Math.sign(roll) === side && hold === seconds)
  Object.assign(drive, { speed: 20, sideslip: .6 })
  const before = particles.length
  play(1)
  const sideways = particles.length - before
  assert.ok(sideways > 200, `${sideways}`)
  Object.assign(drive, { sideslip: 0, seized: true })
  play(1)
  const locked = particles.length - before - sideways
  assert.ok(locked > .4 * sideways && locked < .6 * sideways)
  assert.deepEqual(booms, [.5])
  assert.equal(chunks.length, 0)
})

test('the tank goes off once, after its fuse, and throws the bumper back', () => {
  for (const frame of [1 / 60, .4]) {
    const { effects, drive, booms, beats, balls, flashes, stamps, soots, launches, chunks } = stage(bit.tankBlast)
    const fuse = failureMoment(drive.failures, drive.failureSeed, 'tankBlast')
    assert.ok(fuse >= 1.2 && fuse <= 2.5)
    let age = 0
    for (; age + frame < fuse; age += frame) effects.render(drive, frame, false)
    assert.equal(booms.length + balls.length + launches.length, 0)
    const moves = () => beats.filter(([{ shake }]) => !shake).map(([{ push }]) => push)
    assert.deepEqual(moves(), [1.5])
    for (; age < 20; age += frame) effects.render(drive, frame, false)
    assert.deepEqual(moves(), [1.5, -2.5])
    assert.deepEqual([booms, flashes, soots, stamps], [[2], [1], ['rear'], ['scorch', 'glow', 'ring']])
    assert.equal(balls.length, 1)
    assert.equal(chunks.length, 0)
    const [[part, { vx, vz, guide }], ...others] = launches
    assert.equal(others.length, 0)
    assert.equal(part, 'rearBumper')
    assert.equal(guide, undefined)
    assert.ok(vx * Math.cos(drive.heading) + vz * Math.sin(drive.heading) < -5)
  }
})

test('the loudest of two fires is the one that sounds', () => {
  const { fires, play } = stage(bit.fireTrails | bit.engineFire)
  play(5)
  assert.equal(fires.length, 300)
  assert.equal(fires.at(-1), 1)
})

test('the three last failures together stay within the particle budget', () => {
  const { drive, particles, play } = stage(bit.fireTrails | bit.broadside | bit.tankBlast)
  Object.assign(drive, { speed: 40, vx: 40, sideslip: .8 })
  let births = []
  for (let time = 0; time < 5; time += .1) {
    const before = particles.length
    play(.1)
    births.push(...particles.slice(before).map(({ life, age = 0 }) => ({ time, end: time + life - age })))
    const alive = births.filter(({ end }) => end > time).length
    assert.ok(alive < 1200, `${alive} at ${time}`)
  }
})

test('a blast throws the whole top of the engine', () => {
  const count = part => blastParts.filter(name => name === part).length
  assert.deepEqual(['airFilter', 'carburettor', 'rockerCover', 'camshaft', 'piston', 'rod', 'sparkPlug', 'valve'].map(count), [1, 1, 1, 1, 4, 4, 4, 14])
})

test('losing a second cylinder plays the limp show again', () => {
  const { effects, drive, bangs } = stage(0)
  drive.failures = bit.limp
  drive.cylinders = 3
  effects.observe(drive)
  effects.observe(drive)
  assert.equal(bangs.length, 1)
  drive.cylinders = 2
  drive.failureSeed = 9
  effects.observe(drive)
  effects.observe(drive)
  assert.equal(bangs.length, 2)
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
