import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createTrack } from '../src/track.ts'
import { createCourse, createDrive } from '../src/game/course.ts'
import { prepareRace, raceControl } from '../src/game/race-control.ts'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { trackOpponents } from '../src/game/score.ts'

const json = path => JSON.parse(readFileSync('public/' + path + '.json', 'utf8'))
const { tracks, active } = json('tracks/index')
const track = createTrack(json('tracks/track-2'))

test('both selectable courses share the starting grid and leave Track 1 timed', () => {
  assert.deepEqual(tracks.map(row => row.id), ['track-1-v1-draft', 'track-2'])
  assert.equal(active, tracks[0].id)
  assert.deepEqual(tracks[0].race.seconds, [24, 13, 16, 13, 13])
  assert.ok(!tracks[0].race.unlimited)
  assert.deepEqual(tracks[1].garage, tracks[0].garage)
  assert.deepEqual(track.start, createTrack(json('tracks/' + active)).start)
  assert.equal(trackOpponents(tracks[1].id).length, 10)
})

test('Track 2 calibration never expires and keeps all four splits and the finish time on successive laps', () => {
  const plan = { ...tracks[1].race, unlimited: true, seconds: [] }
  const course = createCourse(prepareRace(track, plan))
  assert.equal(course.checkpoints.length, 4)
  for (let lap = 0; lap < 2; lap++) {
    const drive = createDrive(course)
    drive.signalAt = 3
    const race = raceControl(drive, plan.seconds, plan)
    for (const [i] of course.checkpoints.entries()) {
      drive.activeTime = 3 + (i + 1) * 1000
      drive.checkpointTimes.push(drive.activeTime)
      race.observe(1)
      assert.equal(race.result, undefined)
      assert.equal(race.frame().remaining, Infinity)
    }
    drive.finishedAt = drive.activeTime = 5003.125
    race.observe(1)
    assert.equal(race.result.outcome, 'finish')
    assert.deepEqual(race.result.splits, [1000, 2000, 3000, 4000])
    assert.equal(race.result.elapsed, 5000.125)
  }
})

test('the link from Pedro González to Radio Peninsular has continuous driveable pavement under both tyres', () => {
  const roads = ['nacedero', ...streetBands.map(([id]) => id)].map(id => json('map-details/corridors/' + id + '-surfaces'))
  const terrain = createTerrainMap(roads)
  for (let m = 965; m < 1340; m += .25) {
    const { point: [x,z], direction: [dx,dz] } = track.legs[0].sample(m)
    for (const side of [-.9, 0, .9]) {
      const surface = terrain.surfaceAt(x - dz * side, z + dx * side)
      assert.ok(surface === surfaceNumber.asphalt || surface === surfaceNumber.stone, 'missing road at ' + m)
    }
  }
})

test('Track 2 rounds each leg up and carries spare seconds over all four gates', () => {
  const plan = tracks[1].race
  const splits = [17.293, 33.010, 40.782, 52.533, 65.620]
  assert.deepEqual(plan.seconds, splits.map((t, i) => Math.ceil(t - (splits[i - 1] ?? 0))))
  const course = createCourse(prepareRace(track, plan))
  const drive = createDrive(course)
  drive.signalAt = 3
  const race = raceControl(drive, plan.seconds, plan)
  for (const [i, t] of splits.entries()) {
    drive.activeTime = 3 + t
    if (i === 4) drive.finishedAt = drive.activeTime
    else drive.checkpointTimes.push(drive.activeTime)
    race.observe(1)
    assert.ok(Math.abs(race.frame().remaining - ([34, 42, 54, 68, 68][i] - t)) < 1e-6)
  }
  assert.equal(race.result.outcome, 'finish')
  const late = createDrive(course)
  late.signalAt = 3
  const timeout = raceControl(late, plan.seconds, plan)
  late.activeTime = 21
  timeout.observe(0)
  assert.equal(timeout.result?.outcome, 'timeout')
})
