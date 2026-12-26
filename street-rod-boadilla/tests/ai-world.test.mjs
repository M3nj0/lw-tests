import assert from 'node:assert/strict'
import test from 'node:test'
import { lineOfSight } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createSession } from '../src/game/ai/session.ts'
import { listObstacles } from '../src/game/ai/world.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const world = await loadWorld(), solid = listObstacles(world)

test('the world is built from the files on disk, without a browser', () => {
  assert.equal(world.track.name, 'track 1')
  assert.deepEqual(world.onTheRoad, [])
  assert.equal(globalThis.document, undefined, 'the stand-in for the browser is gone')
  for (const leg of world.track.legs) for (let along = 0; along < leg.lengthMeters; along += 5) {
    const { point } = leg.sample(along)
    assert.ok(Number.isFinite(world.ground(...point)), `ground at ${point}`)
    assert.ok(world.terrain.surfaceAt(...point), `surface at ${point}`)
  }
})

// The same numbers as in the browser. After a change of the map, compare both again and then correct them here.
test('everything solid in the game is solid here', () => {
  const counts = {}
  for (const { kind } of solid) counts[kind] = (counts[kind] ?? 0) + 1
  assert.deepEqual(counts, {
    bollard: 36, wall: 5904, parapet: 340, railing: 14, hedge: 577, tallLamp: 148, youngTree: 246, plinth: 1, mast: 1, sign: 20, lamppost: 22, tree: 560,
  })
  for (const { kind, base, bottom, top } of solid) assert.ok(Number.isFinite(base) && top > bottom, kind)
})

test('a car driven straight at a bollard at 80 km/h strikes it', () => {
  const speed = 80 / 3.6, away = 12, clear = lineOfSight(world.obstacles)
  let struck = 0
  for (const { id, ax, az, base } of solid.filter(({ kind }) => kind === 'bollard')) {
    const heading = [...Array(16).keys()].map(i => i * Math.PI / 8).find(way => {
      const x = ax - away * Math.cos(way), z = az - away * Math.sin(way)
      return Math.abs(world.ground(x, z) - base) < .4 && clear(ax, base + .5, az, x, base + .5, z) === 1 &&
        solid.every(other => other.id === id || other.kind === 'wall' || Math.hypot(other.ax - x, other.az - z) > 3)
    })
    if (heading === undefined) continue
    const car = Object.assign(createDrive(world.course, world.ground, 1, world.obstacles, world.terrain), {
      point: [ax - away * Math.cos(heading), az - away * Math.sin(heading)], heading, gear: 3,
      speed, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading), bodyY: base,
    })
    for (let i = 0; i < 90; i++) stepDrive(world.course, car, { throttle: false, brake: false, steer: 0 }, 1 / 120)
    if (car.contacts.some(contact => contact.obstacle === id && contact.kind === 'bollard')) struck++
  }
  assert.ok(struck >= 10, `${struck} bollards struck`)
})

test('sector trials use the selected car from the grid', () => {
  for (const model of ['torino', 'mini', 'hatch']) assert.equal(createSession(world, 1, model).drive.model, model)
})
