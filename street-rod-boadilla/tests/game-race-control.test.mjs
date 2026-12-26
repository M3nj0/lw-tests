import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createTrack } from '../src/track.ts'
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

test('a gate before the deadline in the same tick replaces the budget and can only count once', () => {
  const { drive, race, cross } = staged()
  cross(20, 8)
  assert.equal(race.frame().checkpoint, 0)
  cross(10, 14.995)
  const frame = race.frame()
  assert.equal(frame.checkpoint, 1)
  assert.equal(frame.budget, 8)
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
      cross(30, 15.002)
    } else cross(10, 14.999)
    assert.equal(race.result.outcome, 'timeout')
    assert.equal(race.result.splits.length, last ? 2 : 0)
    assert.equal(race.frame().remaining, 0)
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
