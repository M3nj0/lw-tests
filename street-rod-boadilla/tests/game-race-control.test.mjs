import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createTrack } from '../src/track.ts'
import { createObstacles } from '../src/game/collision.ts'
import { stageImpact, stuntStages } from '../src/game/dev/crash-stage.ts'
import { takeOff } from '../src/game/chassis.ts'
import { blowEngine, coastOut, createCourse, createDrive, stepDrive } from '../src/game/course.ts'
import { bit } from '../src/game/failure.ts'
import { comboBit } from '../src/game/combos.ts'
import { prepareRace, raceControl, afterRace } from '../src/game/race-control.ts'

const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))
const entry = JSON.parse(readFileSync('public/tracks/index.json', 'utf8')).tracks[0]
const course = createCourse(createTrack({ version: 1, name: 'Sprint', points: [[0, 0], [30, 0]], checkpoints: [10, 20] }))
const dt = 1 / 120
const idle = { throttle: false, brake: false, steer: 0 }

function expectTenSecondsOfResults(scene, drive) {
  for (let frame = 1; frame < 600; frame++) {
    assert.equal(scene.step(drive, 1 / 60), 'report', `frame ${frame} after the report appeared`)
  }
  assert.equal(scene.step(drive, 1 / 60), 'reset')
}

function staged() {
  const drive = createDrive(course)
  drive.signalAt = 3
  const race = raceControl(drive, [12, 8, 6])
  function cross(x, when) {
    Object.assign(drive, { point: [x - .04, 0], speed: 10, gear: 1, activeTime: when })
    race.observe(stepDrive(course, drive, idle, dt))
  }
  return { drive, race, cross }
}

test('only a real handbrake slide at the line carries on before the automatic return', () => {
  for (const [handbrake, slip, drifting] of [[true, .24, true], [true, -.24, true], [false, .24, false], [true, 0, false]]) {
    const { drive, race, cross } = staged()
    cross(10, 4)
    cross(20, 6)
    Object.assign(drive, { point: [29.95, 0], speed: 20, heading: -slip, sideslip: slip,
      rearSlide: handbrake ? .9 : 0, activeTime: 9 })
    race.observe(stepDrive(course, drive, { ...idle, handbrake }, dt))
    assert.equal(race.result.outcome, 'finish')
    assert.equal(!!drive.finishDrift, drifting)
    if (!drifting) continue
    const report = afterRace('finish'), time = drive.finishedAt
    assert.ok(drive.speed > 19)
    assert.equal(report.step(drive, dt), 'report')
    let frames = 0
    while (report.step(drive, dt) !== 'home' && frames++ < 120) {
      assert.equal(coastOut(drive, dt), true)
      assert.equal(drive.finishedAt, time)
    }
    assert.ok(frames >= 30 && frames < 90)
    assert.ok(drive.point[0] > 34 && drive.point[0] < 41)
    assert.ok(Math.abs(drive.sideslip) < .1)
  }
})

test('the first track puts four timed gates on the common road past the roundabout', () => {
  const timed = prepareRace(track, entry.race)
  assert.equal(timed.checkpoints.length, 4)
  assert.equal(entry.race.seconds.length, 5)
  assert.deepEqual(timed.checkpoints, [150, 600, 1050, 1490].map(m => track.legs.at(-1).sample(m)))
  assert.deepEqual(track.checkpoints, [], 'training sessions keep their own gates')
})

test('Track 1 rounds each sector up and times out a millisecond after each cumulative deadline', () => {
  const marks = [23.83702613702085, 36.262088049013045, 51.66664110427421, 64.65789555265674, 77.52715801600178]
  assert.deepEqual(entry.race.seconds, marks.map((mark, i) => Math.ceil(mark - (marks[i - 1] ?? 0))))
  const timed = createCourse(prepareRace(track, entry.race))
  const deadlines = [24, 37, 53, 66, 79]
  function replay(crossings, late = -1) {
    const drive = createDrive(timed)
    drive.signalAt = 3
    const race = raceControl(drive, entry.race.seconds)
    for (const [i, mark] of crossings.entries()) {
      drive.activeTime = drive.signalAt + mark + (i === late ? .001 : 0)
      if (i === timed.checkpoints.length) drive.finishedAt = drive.activeTime
      else drive.checkpointTimes.push(drive.activeTime)
      race.observe(0)
      if (i === late) {
        assert.equal(race.result?.outcome, 'timeout', 'sector ' + (i + 1))
        break
      }
    }
    if (late < 0) assert.equal(race.result?.outcome, 'finish')
  }
  replay(marks)
  replay(deadlines)
  for (const i of deadlines.keys()) replay(deadlines, i)
})

test('only crossing before the jacket drops ends the race with a false start', () => {
  const { drive, race, cross } = staged()
  for (const [t, digit] of [[0, 3], [1, 2], [2, 1], [3, 0], [4, undefined]]) {
    drive.activeTime = t
    assert.equal(race.frame().countdown, digit)
    assert.equal(race.result, undefined)
  }
  cross(0, 2.99)
  assert.equal(race.result.outcome, 'falseStart')
  assert.ok(drive.speed > 0)
  assert.equal(race.frame().elapsed, 0)
  drive.activeTime = 5
  race.observe(7)
  assert.equal(race.result.elapsed, 0)
  const scene = afterRace(race.result.outcome)
  assert.equal(scene.step(drive, 0), 'report')
  expectTenSecondsOfResults(scene, drive)
  const late = staged()
  late.cross(0, 2.999)
  assert.equal(late.race.result, undefined)
})

test('a blown engine freezes the last split, plays the explosion and returns to the menu', () => {
  for (const mask of [bit.hollywood, bit.engineEject, bit.bonnetBlast, bit.tankBlast]) {
    const { drive, race, cross } = staged()
    cross(10, 7)
    drive.activeTime = 8
    blowEngine(drive, mask, .95)
    race.observe(0)
    assert.equal(race.result.outcome, 'engine')
    assert.equal(race.result.elapsed, 5)
    assert.equal(race.result.splits.length, 1)
    const scene = afterRace(race.result.outcome)
    assert.equal(scene.step(drive, 2.5), 'watch')
    drive.failureAge = 3.1
    assert.equal(scene.step(drive, .6), 'report')
    expectTenSecondsOfResults(scene, drive)
  }
})

test('the shift piston appears once with the actual failure and never holds the report', () => {
  for (const delayed of [false, true]) {
    const { drive } = staged()
    if (delayed) drive.comboPlan = comboBit.falseAlarm
    blowEngine(drive, bit.hollywood, .95, 'forced')
    const scene = afterRace('engine')
    if (delayed) {
      assert.equal(scene.takeBrokenShift(drive), false)
      blowEngine(drive, drive.held, drive.failureSeverity, drive.failureCause)
    }
    assert.equal(scene.takeBrokenShift(drive), true)
    assert.equal(scene.takeBrokenShift(drive), false)
    drive.failureAge = 3
    assert.equal(scene.step(drive, 3), 'report')
    assert.equal(afterRace('wreck').takeBrokenShift(drive), false)
    drive.failureCause = 'limiter'
    assert.equal(afterRace('engine').takeBrokenShift(drive), false)
  }
})

test('the engine report waits for a delayed blast, and drivable failures do not end a run', () => {
  const { drive, race } = staged()
  blowEngine(drive, bit.limp | bit.exhaustDrop, .3)
  race.observe(0)
  assert.equal(race.result, undefined)
  drive.comboPlan = comboBit.falseAlarm
  blowEngine(drive, bit.tankBlast, .9)
  race.observe(0)
  const scene = afterRace(race.result.outcome)
  assert.equal(scene.step(drive, 3), 'watch')
  drive.held = 0
  drive.failureAge = 3
  assert.equal(scene.step(drive, 2.3), 'report')
  expectTenSecondsOfResults(scene, drive)
})

test('an unlimited calibration keeps all four exact splits and the lap clock running', () => {
  const { drive } = staged()
  const race = raceControl(drive, entry.race.seconds, { unlimited: true })
  const marks = [100.125, 201.25, 300.375, 501.625]
  for (const mark of marks) {
    drive.activeTime = drive.signalAt + mark - 1
    race.observe(0)
    assert.equal(race.result, undefined)
    drive.activeTime += 1
    drive.checkpointTimes.push(drive.activeTime)
    race.observe(0)
    assert.equal(race.frame().remaining, Infinity)
    assert.equal(race.frame().elapsed, mark)
    assert.equal(race.frame().checkpoint, drive.checkpointTimes.length)
  }
  drive.activeTime = drive.finishedAt = drive.signalAt + 650.25
  race.observe(0)
  assert.equal(race.result.outcome, 'finish')
  assert.deepEqual(race.result.splits, marks)
  assert.equal(race.result.elapsed, 650.25)
})

test('the clock times out at each cumulative deadline even without a crossing', () => {
  for (const [index, deadline] of [15, 23, 29].entries()) {
    const { drive, race } = staged()
    drive.checkpointTimes = [13, 21].slice(0, index)
    drive.activeTime = deadline
    race.observe(0)
    assert.equal(race.result?.outcome, 'timeout')
    assert.equal(race.result.elapsed, deadline - drive.signalAt)
    assert.equal(race.frame().remaining, 0)
  }
})

test('a fast first sector banks time for a slower second sector and the finish', () => {
  const { drive, race } = staged()
  drive.activeTime = 12.25
  drive.checkpointTimes.push(12.25)
  race.observe(0)
  assert.equal(race.frame().remaining, 10.75)
  assert.equal(race.frame().budget, 10.75)
  drive.activeTime = 22
  drive.checkpointTimes.push(22)
  race.observe(0)
  assert.equal(race.frame().remaining, 7)
  assert.equal(race.frame().budget, 7)
  drive.finishedAt = drive.activeTime = 28.5
  race.observe(0)
  assert.equal(race.result.outcome, 'finish')
  assert.equal(race.frame().remaining, .5)
})

test('a gate before the deadline in the same tick adds time only once', () => {
  const { drive, race, cross } = staged()
  cross(20, 8)
  assert.equal(race.frame().checkpoint, 0)
  cross(10, 14.995)
  const frame = race.frame()
  assert.equal(frame.checkpoint, 1)
  assert.ok(Math.abs(frame.budget - (23 - drive.checkpointTimes[0])) < 1e-9)
  assert.ok(frame.remaining > 7.99 && frame.remaining < 8)
  cross(10, 17)
  assert.ok(race.frame().remaining < 6)
  cross(20, 19)
  cross(30, 24)
  assert.equal(race.result.outcome, 'finish')
  assert.deepEqual(race.result.splits, drive.checkpointTimes.map(t => t - 3))
  assert.equal(race.result.elapsed, drive.finishedAt - 3)
  assert.ok(drive.finishSpeed > 9)
  assert.ok(race.result.topSpeed >= drive.finishSpeed)
})

test('running out of time beats a late checkpoint or a late finish', () => {
  for (const last of [false, true]) {
    const { race, cross } = staged()
    if (last) {
      cross(10, 6)
      cross(20, 9)
      cross(30, 29.002)
    } else cross(10, 14.999)
    assert.equal(race.result.outcome, 'timeout')
    assert.equal(race.result.splits.length, last ? 2 : 0)
    assert.equal(race.frame().remaining, 0)
  }
})

function tumble(stunt, seed) {
  const road = createCourse(createTrack({ version: 1, name: 'Runout', points: [[0, 0], [10000, 0]], checkpoints: [] }))
  const obstacles = createObstacles()
  const { zone, kmh } = stuntStages[stunt ?? 'flip']
  const { ahead, right } = stageImpact(zone, kmh, .15)
  if (stunt) obstacles.add({ kind: 'bollard', at: [ahead, right], radius: .15, base: 0, bottom: 0, top: .64 })
  const drive = createDrive(road, undefined, seed, obstacles)
  Object.assign(drive, { point: [0, 0], signalAt: 0, speed: kmh / 3.6, forwardSpeed: kmh / 3.6, vx: kmh / 3.6, gear: 4 })
  drive.flight.plan = stunt
  if (!stunt) {
    Object.assign(drive, { bodyY: 1.6, roll: 2.4, rollRate: 10.5, verticalSpeed: -1 })
    takeOff(drive)
  }
  const race = raceControl(drive, [60])
  const tick = (input = idle) => race.observe(stepDrive(road, drive, input, dt))
  return { race, drive, tick }
}

test('a roll can drive on after landing, including an unplanned roll and a slow rock back onto the tyres', () => {
  for (const [plan, seed] of [['flip', 1], ['teeter', 6], ['barrel', 9], [undefined, 14]]) {
    const { race, drive, tick } = tumble(plan, seed)
    let turns = 0
    for (let i = 0; i < 1800; i++) {
      tick()
      assert.equal(race.result, undefined, `${plan} at tick ${i}`)
      if (drive.wreck.crashes && drive.flight.flying) turns++
      if (turns && !drive.flight.flying) break
    }
    assert.ok(turns > 100 && !drive.flight.flying && drive.pilot.aboard)
    const before = drive.activeTime
    for (let i = 0; i < 12; i++) tick({ ...idle, steer: 1, throttle: true })
    assert.ok(drive.steering < 0 && drive.throttle > 0)
    assert.ok(race.frame().elapsed > before)
    assert.equal(race.result, undefined)
    drive.wreck.crashes++
    drive.wreck.cause = 'square'
    race.observe(0)
    assert.equal(race.result.outcome, 'wreck')
  }
})

test('landing on the roof or side ends a roll only once motion has settled', () => {
  for (const plan of ['roof', 'side']) {
    const { race, drive, tick } = tumble(plan, 1)
    for (let i = 0; i < 1800 && !drive.flight.asleep; i++) {
      tick()
      if (!drive.flight.asleep) assert.equal(race.result, undefined)
    }
    assert.equal(drive.wreck.rest, plan)
    assert.equal(race.result.outcome, 'wreck')
  }
})

test('a destructive crash freezes the result while the wreck keeps moving', () => {
  const { drive, race, cross } = staged()
  cross(10, 12)
  drive.wreck.crashes++
  drive.activeTime = 14
  race.observe(7)
  const frozen = structuredClone(race.result)
  assert.equal(frozen.outcome, 'wreck')
  assert.equal(frozen.elapsed, 11)
  assert.equal(frozen.splits.length, 1)
  drive.activeTime = 40
  race.observe(15)
  assert.deepEqual(race.result, frozen)
  assert.equal(staged().race.result, undefined)
})

test('let the crash play before showing its stats, then reset even a stuck wreck', () => {
  const { drive } = staged()
  const scene = afterRace('wreck')
  drive.wreck.live = true
  assert.equal(scene.step(drive, 4), 'watch')
  drive.wreck.live = false
  assert.equal(scene.step(drive, .1), 'report')
  expectTenSecondsOfResults(scene, drive)
  drive.wreck.live = true
  const stuck = afterRace('wreck')
  assert.equal(stuck.step(drive, 15), 'report')
  expectTenSecondsOfResults(stuck, drive)
})

test('timeouts show the result immediately and a finish waits for touchdown before heading home', () => {
  const { drive } = staged()
  const timeout = afterRace('timeout')
  assert.equal(timeout.step(drive, 0), 'report')
  expectTenSecondsOfResults(timeout, drive)
  const finish = afterRace('finish')
  drive.flight.flying = true
  assert.equal(finish.step(drive, .5), 'report')
  drive.flight.flying = false
  assert.equal(finish.step(drive, .1), 'home')
  const rolled = afterRace('finish')
  drive.flight.flying = drive.flight.asleep = true
  assert.equal(rolled.step(drive, 2), 'home', 'an overturned landing after the line keeps the finish')
})
