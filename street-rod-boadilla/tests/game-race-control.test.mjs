import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createTrack } from '../src/track.ts'
import { createCourse, createDrive, stepDrive } from '../src/game/course.ts'
import { prepareRace, raceControl } from '../src/game/race-control.ts'

const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))
const entry = JSON.parse(readFileSync('public/tracks/index.json', 'utf8')).tracks[0]
const course = createCourse(createTrack({ version: 1, name: 'Sprint', points: [[0, 0], [30, 0]], checkpoints: [10, 20] }))
const dt = 1 / 120
const idle = { throttle: false, brake: false, steer: 0 }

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

test('the first track puts four timed gates on the common road past the roundabout', () => {
  const timed = prepareRace(track, entry.race)
  assert.equal(timed.checkpoints.length, 4)
  assert.equal(entry.race.seconds.length, 5)
  assert.deepEqual(timed.checkpoints, [150, 600, 1050, 1500].map(m => track.legs.at(-1).sample(m)))
  assert.deepEqual(track.checkpoints, [], 'training sessions keep their own gates')
})

test('the countdown follows the jacket, and only crossing early raises the warning', () => {
  const { drive, race, cross } = staged()
  for (const [t, digit] of [[0, 3], [1, 2], [2, 1], [3, 0], [4, undefined]]) {
    drive.activeTime = t
    assert.equal(race.frame().countdown, digit)
    assert.equal(race.frame().falseStart, false)
  }
  cross(0, 2.99)
  assert.equal(race.frame().falseStart, true)
  assert.ok(drive.speed > 0)
  assert.equal(race.frame().elapsed, 0)
  drive.activeTime = 5
  assert.equal(race.frame().falseStart, false)
  assert.equal(race.frame().elapsed, 2)
  const late = staged()
  late.cross(0, 2.999)
  assert.equal(late.race.frame().falseStart, false)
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
