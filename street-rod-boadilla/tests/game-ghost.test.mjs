import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Group, Vector3 } from 'three'
import { runEpisode } from '../src/game/ai/episode.ts'
import { decodeModel } from '../src/game/ai/model.ts'
import { createPolicy } from '../src/game/ai/policy.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { idleFrame } from '../src/game/ai/session.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createDrive, requestShift, stepDrive } from '../src/game/course.ts'
import { createAiDriver } from '../src/game/dev/ai-driver.ts'
import { createGhost } from '../src/game/dev/ghost.ts'
import { signalSeconds, startBeep } from '../src/game/starter.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const read = name => readFile(new URL(`../src/game/ai/models/${name}.json`, import.meta.url), 'utf8')
const world = await loadWorld(), files = { robust: await read('track-1-robust'), clean: await read('track-1-clean'), fast: await read('track-1') }

const ghosts = (scene = new Group()) => createGhost(world, createAiDriver(world.track, world.terrain, files), scene)
const start = () => Object.assign(createDrive(world.course, world.ground, 5, world.obstacles, world.terrain), { signalAt: signalSeconds })
// A player who sets off early, weaves and shifts up.
function play(drive, i) {
  if (i === 1) requestShift(drive, 1)
  if (i === 300) requestShift(drive, 2)
  stepDrive(world.course, drive, { ...idleFrame, throttle: true, steer: Math.sin(i / 90) / 3 }, tickSeconds)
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
    stepDrive(world.course, player, idleFrame, tickSeconds)
    beep = startBeep(from, player.activeTime)
    ghost.tick(player)
    assert.equal(ghost.drive.activeTime, 0)
  }
  const { point: [x, z] } = ghost.drive
  assert.deepEqual([x, z], start().point)
  stepDrive(world.course, player, idleFrame, tickSeconds)
  ghost.tick(player)
  assert.equal(ghost.drive.activeTime, tickSeconds)
  for (let i = 0; i < 240; i++) {
    stepDrive(world.course, player, idleFrame, tickSeconds)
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

test('its lap is the one of the trainer, counted from the signal, and it stays at the finish', () => {
  for (const [name, file] of Object.entries(files)) {
    const { weights, config, layers } = decodeModel(file), ghost = ghosts(), player = start()
    let lap
    runEpisode(world, createRoute(world.track, world.terrain), createPolicy(weights, config, layers), 1, config, drive => { lap = drive })
    ghost.enable(true)
    ghost.pick(name)
    for (let i = 0; i < 80 / tickSeconds && ghost.drive?.finishedAt === undefined; i++) {
      stepDrive(world.course, player, idleFrame, tickSeconds)
      ghost.tick(player)
    }
    const { drive } = ghost
    assert.ok(Math.abs(drive.finishedAt - lap.finishedAt) < 1e-6, name)
    assert.deepEqual(drive.point, lap.point)
    assert.equal(drive.startedAt, 0)
    for (let i = 0; i < 60; i++) ghost.tick(player)
    assert.deepEqual(drive.point, lap.point)
  }
})

test('each start gets a new one, but not a drive that is already on its way', () => {
  const ghost = ghosts(), player = start()
  for (let i = 0; i < 500; i++) stepDrive(world.course, player, idleFrame, tickSeconds)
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
