import assert from 'node:assert/strict'
import test from 'node:test'
import { kinds } from '../src/game/collision.ts'
import { drivingClock, tickSeconds } from '../src/game/clock.ts'
import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createCrashDirector, slowest } from '../src/game/crash-director.ts'
import { stageImpact, stuntStages } from '../src/game/dev/crash-stage.ts'
import { slowLevels } from '../src/game/sound.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const wallAt = (x, more = {}) => ({ kind: 'wall', at: [x, -40], to: [x, 40], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9, ...more })
const post = (kind, x, z = .12) => ({ kind, at: [x, z], radius: kind === 'tree' ? .2 : .13, base: 0, bottom: 0, top: kind === 'bollard' ? .64 : 6, crown: kind === 'tree' ? 2 : undefined })

function car(things, kmh, { seed = 1, sideslip = 0, gear = 4, plan } = {}) {
  const obstacles = createObstacles()
  for (const thing of things) obstacles.add(thing)
  const speed = kmh / 3.6
  const drive = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed, forwardSpeed: speed * Math.cos(sideslip), sideslip, gear })
  drive.flight.plan = plan
  return drive
}
function stunt(plan, seed) {
  const { zone, kmh } = stuntStages[plan], stage = stageImpact(zone, kmh, .15)
  return car([{ ...post('bollard', stage.ahead, stage.right), radius: .15 }], kmh, { seed, plan })
}
const run = (drive, seconds, each, input = coast) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, drive, input, tickSeconds)
    if (each?.(i) === false) break
  }
  return drive
}
const outcome = (kind, id) => kinds[kind].outcomes.find(one => one.id === id).bit

test('a crash that ends the race is judged on the tick of the blow', () => {
  for (const [name, drive] of [
    ['square', car([wallAt(8)], 160)], ['square', car([post('tree', 8)], 150)], ['square', car([post('lamppost', 8)], 150)],
    ['embed', Object.assign(car([wallAt(8)], 160), { crashPlan: outcome('wall', 'embed') })],
    ...['side', 'roof', 'flip', 'teeter'].map(id => ['stunt', stunt(id, 2)]),
  ]) {
    let first
    run(drive, 2, i => { if (drive.contactCount && first === undefined) first = drive.wreck.crashes })
    assert.equal(first, 1, name)
    assert.equal(drive.wreck.cause, name)
    assert.equal(drive.wreck.crashes, 1, 'one crash is one event')
  }
})

test('a wheel lost at speed and a radiator burst by a wreck count, and the slow ones do not', () => {
  for (const [kmh, crashes] of [[120, 1], [30, 0]]) {
    const drive = car([], kmh)
    run(drive, .1)
    Object.assign(drive.harm.limbs[1], { lost: true })
    drive.harm.lame = true
    run(drive, .1)
    assert.equal(drive.wreck.crashes, crashes)
    if (crashes) assert.equal(drive.wreck.cause, 'lostWheel')
  }
  let burst = 0
  for (let seed = 1; seed <= 40; seed++) {
    const drive = run(car([post('bollard', 8)], 150, { seed }), 1.5)
    assert.equal(drive.wreck.cause, drive.harm.steaming ? 'radiator' : undefined, 'a bollard flies and the car drives on')
    burst += drive.wreck.crashes
  }
  assert.ok(burst > 5 && burst < 35)
})

test('the director leaves every other contact alone', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const quiet = [
      ...[4, 14, 32, 90].flatMap(kmh => [car([wallAt(6)], kmh, { seed }), car([post('tree', 6)], kmh, { seed }), car([post('bollard', 6)], kmh, { seed }), car([post('sign', 6)], kmh, { seed })]),
      car([post('sign', 8)], 110, { seed }), car([post('youngTree', 8, .3)], 100, { seed }),
      Object.assign(car([{ ...wallAt(0), at: [-5, 1.6], to: [400, -14] }], 160, { seed })), stunt('hero', seed),
    ]
    for (const drive of quiet) {
      const director = createCrashDirector()
      run(drive, 3, () => assert.equal(director.pace(drive, tickSeconds, false), 1))
      assert.equal(drive.wreck.crashes, 0)
    }
  }
})

// Everything of a drive that is no function.
const picture = drive => JSON.stringify(drive, (key, value) => key === 'obstacles' || key === 'terrain' ? undefined : value)

test('a crash takes the same ticks with the director and without it', () => {
  for (const make of [() => car([wallAt(8)], 160, { seed: 3 }), () => stunt('flip', 5), () => car([post('lamppost', 8)], 150, { seed: 2 })]) {
    const results = [false, true].map(on => {
      const drive = make(), clock = drivingClock(), director = createCrashDirector()
      director.enabled = on
      let ticks = 0, now = 0, frames = 0
      const seen = [], real = performance.now
      performance.now = () => now
      try {
        clock.start(0)
        for (; ticks < 480; frames++) {
          now += 1000 / 60
          clock.setRate(now, director.pace(drive, 1 / 60, false))
          clock.pump(now, () => {
            if (ticks++ >= 480) return
            stepDrive(course, drive, { throttle: ticks < 200, brake: ticks > 300, steer: ticks % 90 < 40 ? 1 : 0 }, tickSeconds)
            if (ticks % 40 === 0) seen.push(picture(drive))
          })
          assert.ok(clock.fraction >= 0 && clock.fraction <= 1)
        }
      } finally { performance.now = real }
      return { seen, frames, time: drive.activeTime }
    })
    assert.deepEqual(results[1].seen, results[0].seen)
    assert.equal(results[1].time, results[0].time)
    assert.ok(results[1].frames > results[0].frames + 25, 'it only takes longer to watch')
  }
})

test('the slow motion eases in, holds by the force of the blow, and gives the full speed back', () => {
  const length = kmh => {
    const drive = car([wallAt(kmh / 3.6 * .2 + 2.2)], kmh), director = createCrashDirector()
    let rate = 1, least = 1, slow = 0, left = 0, last = 1
    for (let frame = 0; frame < 420; frame++) {
      for (left += rate * 2; left >= 1; left--) stepDrive(course, drive, coast, tickSeconds)
      rate = director.pace(drive, 1 / 60, false)
      assert.ok(Math.abs(rate - last) < .5, 'no jump')
      last = rate
      least = Math.min(least, rate)
      if (rate < slowest + .02) slow += 1 / 60
    }
    assert.ok(least >= slowest - 1e-9 && least < slowest + .01)
    assert.equal(rate, 1)
    return slow
  }
  const mild = length(125), hard = length(210)
  assert.ok(mild > .45 && hard > mild + .2 && hard < 1.35, `${mild} ${hard}`)
  // Reduced motion keeps the normal speed, and so does the switch of the lab.
  for (const off of ['reduced', 'switch']) {
    const drive = car([wallAt(8)], 160), director = createCrashDirector()
    director.enabled = off !== 'switch'
    run(drive, 2, () => assert.equal(director.pace(drive, tickSeconds, off === 'reduced'), 1))
    assert.equal(drive.wreck.crashes, 1)
  }
})

test('the clock carries the started part of a tick over a change of speed', () => {
  const clock = drivingClock(), real = performance.now
  let now = 0, ticks = 0
  performance.now = () => now
  try {
    clock.start(0)
    clock.pump(now = 12, () => ticks++)
    const before = clock.fraction
    clock.setRate(now, .2)
    clock.pump(now, () => ticks++)
    assert.ok(Math.abs(clock.fraction - before) < 1e-4)
    clock.pump(now += 1000 / 120 * 5, () => ticks++)
    assert.equal(ticks, 2)
    clock.setRate(now, 1)
    for (let i = 0; i < 60; i++) clock.pump(now += 1000 / 60, () => ticks++)
    assert.equal(ticks, 122)
  } finally { performance.now = real }
})

test('slow motion pulls the sound down and closes it, and normal speed leaves it as it is', () => {
  assert.deepEqual(slowLevels(1), { cents: 0, open: Infinity })
  const slow = slowLevels(.2)
  assert.ok(slow.cents < -900 && slow.cents > -1800 && slow.open < 1200)
  assert.ok(slowLevels(.6).open > 3000)
})
