import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runEpisode } from '../src/game/ai/episode.ts'
import { decodeModel } from '../src/game/ai/model.ts'
import { createPolicy } from '../src/game/ai/policy.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { createAiDriver } from '../src/game/dev/ai-driver.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const world = await loadWorld(), file = await readFile(new URL('../src/game/ai/models/track-1.json', import.meta.url), 'utf8')
const { weights, config, layers } = decodeModel(file), seed = 11, count = 2000
const player = { ...idleFrame, steer: -1, brake: true }

// The frames of the trainer itself.
const trained = []
let trainedTime
{
  const { time } = runEpisode(world, createRoute(world.track, world.terrain), createPolicy(weights, config, layers), seed, config, (_, frame) => trained.push(frame))
  trainedTime = time
}

const adapter = () => {
  const ai = createAiDriver(world.track, world.terrain, file)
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
  const ai = createAiDriver(world.track, world.terrain, file), { drive } = createSession(world, seed)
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
