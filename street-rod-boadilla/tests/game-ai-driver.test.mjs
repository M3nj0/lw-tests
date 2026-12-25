import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { runEpisode } from '../src/game/ai/episode.ts'
import { decodeModel } from '../src/game/ai/model.ts'
import { createPolicy } from '../src/game/ai/policy.ts'
import { createCourse } from '../src/game/course.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { prepareRace, raceControl } from '../src/game/race-control.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { aiModels, createAiDriver } from '../src/game/dev/ai-driver.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { drawSuite, watchRoad } from '../tools/ai/trials.mjs'

const read = name => readFile(new URL(`../src/game/ai/models/${name}.json`, import.meta.url), 'utf8')
const world = await loadWorld(), files = { robust: await read('track-1-robust'), clean: await read('track-1-clean'), fast: await read('track-1') }
const { weights, config, layers } = decodeModel(files.robust), seed = 11, count = 2000
const player = { ...idleFrame, steer: -1, brake: true }

// The frames of the trainer itself.
function train(file) {
  const { weights, config, layers } = decodeModel(file), frames = []
  const { time } = runEpisode(world, createRoute(world.track, world.terrain), createPolicy(weights, config, layers), seed, config, (_, frame) => frames.push(frame))
  return { frames, time }
}
const { frames: trained, time: trainedTime } = train(files.robust)

const adapter = () => {
  const ai = createAiDriver(world.track, world.terrain, files)
  ai.enable(true)
  return ai
}
// What the client does on each tick, without the screen.
function drives(ai, session, ticks) {
  const frames = []
  for (let i = 0; i < ticks && session.drive.finishedAt === undefined; i++) {
    const [input, shift] = ai.frame(session.drive, player, 5)
    frames.push(shift === undefined ? input : { ...input, shift })
    session.step(frames.at(-1))
  }
  return frames
}

test('while it is off, the tick takes what the player does', () => {
  const ai = createAiDriver(world.track, world.terrain, files), { drive } = createSession(world, seed)
  assert.equal(ai.frame(drive, player, 3)[0], player)
  assert.deepEqual(ai.frame(drive, player, 3), [player, 3])
  ai.enable(true)
  assert.notEqual(ai.frame(drive, player, 3)[0], player)
  ai.enable(false)
  assert.equal(ai.frame(drive, player)[0], player)
  assert.equal(ai.frame(drive, player)[1], undefined)
})

test('it drives like the trainer from the first tick to the finish', () => {
  assert.ok(trained.length > count)
  const ai = adapter(), frames = drives(ai, createSession(world, seed), Infinity)
  assert.deepEqual(frames.slice(0, count), trained.slice(0, count))
  assert.deepEqual(frames, trained)
  assert.equal(ai.finish, trainedTime)
})

test('a new drive starts without anything of the one before', () => {
  const ai = adapter()
  drives(ai, createSession(world, 3), 1501)
  assert.deepEqual(drives(ai, createSession(world, seed), count), trained.slice(0, count))
  assert.equal(ai.finish, undefined, 'a drive that was left has no time')
})

test('the lab picks which model drives, and a finish belongs to the one that drove', () => {
  const ai = adapter(), fast = train(files.fast), session = createSession(world, seed)
  assert.notDeepEqual(fast.frames.slice(0, count), trained.slice(0, count))
  ai.pick('fast')
  assert.deepEqual(drives(ai, session, Infinity), fast.frames)
  assert.equal(ai.finish, fast.time)
  ai.pick('clean')
  assert.deepEqual(drives(ai, createSession(world, seed), Infinity), train(files.clean).frames)
  ai.pick('robust')
  ai.frame(session.drive, player)
  assert.equal(ai.finish, undefined, 'the drive that is over was not its own')
  assert.deepEqual(drives(ai, createSession(world, seed), Infinity), trained)
  assert.equal(ai.finish, trainedTime)
})

test('every model finishes its lap in time, and the robust and clean drivers recover more starts', () => {
  const route = createRoute(world.track, world.terrain), finished = file => {
    const { weights, config, layers } = decodeModel(file)
    return drawSuite(route, 2).filter(({ kind }) => kind === 'standing').filter(({ seed, trial }) => runEpisode(world, route, createPolicy(weights, config, layers), seed, config, undefined, trial).time !== undefined).length
  }
  for (const file of Object.values(files)) assert.ok(train(file).time < 67)
  assert.ok(finished(files.robust) >= 28)
  assert.ok(finished(files.clean) >= 28)
  assert.equal(finished(files.fast), 22)
})

test('the robust model drives by default, and the clean one stays on the road', () => {
  assert.equal(aiModels[0], 'robust')
  const beside = file => {
    const { weights, config, layers } = decodeModel(file), route = createRoute(world.track, world.terrain), road = watchRoad(route)
    runEpisode(world, route, createPolicy(weights, config, layers), seed, config, road.witness)
    return road.metres()
  }
  assert.equal(beside(files.clean), 0)
  assert.equal(Math.round(beside(files.robust)), 27)
})

test('a finish of the player is not one of the AI driver', () => {
  const ai = adapter(), session = createSession(world, seed)
  drives(ai, session, 100)
  ai.enable(false)
  Object.assign(session.drive, { startedAt: 1, finishedAt: 50 })
  assert.equal(ai.finish, undefined)
})

test('it finds its place again when the lab moves the car', () => {
  const ai = adapter(), route = createRoute(world.track, world.terrain), { drive } = createSession(world, seed)
  ai.frame(drive, player)
  drive.point = route.pointAt(0, 1500)
  drive.heading = route.headingAt(0, 1500)
  const moved = Array.from({ length: config.decisionTicks }, () => ai.frame(drive, player)).at(-1)[0]
  const fresh = adapter().frame(drive, player)[0]
  assert.deepEqual(moved, fresh)
})

test('only the automatic driver waits for the jacket signal', () => {
  const ai = adapter(), { drive } = createSession(world, seed)
  drive.signalAt = 3
  drive.activeTime = 2.95
  assert.deepEqual(ai.frame(drive, player, 2), [idleFrame])
  ai.enable(false)
  assert.deepEqual(ai.frame(drive, player, 2), [player, 2])
  ai.enable(true)
  drive.activeTime = 3
  assert.equal(ai.frame(drive, player)[0].throttle, true)
})

test('the clean driver can complete every sector under the live race rules', async () => {
  const { race: plan } = JSON.parse(await readFile('public/tracks/index.json', 'utf8')).tracks[0]
  const track = prepareRace(world.track, plan), ai = adapter()
  ai.pick('clean')
  const session = createSession({ ...world, course: createCourse(track) }, seed)
  const { drive } = session
  drive.signalAt = 3
  const race = raceControl(drive, plan.seconds)
  const surfaces = await Promise.all(['nacedero', ...streetBands.map(([id]) => id)].map(async id =>
    JSON.parse(await readFile(`public/map-details/corridors/${id}-surfaces.json`, 'utf8'))))
  const limits = createTrackLimits(createRoute(track, world.terrain), track, surfaces)
  while (!race.result && drive.activeTime < 130) {
    const [frame, shift] = ai.frame(drive, idleFrame)
    race.observe(session.step({ ...frame, shift }))
    if (!race.result) assert.equal(limits.step(drive, tickSeconds), false)
  }
  assert.equal(drive.falseStartAt, undefined)
  assert.equal(race.result?.outcome, 'finish')
  assert.equal(race.result.splits.length, 4)
  assert.ok(race.result.splits.every((time, i, times) => time > (times[i - 1] ?? 0)))
  assert.equal(race.result.elapsed, drive.finishedAt - drive.signalAt)
})
