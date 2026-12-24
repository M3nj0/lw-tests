import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { besideAsphalt, createJunctionFixtures, createRoundaboutFurniture } from '../src/editor/corridor-furniture.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { coversTree, keepsFurniture, lampColors, lampFootOf, readFurniture, readInstances, readTrees } from '../src/editor/standing.ts'
import { createObstacles, footprint, kinds } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { facingPost, postKinds, stageImpact } from '../src/game/dev/crash-stage.ts'
import { addPosts, alongLine } from '../src/game/posts.ts'
import { centreline, tilesAlong } from '../src/game/walls.ts'
import { createTrack } from '../src/track.ts'

const read = path => JSON.parse(readFileSync(`public/${path}`, 'utf8'))
const corridor = id => read(`map-details/corridors/${id}-surfaces.json`)
const nacedero = corridor('nacedero'), bands = streetBands.map(([id]) => corridor(id))
const corridors = { nacedero, roundabout: read('map-details/corridors/nacedero.json').roundabout.center, bands }
const road = centreline(createTrack(read('tracks/track-1-v1-draft.json')).legs), tiles = tilesAlong(road), near = alongLine(road)
const exported = id => {
  const bytes = gunzipSync(readFileSync(`public/map-details/objects/${id}.glb.gz`))
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
}
const withObjects = tiles.filter(id => existsSync(`public/map-details/objects/${id}.glb.gz`))
const treesOf = id => {
  const bytes = readFileSync(`public/trees/${id}.bin`)
  return readTrees(id, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
}

// Draw the street details without a browser.
function fixturesOf(ground = () => 0) {
  const context = new Proxy({}, { get: () => () => {}, set: () => true }), before = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => context }) }
  const fixtures = []
  try {
    for (const band of bands) createJunctionFixtures(band, ground, undefined, undefined, fixtures)
    for (const surfaces of [nacedero, ...bands]) createRoundaboutFurniture(surfaces, ground, fixtures)
  } finally { globalThis.document = before }
  return fixtures
}

test('every sign of the survey is drawn, beside the road and not on it', () => {
  const signs = fixturesOf().filter(({ kind }) => kind === 'sign')
  assert.equal(signs.length, bands.reduce((sum, { signs = [] }) => sum + signs.length, 0))
  for (const band of bands) for (const { point } of band.signs ?? []) {
    const spot = besideAsphalt(band, point)
    assert.notEqual(corridorSurfaceAt(band, ...spot), 'asphalt')
    assert.ok(Math.hypot(spot[0] - point[0], spot[1] - point[1]) < 2.6, 'close to where the survey has it')
  }
})

test('every lamp, sign and tree that the map draws near the track is solid', () => {
  const ground = () => 0, obstacles = createObstacles(), fixtures = fixturesOf(), lamps = [], walls = [], trees = []
  for (const tile of withObjects) {
    const furniture = readFurniture(exported(tile), corridors)
    lamps.push(...furniture.lamps.map(lamp => ({ ...lamp, tile })))
    walls.push(...furniture.walls)
  }
  for (const tile of tiles) trees.push(...treesOf(tile).filter(({ x, z }) => !coversTree(corridors, x, z)).map(tree => ({ ...tree, tile })))
  for (const [id] of streetBands) trees.push(...read(`map-details/corridors/${id}-frontage.json`).trees.map(({ point: [x, z], height, species }) => ({ x, z, height, species })))
  const { models, drawn } = addPosts(obstacles, { fixtures, lamps, walls, trees }, road, ground)
  const solid = (x, z) => obstacles.near(x, z, .5, []).some(({ ax, az, bx, bz, radius }) => Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) < .06 + (ax === bx ? 0 : radius))
  // Look at the drawn pieces themselves and not at the lists above.
  let poles = 0, crowns = 0
  for (const tile of withObjects) for (const { tint, matrix, size } of readInstances(exported(tile))) {
    if (!lampColors.has(tint) || !keepsFurniture(corridors, tint, matrix.elements)) continue
    const foot = lampFootOf(tint, matrix.elements)
    if (!near(...foot)) continue
    assert.ok(solid(...foot), `${tile}: part of a lamp at ${foot}`)
    if (size.y > 5) poles++
  }
  for (const { x, z } of trees) if (near(x, z)) {
    assert.ok(solid(x, z))
    crowns++
  }
  for (const { kind, point } of fixtures) assert.ok(solid(...point), `${kind} at ${point}`)
  assert.equal(models.size, fixtures.length)
  assert.equal(drawn.size, poles + crowns)
  assert.ok(poles > 50 && crowns > 600, `${poles} lamps and ${crowns} trees`)
  // Kinds and sizes follow the map.
  const count = kind => [...models.keys(), ...drawn.keys()].filter(id => obstacles.get(id).kind === kind).length
  assert.deepEqual([count('sign'), count('lamppost'), count('mast')], [20, 22, 1])
  assert.ok(count('youngTree') > 150 && count('tree') > 400)
})

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const sizes = { sign: [.035, 2.6], lamppost: [.13, 4.3], tallLamp: [.12, 5.6], tree: [.22, 8.4], youngTree: [.12, 4.4] }

// Send the car at a post that stands `right` metres off its middle.
export function meet(kind, kmh, { right = 0, seed = 1, seconds = 3, input = coast, plan = 0, each } = {}) {
  const obstacles = createObstacles(), [radius, height] = sizes[kind], speed = kmh / 3.6
  const id = obstacles.add({ kind, at: [footprint.length + radius + .1 * speed, right], radius, base: 0, bottom: 0, top: height, crown: kind.endsWith('ree') ? .4 * height : undefined })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], heading: 0, speed, forwardSpeed: speed, vx: speed, gear: 4, crashPlan: plan })
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    each?.(car, i)
  }
  return { car, id, obstacles, contact: car.contacts[0] }
}

test('a trunk stops the car at any speed and never lets it through', () => {
  for (const kmh of [30, 90, 160, 220]) for (const right of [0, .4]) {
    const { car, contact } = meet('tree', kmh, { right, each: car => assert.ok(!car.flight.flying && Math.abs(car.point[1]) < .3 ? car.point[0] < .1 * kmh / 3.6 + .3 : true, `${kmh} km/h at ${right}`) })
    assert.equal(contact.kind, 'tree')
    assert.ok(car.speed < .3 * kmh / 3.6)
  }
})

test('off its middle the car turns round the trunk, and a glancing blow only turns it aside', () => {
  const turned = ({ car }) => car.heading * 180 / Math.PI
  assert.ok(turned(meet('tree', 90, { right: .5 })) > 60, 'its nose stays at the trunk and its tail comes round')
  const corner = meet('tree', 90, { right: .8, seconds: .6 })
  assert.ok(turned(corner) < -40 && corner.car.speed > 3, 'a corner folds back and slips past')
  const brushed = meet('tree', 90, { right: footprint.width + .18 })
  assert.ok(brushed.car.contacts.length && brushed.car.speed * 3.6 > 45, `${brushed.car.speed * 3.6} km/h left`)
})

test('driving past without a touch does nothing', () => {
  for (const kind of Object.keys(sizes)) {
    const { car } = meet(kind, 120, { right: footprint.width + sizes[kind][0] + .05 })
    assert.equal(car.contactCount, 0)
    assert.equal(car.gone.length + car.leaning.length, 0)
  }
})

test('the lab can plant every kind of post, and finds a real one ahead of the road', () => {
  for (const kind of postKinds) assert.ok(kinds[kind] && stageImpact('front', 90, .1).ahead > 0)
  const line = Array.from({ length: 80 }, (_, i) => [2 * i, 0]), clear = () => 1
  const spot = facingPost([{ ax: 100, az: 6 }], line, clear, [0, 0])
  const way = [100 - spot.point[0], 6 - spot.point[1]], long = Math.hypot(...way)
  assert.ok(long > 20 && long < 35 && Math.abs(way[0] / long - spot.direction[0]) < 1e-9)
  assert.equal(facingPost([{ ax: 100, az: 6 }], line, () => .5, [0, 0]), undefined)
})
