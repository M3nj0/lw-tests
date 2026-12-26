import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createCourse, createDrive, lockedRpm, requestShift, stepDrive } from '../src/game/course.ts'
import { createAiDriver } from '../src/game/dev/ai-driver.ts'
import { prepareRace, raceControl } from '../src/game/race-control.ts'
import { signalSeconds } from '../src/game/starter.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const read = async url => JSON.parse(await readFile(url, 'utf8'))
const world = await loadWorld()
const { race: plan } = (await read('public/tracks/index.json')).tracks[0]
const track = prepareRace(world.track, plan), course = createCourse(track)
const modelFile = new URL('../src/game/ai/models/track-1-sectors.json', import.meta.url)
const player = { ...idleFrame, steer: -1, brake: true }
const adapter = model => createAiDriver(track, world.terrain, model)
const session = () => createSession({ ...world, course }, 1)

function step(ai, active) {
  const [input, shift] = ai.frame(active.drive, player, 5)
  return active.step({ ...input, shift })
}

test('with the adapter disabled, the tick takes the player’s inputs and shift verbatim', () => {
  const ai = adapter({ version: 1, track: 'track-1-v1-draft', sectors: [], splits: [], elapsed: 0 })
  const { drive } = session()
  assert.equal(ai.frame(drive, player, 3)[0], player)
  assert.deepEqual(ai.frame(drive, player, 3), [player, 3])
  ai.enable(false)
  assert.deepEqual(ai.frame(drive, player), [player, undefined])
})

test('the adapter sends no inputs until the real start signal, and starts the policy on that tick', async () => {
  const model = await read(modelFile), ai = adapter(model), active = session()
  const { drive } = active, staged = drive.point
  const { createSectorPolicy } = await import('../src/game/ai/sector-policy.ts')
  const policy = createSectorPolicy(track, world.terrain, model)
  drive.signalAt = signalSeconds
  ai.enable(true)
  for (let i = 0; i < signalSeconds / tickSeconds; i++) {
    assert.deepEqual(ai.frame(drive, player, 2), [idleFrame])
    active.step(idleFrame)
  }
  assert.deepEqual(drive.point, staged)
  assert.equal(drive.startedAt, undefined)
  assert.equal(drive.falseStartAt, undefined)
  const { shift, ...expected } = policy(drive)
  assert.deepEqual(ai.frame(drive, player, 2), [expected, shift])
  active.step({ ...expected, shift })
  assert.equal(drive.startedAt, signalSeconds)
})

test('Sector best uses the selected gearbox for Torino launches and shifts', async () => {
  const ai = adapter(await read(modelFile))
  ai.enable(true)
  const drive = createDrive(course, world.ground, 1, world.obstacles, world.terrain, 'torino')
  assert.equal(ai.frame(drive, idleFrame)[1], 1)
  drive.gear = 1
  drive.forwardSpeed = 5500 / lockedRpm(1, 1, drive.model)
  assert.equal(ai.frame(drive, idleFrame)[1], undefined)
  drive.forwardSpeed = 6500 / lockedRpm(1, 1, drive.model)
  assert.equal(ai.frame(drive, idleFrame)[1], 2)
})

test('the Lab driver can take both alternate cars through all four gates and the finish', async () => {
  const ai = adapter(await read(modelFile))
  const surfaces = await Promise.all(['nacedero', ...streetBands.map(([id]) => id)].map(id =>
    read(`public/map-details/corridors/${id}-surfaces.json`)))
  const route = createRoute(track, world.terrain)
  ai.enable(true)
  for (const model of ['torino', 'mini']) {
    const drive = createDrive(course, world.ground, 1, world.obstacles, world.terrain, model)
    drive.signalAt = signalSeconds
    const race = raceControl(drive, plan.seconds)
    const limits = createTrackLimits(route, track, surfaces)
    while (!race.result && drive.activeTime < 130) {
      const [input, gear] = ai.frame(drive, idleFrame)
      if (gear !== undefined) requestShift(drive, gear)
      race.observe(stepDrive(course, drive, input, tickSeconds))
      if (!race.result) assert.equal(limits.step(drive, tickSeconds), false, `${model}: ${drive.point}`)
    }
    assert.equal(race.result?.outcome, 'finish', model)
    assert.equal(race.result.splits.length, 4)
  }
})

test('Sector best completes the actual checkpoints and road rules from the jacket signal', async () => {
  const model = await read(modelFile), ai = adapter(model), active = session()
  const { drive } = active
  drive.signalAt = signalSeconds
  const race = raceControl(drive, plan.seconds)
  const surfaces = await Promise.all(['nacedero', ...streetBands.map(([id]) => id)].map(id =>
    read(`public/map-details/corridors/${id}-surfaces.json`)))
  const limits = createTrackLimits(createRoute(track, world.terrain), track, surfaces)
  ai.enable(true)
  while (!race.result && drive.activeTime < 130) {
    race.observe(step(ai, active))
    if (!race.result) assert.equal(limits.step(drive, tickSeconds), false)
  }
  assert.equal(drive.falseStartAt, undefined)
  assert.equal(race.result?.outcome, 'finish')
  assert.equal(race.result.splits.length, model.splits.length)
  assert.equal(ai.finish, race.result.elapsed)
  assert.ok(Math.abs(ai.finish - model.elapsed) < 1e-6, `${ai.finish} versus ${model.elapsed}`)
  for (const [i, split] of race.result.splits.entries()) {
    assert.ok(Math.abs(split - model.splits[i]) < 1e-6, `sector ${i + 1}: ${split} versus ${model.splits[i]}`)
  }
})

test('the player can take over in motion and reactivating uses a fresh policy at that position', async () => {
  const model = await read(modelFile), ai = adapter(model), active = session()
  const { drive } = active
  drive.signalAt = 0
  ai.enable(true)
  for (let i = 0; i < 650; i++) step(ai, active)
  assert.ok(drive.speed > 5)
  ai.enable(false)
  const before = drive.heading
  for (let i = 0; i < 12; i++) {
    const [frame, shift] = ai.frame(drive, player)
    assert.equal(frame, player)
    assert.equal(shift, undefined)
    active.step(frame)
  }
  assert.notEqual(drive.heading, before)
  ai.enable(true)
  const fresh = adapter(model)
  fresh.enable(true)
  for (let i = 0; i < 60; i++) {
    const [frame, shift] = ai.frame(drive, player)
    assert.deepEqual([frame, shift], fresh.frame(drive, player))
    active.step({ ...frame, shift })
  }
  ai.enable(false)
  Object.assign(drive, { finishedAt: 60 })
  assert.equal(ai.finish, undefined)
})

test('a different drive begins again at the first sector and leaves the previous one alone', async () => {
  const model = await read(modelFile), ai = adapter(model), first = session(), second = session()
  first.drive.signalAt = second.drive.signalAt = 0
  ai.enable(true)
  for (let i = 0; i < 1250; i++) step(ai, first)
  const fresh = adapter(model)
  fresh.enable(true)
  const leftAt = first.drive.point
  for (let i = 0; i < 280; i++) {
    const [frame, shift] = ai.frame(second.drive, player)
    assert.deepEqual([frame, shift], fresh.frame(second.drive, player))
    second.step({ ...frame, shift })
  }
  assert.equal(first.drive.point, leftAt)
  assert.equal(ai.finish, undefined)
})

test('moving the hatch far away in the lab resets the policy’s view of the road', async () => {
  const model = await read(modelFile), ai = adapter(model), current = session()
  current.drive.signalAt = 0
  ai.enable(true)
  for (let i = 0; i < 200; i++) step(ai, current)
  const route = createRoute(track, world.terrain)
  current.drive.point = route.pointAt(0, 1500)
  current.drive.heading = route.headingAt(0, 1500)
  const fresh = adapter(model)
  fresh.enable(true)
  assert.deepEqual(ai.frame(current.drive, player), fresh.frame(current.drive, player))
})

test('Track 2 Lab driver reproduces the ghost times from the jacket with every car', async () => {
  const town = await loadWorld('track-2')
  const plan = (await read('public/tracks/index.json')).tracks[1].race
  const road = prepareRace(town.track, plan), course = createCourse(road)
  const route = createRoute(road, town.terrain)
  const models = await Promise.all(['sectors', 'mini', 'torino'].map(name => read('src/game/ai/models/track-2-' + name + '.json')))
  const surfaces = await Promise.all(['nacedero', ...streetBands.map(([id]) => id)].map(id =>
    read('public/map-details/corridors/' + id + '-surfaces.json')))
  const ai = createAiDriver(road, town.terrain, ...models)
  ai.enable(true)
  for (const model of models) {
    const active = createSession({ ...town, course }, 7, model.car ?? 'hatch')
    const { drive } = active
    drive.signalAt = signalSeconds
    const race = raceControl(drive, plan.seconds)
    const limits = createTrackLimits(route, road, surfaces, plan.roundabout)
    while (!race.result && drive.activeTime <= 75) {
      race.observe(step(ai, active))
      if (!race.result) assert.equal(limits.step(drive, tickSeconds), false, drive.model)
    }
    assert.equal(race.result?.outcome, 'finish', drive.model)
    assert.equal(drive.contactCount, 0, drive.model)
    assert.ok(Math.abs(race.result.elapsed - model.elapsed) < 1e-6, drive.model)
  }
})
