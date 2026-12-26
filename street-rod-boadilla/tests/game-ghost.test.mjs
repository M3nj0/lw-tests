import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Group, Vector3 } from 'three'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { idleFrame } from '../src/game/ai/session.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createCourse, createDrive, requestShift, stepDrive } from '../src/game/course.ts'
import { createAiDriver } from '../src/game/dev/ai-driver.ts'
import { createGhost } from '../src/game/dev/ghost.ts'
import { prepareRace } from '../src/game/race-control.ts'
import { signalSeconds, startBeep } from '../src/game/starter.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const read = async url => JSON.parse(await readFile(url, 'utf8'))
const world = await loadWorld()
const { race: plan } = (await read('public/tracks/index.json')).tracks[0]
const track = prepareRace(world.track, plan), course = createCourse(track)
const route = createRoute(track, world.terrain)
const surfaces = await Promise.all(['nacedero', ...streetBands.map(([id]) => id)].map(id =>
  read(`public/map-details/corridors/${id}-surfaces.json`)))
const modelFile = new URL('../src/game/ai/models/track-1-sectors.json', import.meta.url)
const model = await read(modelFile)

const ghosts = (scene = new Group(), budgets = plan.seconds) => createGhost(
  { ...world, track, course, route, surfaces, budgets }, createAiDriver(track, world.terrain, model), scene,
)
const start = () => Object.assign(createDrive(course, world.ground, 5, world.obstacles, world.terrain), { signalAt: signalSeconds })
// A player who sets off early, weaves and shifts up.
function play(drive, i) {
  if (i === 1) requestShift(drive, 1)
  if (i === 300) requestShift(drive, 2)
  stepDrive(course, drive, { ...idleFrame, throttle: true, steer: Math.sin(i / 90) / 3 }, tickSeconds)
}
const plain = ({ ground, obstacles, terrain, ...drive }) => structuredClone(drive)

test('without the tick in the lab there is no ghost', () => {
  const scene = new Group(), ghost = ghosts(scene), player = start(), before = plain(player)
  ghost.tick(player)
  ghost.render(player, 0, new Vector3())
  assert.equal(ghost.drive, undefined)
  assert.equal(scene.children.length, 0)
  assert.deepEqual(plain(player), before)
})

test('it stands still up to the third beep, and moves after it', () => {
  const ghost = ghosts(), player = start()
  ghost.enable(true)
  let beep
  while (beep !== 'go') {
    const from = player.activeTime
    stepDrive(course, player, idleFrame, tickSeconds)
    beep = startBeep(from, player.activeTime)
    ghost.tick(player)
    assert.equal(ghost.drive.activeTime, 0)
  }
  const { point: [x, z] } = ghost.drive
  assert.deepEqual([x, z], start().point)
  stepDrive(course, player, idleFrame, tickSeconds)
  ghost.tick(player)
  assert.equal(ghost.drive.activeTime, tickSeconds)
  for (let i = 0; i < 240; i++) {
    stepDrive(course, player, idleFrame, tickSeconds)
    ghost.tick(player)
  }
  assert.ok(Math.hypot(ghost.drive.point[0] - x, ghost.drive.point[1] - z) > 5)
})

test('the drive of the player is the same with it and without it', () => {
  const ghost = ghosts(), beside = start(), alone = start(), size = world.obstacles.size
  ghost.enable(true)
  for (let i = 0; i < 2400; i++) {
    play(alone, i)
    play(beside, i)
    ghost.tick(beside)
    ghost.render(beside, .5, new Vector3())
  }
  assert.ok(ghost.drive.activeTime > 10)
  assert.deepEqual(plain(beside), plain(alone))
  assert.equal(world.obstacles.size, size)
})

test('its lap and checkpoints match Sector best from zero, and it stays at the finish', () => {
  const ghost = ghosts(), player = start()
  ghost.enable(true)
  for (let i = 0; i < (model.elapsed + signalSeconds + 8) / tickSeconds && !ghost.result; i++) {
    stepDrive(course, player, idleFrame, tickSeconds)
    ghost.tick(player)
  }
  const { drive, result } = ghost
  assert.equal(result?.outcome, 'finish')
  assert.equal(drive.startedAt, 0)
  assert.equal(drive.finishedAt, result.elapsed)
  assert.equal(result.splits.length, model.splits.length)
  assert.ok(Math.abs(result.elapsed - model.elapsed) < 1e-6, `${result.elapsed} versus ${model.elapsed}`)
  for (const [i, split] of result.splits.entries()) {
    assert.ok(Math.abs(split - model.splits[i]) < 1e-6, `sector ${i + 1}: ${split} versus ${model.splits[i]}`)
  }
  for (let i = 0; i < 150; i++) ghost.tick(player)
  const at = drive.point
  for (let i = 0; i < 60; i++) ghost.tick(player)
  assert.deepEqual(drive.point, at)
})

test('a late ghost times out under the same sector deadlines as the player', () => {
  const ghost = ghosts(undefined, [.05, ...plan.seconds.slice(1)]), player = start()
  ghost.enable(true)
  for (let i = 0; i < 500 && !ghost.result; i++) {
    stepDrive(course, player, idleFrame, tickSeconds)
    ghost.tick(player)
  }
  assert.equal(ghost.result?.outcome, 'timeout')
  assert.equal(ghost.result.elapsed, .05)
  assert.equal(ghost.drive.finishedAt, undefined)
  const at = ghost.drive.point
  ghost.tick(player)
  assert.equal(ghost.drive.point, at)
})

test('each start gets a new one, but not a drive that is already on its way', () => {
  const ghost = ghosts(), player = start()
  for (let i = 0; i < 500; i++) stepDrive(course, player, idleFrame, tickSeconds)
  ghost.enable(true)
  ghost.tick(player)
  assert.equal(ghost.drive, undefined)
  const next = start()
  ghost.render(next, 0, new Vector3())
  const first = ghost.drive
  assert.equal(first.activeTime, 0)
  ghost.render(start(), 0, new Vector3())
  assert.notEqual(ghost.drive, first)
  ghost.enable(false)
  assert.equal(ghost.drive, undefined)
})

test('one sees through it, it casts no shadow, and it is gone where both cars are one', () => {
  const scene = new Group(), ghost = ghosts(scene), player = start(), at = new Vector3()
  ghost.enable(true)
  ghost.render(player, 0, at)
  const [group] = scene.children
  assert.ok(group.visible)
  let colours = 0
  group.traverse(({ isMesh, material, castShadow, layers }) => {
    if (!isMesh || !layers.mask) return
    assert.equal(castShadow, false)
    assert.ok(material.transparent)
    if (!material.colorWrite) return
    colours++
    assert.ok(material.opacity >= .4 && material.opacity <= .5)
  })
  assert.ok(colours > 4)
  ghost.render(player, 0, group.position.clone())
  assert.equal(group.visible, false)
  ghost.render(player, 0, at)
  assert.ok(group.visible)
  ghost.render(player, 0)
  assert.equal(group.visible, false)
  ghost.dispose()
  assert.equal(scene.children.length, 0)
})

test('the Track 2 ghost takes all four gates and finishes within the calibrated clock', async () => {
  const town = await loadWorld('track-2')
  const plan = (await read('public/tracks/index.json')).tracks[1].race
  const road = prepareRace(town.track, plan)
  const course = createCourse(road)
  const models = await Promise.all(['sectors', 'mini', 'torino'].map(name => read('src/game/ai/models/track-2-' + name + '.json')))
  const scene = new Group()
  const ghost = createGhost({
    ...town, track: road, course, route: createRoute(road, town.terrain), surfaces, budgets: plan.seconds,
  }, createAiDriver(road, town.terrain, ...models), scene)
  ghost.enable(true)
  for (const model of models) {
    const car = model.car ?? 'hatch'
    const player = createDrive(course, town.ground, 1, town.obstacles, town.terrain, car)
    player.signalAt = signalSeconds
    ghost.render(player, 0, new Vector3())
    assert.equal(scene.children.length, 1)
    assert.equal(ghost.drive.model, car)
    for (let i = 0; i < 75 / tickSeconds && !ghost.result; i++) {
      player.activeTime += tickSeconds
      ghost.tick(player)
    }
    assert.equal(ghost.result?.outcome, 'finish', car)
    assert.equal(ghost.drive.contactCount, 0, car)
    assert.equal(ghost.result.splits.length, 4)
    ghost.result.splits.forEach((time, i) => assert.ok(Math.abs(time - model.splits[i]) < 1e-6, car))
    assert.ok(Math.abs(ghost.result.elapsed - model.elapsed) < 1e-6, car)
  }
  ghost.dispose()
  assert.equal(scene.children.length, 0)
})
