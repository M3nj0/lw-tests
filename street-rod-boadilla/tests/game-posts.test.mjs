import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import * as THREE from 'three'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { besideAsphalt, createJunctionFixtures, createRoundaboutFurniture } from '../src/editor/corridor-furniture.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { coversTree, keepsFurniture, lampColors, lampFootOf, readFurniture, readInstances, readTrees } from '../src/editor/standing.ts'
import { createObstacles, footprint, kinds } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { facingPost, postKinds, stageImpact } from '../src/game/dev/crash-stage.ts'
import { addPosts, alongLine } from '../src/game/posts.ts'
import { centreline, tilesAlong } from '../src/game/walls.ts'
import { takeOff } from '../src/game/chassis.ts'
import { createCrashEffects } from '../src/game/crash-effects.ts'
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
export function meet(kind, kmh, { right = 0, seed = 1, seconds = 3, input = coast, plan = 0, gear = 4, each } = {}) {
  const obstacles = createObstacles(), [radius, height] = sizes[kind], speed = kmh / 3.6
  const id = obstacles.add({ kind, at: [footprint.length + radius + .1 * speed, right], radius, base: 0, bottom: 0, top: height, crown: kind.endsWith('ree') ? .4 * height : undefined })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], heading: 0, speed, forwardSpeed: speed, vx: speed, gear, crashPlan: plan })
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
  for (const right of [.6, .66, .72]) assert.ok(turned(meet('tree', 90, { right })) > 60, `also ${right} m off it`)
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

const bitOf = (kind, id) => kinds[kind].outcomes.find(outcome => outcome.id === id).bit

test('a sign quivers at a tap, leans for good when pushed and gives way when the car keeps pushing', () => {
  const tap = meet('sign', 4)
  assert.equal(tap.contact.tier, 'tap')
  assert.equal(tap.car.leaning.length + tap.car.gone.length, 0)
  const lean = meet('sign', 18), softer = meet('sign', 10)
  assert.ok(lean.car.leaning[0].angle > softer.car.leaning[0].angle && softer.car.leaning[0].angle > .1)
  assert.equal(lean.car.gone.length, 0)
  const pushed = meet('sign', 10, { input: { ...coast, throttle: true }, gear: 1, seconds: 5 })
  assert.deepEqual(pushed.car.gone, [pushed.id])
  assert.ok(pushed.car.leaning[0].angle > 1.4 && pushed.car.point[0] > 5, 'flat, and the car goes on over it')
})

test('from 20 km/h a sign folds or flies and takes 2 to 5% of the speed', () => {
  const drawn = new Set()
  for (let seed = 1; seed <= 40; seed++) for (const kmh of [24, 40, 90, 150]) {
    const { car, contact } = meet('sign', kmh, { seed, seconds: .4 + .1 }), id = kinds.sign.outcomes.find(({ bit }) => bit === contact.outcome).id
    drawn.add(id)
    assert.ok(id !== 'hold' && id !== 'lean')
    assert.ok(car.speed * 3.6 > (kmh < 30 ? .88 : .92) * kmh, `${car.speed * 3.6} of ${kmh} km/h left after ${id}`)
    assert.ok(!car.flight.flying)
  }
  assert.deepEqual([...drawn].sort(), ['fold', 'hook', 'shear', 'tear'])
})

test('a torn-out pole cartwheels, comes to lie on the ground and stays an obstacle', () => {
  for (let seed = 1; seed <= 25; seed++) {
    let highest = 0, turned = 0
    const { car } = meet('sign', 90, { seed, seconds: 9, plan: bitOf('sign', 'tear'), each: ({ loose: [body] }) => {
      if (!body) return
      highest = Math.max(highest, body.y)
      turned = Math.max(turned, Math.abs(body.rod.tip))
    } })
    const [body] = car.loose
    assert.ok(body.resting && body.y < .12, `seed ${seed}: at rest ${body.y} m up`)
    assert.ok(Math.abs(Math.cos(body.rod.tip)) < .05, 'flat')
    assert.ok(highest > 2 && turned > 1.5, `${highest} m, ${turned} rad`)
    assert.ok(body.top < .2, 'low enough to drive over')
  }
})

test('the plate of a sign can sail on ahead, and the pole can hang on for a while', () => {
  const shear = meet('sign', 90, { plan: bitOf('sign', 'shear'), seconds: 8 }), [plate] = shear.car.loose
  assert.equal(plate.kind, 'plate')
  assert.ok(plate.resting && plate.x > 30 && shear.car.leaning[0].angle > 1.4)
  let carried = 0
  const hook = meet('sign', 90, { plan: bitOf('sign', 'hook'), seconds: 9, each: ({ loose: [body] }) => { if (body?.rod.ride) carried++ } })
  assert.ok(carried > 2 * 120 && carried < 5 * 120, `${carried} ticks`)
  assert.ok(hook.car.loose[0].resting && hook.car.loose[0].x < hook.car.point[0] - 10, 'left behind')
})

test('the same seed breaks a post in the same way', () => {
  const run = () => JSON.stringify(meet('sign', 90, { seed: 7, seconds: 5 }).car.loose)
  assert.equal(run(), run())
})

// Play a crash with its presentation, on a post made of plain parts.
export function stagePost(kind, kmh, options = {}) {
  const calls = {}, note = name => (...args) => { (calls[name] ??= []).push(args) }, model = new THREE.Group(), material = new THREE.MeshLambertMaterial()
  model.position.set(options.x ?? 0, 0, 0)
  for (const [name, y] of [[undefined, 1], ['head', 3], ['glass', 3.1], ['plate', 2.3], ['crown', 3]]) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .1), material)
    part.position.y = y
    part.castShadow = true
    if (name) part.userData.part = name
    model.add(part)
  }
  const scene = new THREE.Group()
  scene.add(model)
  const sound = Object.fromEntries(['knock', 'thud', 'grate', 'bang', 'clang', 'boom', 'screech', 'tube', 'brush', 'scrape', 'glass', 'wood', 'iron'].map(name => [name, note(name)]))
  const effects = createCrashEffects({
    models: { get: () => model }, scars: { mark: note('scar'), clear() {} }, car: { scratch: note('scratch'), polish: note('polish') }, particles: { emit: note('emit') },
    debris: { throw: note('throw') }, shadows: { cast: note('shadow'), clear() {} }, sound, camera: { direct: note('camera') }, refreshShadows: note('refresh'), random: () => .5,
  })
  let ticks = 0
  const result = meet(kind, kmh, { ...options, each: (car, i) => {
    if (!i) model.position.copy({ x: car.obstacles.near(0, 0, 200, [])[0].ax, y: 0, z: options.right ?? 0 })
    const before = options.pure && JSON.stringify([car.loose, car.leaning, car.vx, car.contacts])
    effects.observe(car)
    if (++ticks % 2 === 0) effects.render(car, 1 / 60, 1)
    if (options.pure) assert.equal(JSON.stringify([car.loose, car.leaning, car.vx, car.contacts]), before)
    options.watch?.(car, model, i)
  } })
  return { ...result, model, scene, effects, calls }
}
const topOf = model => new THREE.Vector3(0, 1, 0).applyQuaternion(model.quaternion)

test('a sign shows what became of it, and stands again for the next drive', () => {
  let most = 0
  const tap = stagePost('sign', 4, { seconds: 3, pure: true, watch: (_, model) => { most = Math.max(most, 1 - topOf(model).y) } })
  assert.ok(most > 1e-5 && topOf(tap.model).y > .9999, 'it quivers and is still again')
  assert.ok(tap.calls.tube && !tap.calls.scratch)
  const lean = stagePost('sign', 18)
  assert.ok(topOf(lean.model).x > .3, 'it leans away from the car')
  const fold = stagePost('sign', 50, { plan: bitOf('sign', 'fold') })
  assert.ok(topOf(fold.model).x > .8 && topOf(fold.model).y < .1 && fold.calls.scratch.length > 1)
  const tear = stagePost('sign', 90, { plan: bitOf('sign', 'tear'), seconds: 9, pure: true })
  assert.ok(Math.abs(topOf(tear.model).y) < .05 && tear.model.children.every(({ castShadow }) => castShadow))
  const shear = stagePost('sign', 90, { plan: bitOf('sign', 'shear') })
  assert.equal(shear.scene.children.length, 2, 'the plate has a model of its own')
  assert.ok(stagePost('sign', 90, { plan: bitOf('sign', 'hook') }).calls.scrape.length > 60)
  for (const { model, effects, scene } of [lean, fold, tear, shear]) {
    effects.reset()
    assert.ok(topOf(model).y > .99999 && model.position.y === 0 && scene.children.length === 1)
    assert.ok(model.children.length === 5 && model.children.every(({ visible }) => visible))
  }
})

const drawnBy = ({ contact }) => kinds[contact.kind].outcomes.find(({ bit }) => bit === contact.outcome).id

test('a lamppost shakes, leans and stops the car up to 80 km/h, and comes out above', () => {
  for (const kind of ['lamppost', 'tallLamp']) {
    for (const [kmh, id] of [[12, 'hold'], [30, 'lean'], [70, 'lean']]) {
      const hit = meet(kind, kmh)
      assert.equal(drawnBy(hit), id)
      assert.ok(hit.car.gone.length === 0 && hit.car.point[0] < 3, 'it holds')
    }
    assert.ok(meet(kind, 70).car.leaning[0].angle > meet(kind, 30).car.leaning[0].angle)
    const torn = meet(kind, 100, { plan: bitOf(kind, 'tear'), seconds: .4 })
    assert.deepEqual(torn.car.gone, [torn.id])
    assert.ok(torn.car.speed * 3.6 > 65 && torn.car.speed * 3.6 < 85, `${torn.car.speed * 3.6} km/h left of 100`)
  }
})

test('a corner on a lamppost turns the car aside and lets it go on', () => {
  const { car, contact } = meet('lamppost', 75, { right: .82, seconds: 1 })
  assert.equal(contact.zone, 'front-right')
  assert.ok(car.point[1] < -1 && car.speed * 3.6 > 30, `${car.point[1]} m aside at ${car.speed * 3.6} km/h`)
  assert.equal(car.gone.length, 0)
})

test('1 lamppost in 10 stands and drops its lantern on the car', () => {
  let drops = 0
  for (let seed = 1; seed <= 400; seed++) if (drawnBy(meet('lamppost', 100, { seed, seconds: .3 })) === 'drop') drops++
  assert.ok(drops > 24 && drops < 60, `${drops} of 400`)
  for (let seed = 1; seed <= 12; seed++) {
    const { car } = meet('lamppost', 100, { seed, plan: bitOf('lamppost', 'drop'), seconds: 6 })
    assert.ok(car.gone.length === 0 && car.point[0] < 3, 'the pole stops the car')
    const roof = car.contacts.find(({ kind }) => kind === 'lantern')
    assert.equal(roof?.zone, 'roof', `seed ${seed}: it lands on the car`)
    assert.ok(car.loose[0].resting)
  }
})

test('a felled lamppost comes to lie, now and then on the car, and stays an obstacle', () => {
  let struck = 0
  for (let seed = 1; seed <= 20; seed++) {
    const { car } = meet('lamppost', 110, { seed, plan: bitOf('lamppost', 'tear'), seconds: 9 }), [body] = car.loose
    assert.equal(body.kind, 'fallenPole')
    assert.ok(body.resting && Math.abs(Math.cos(body.rod.tip)) < .06 && body.y < .3, `seed ${seed}: ${body.y} m, ${body.rod.tip}`)
    if (car.contacts.some(({ kind, zone }) => kind === 'fallenPole' && zone === 'roof')) struck++
    assert.ok(!car.flight.flying && Math.abs(car.roll) < .2)
    // Drive into it again.
    Object.assign(car, { point: [(body.ax + body.bx) / 2 - 6, (body.az + body.bz) / 2], heading: 0, vx: 14, vz: 0, speed: 14, forwardSpeed: 14, yawRate: 0 })
    const before = car.contactCount
    for (let i = 0; i < 120; i++) stepDrive(course, car, coast, dt)
    assert.ok(car.contactCount > before, 'it is still in the way')
  }
  assert.ok(struck > 4, `${struck} of 20 on the car`)
})

test('the lantern flickers, dies, breaks and is whole again for the next drive', () => {
  const colours = new Set(), glassOf = model => model.children.find(({ userData }) => userData.part === 'glass')
  const lean = stagePost('lamppost', 40, { pure: true, watch: (_, model) => colours.add(glassOf(model).material.color.getHex()) })
  assert.ok(colours.size > 1 && topOf(lean.model).x > .03)
  assert.ok(lean.calls.iron && lean.calls.emit.length > 40)
  const tear = stagePost('lamppost', 110, { plan: bitOf('lamppost', 'tear'), seconds: 9, pure: true })
  assert.ok(Math.abs(topOf(tear.model).y) < .06 && tear.calls.throw.some(([{ part }]) => part === 'glassShard'))
  const drop = stagePost('lamppost', 100, { plan: bitOf('lamppost', 'drop'), seconds: 6 })
  assert.equal(drop.scene.children.length, 2)
  assert.ok(!glassOf(drop.model).visible && drop.calls.glass.length > 1)
  const shared = glassOf(stagePost('lamppost', 4, { right: 5 }).model).material
  for (const { model, effects, scene } of [lean, tear, drop]) {
    effects.reset()
    assert.ok(topOf(model).y > .99999 && scene.children.length === 1 && model.children.every(({ visible }) => visible))
    assert.equal(glassOf(model).material.color.getHex(), shared.color.getHex())
  }
})

test('a blow strips the bark of a grown tree, and a crash brings a branch down', () => {
  assert.deepEqual([10, 40, 90].map(kmh => drawnBy(meet('tree', kmh, { seconds: .5 }))), ['hold', 'strip', 'break'])
  let limbs = 0
  for (let seed = 1; seed <= 200; seed++) if (drawnBy(meet('tree', 150, { seed, seconds: .3 })) === 'limb') limbs++
  assert.ok(limbs > 12 && limbs < 45, `${limbs} of 200`)
  for (let seed = 1; seed <= 12; seed++) {
    const beside = meet('tree', 90, { seed, seconds: 6 }), limb = meet('tree', 100, { seed, plan: bitOf('tree', 'limb'), seconds: 6 })
    assert.ok(!beside.car.contacts.some(({ kind, zone }) => kind === 'branch' && zone === 'roof'), 'a small one falls beside the car')
    assert.ok(limb.car.contacts.some(({ kind, zone }) => kind === 'branch' && zone === 'roof'), `seed ${seed}: a big one on it`)
    for (const { car } of [beside, limb]) assert.ok(car.loose[0].resting && car.gone.length === 0)
  }
})

test('a young tree leans, and from 50 km/h snaps or comes out with its roots', () => {
  const lean = meet('youngTree', 30)
  assert.ok(drawnBy(lean) === 'lean' && lean.car.leaning[0].angle > .1 && lean.car.point[0] < 3)
  const drawn = new Set()
  for (let seed = 1; seed <= 60; seed++) {
    const hit = meet('youngTree', 130, { seed, seconds: .4 })
    drawn.add(drawnBy(hit))
    assert.ok(hit.car.speed * 3.6 > 90, `${hit.car.speed * 3.6} km/h left of 130`)
  }
  assert.deepEqual([...drawn].sort(), ['carry', 'snap', 'tear'])
  for (let seed = 1; seed <= 20; seed++) {
    const { car } = meet('youngTree', 80, { seed, seconds: 10 }), [body] = car.loose
    assert.ok(body.resting && Math.abs(Math.cos(body.rod.tip)) < .4, `seed ${seed}: it lies on its trunk and its crown`)
  }
})

test('a young tree can stay on the bonnet for some metres', () => {
  let from, to
  const { car } = meet('youngTree', 110, { plan: bitOf('youngTree', 'carry'), seconds: 10, each: ({ loose: [body], point }) => {
    if (!body?.rod.ride) return
    from ??= point[0]
    to = point[0]
    assert.ok(Math.hypot(body.x - point[0], body.z - point[1]) < 2)
  } })
  assert.ok(to - from > 25, `${to - from} m`)
  assert.ok(car.loose[0].resting && car.loose[0].x < car.point[0])
})

test('a tree loses leaves and bark, and its pieces are cleared away for the next drive', () => {
  const strip = stagePost('tree', 40, { pure: true }), limb = stagePost('tree', 100, { plan: bitOf('tree', 'limb'), seconds: 6, pure: true })
  assert.ok(strip.model.children.length === 6, 'a patch of bare wood')
  assert.ok(strip.calls.throw.some(([{ part }]) => part === 'barkSlab') && strip.calls.wood && strip.calls.brush)
  assert.equal(limb.scene.children.length, 2)
  const lies = limb.scene.children[1]
  assert.ok(Math.abs(topOf(lies).y) < .1 && lies.position.y < .4, 'the branch lies on the ground')
  const snap = stagePost('youngTree', 80, { plan: bitOf('youngTree', 'snap'), seconds: 9 }), out = stagePost('youngTree', 80, { plan: bitOf('youngTree', 'tear'), seconds: 9 })
  assert.equal(snap.scene.children.length, 2, 'a stump stays')
  assert.ok(Math.abs(topOf(snap.model).y) < .4 && Math.abs(topOf(out.model).y) < .4)
  for (const { model, effects, scene } of [strip, limb, snap, out]) {
    effects.reset()
    assert.ok(topOf(model).y > .99999 && scene.children.length === 1 && model.children.length === 5)
  }
})

// Throw the car at a post through the air: `high` metres up, turned by `roll`.
function throwAt(kind, kmh, { high = 0, roll = 0, right = 0, plan = 0, seconds = 6, wx = 0 } = {}) {
  const obstacles = createObstacles(), [radius, height] = sizes[kind], speed = kmh / 3.6
  const id = obstacles.add({ kind, at: [footprint.length + radius + .1 * speed, right], radius, base: 0, bottom: 0, top: height, crown: kind.endsWith('ree') ? .4 * height : undefined })
  const car = Object.assign(createDrive(course, undefined, 3, obstacles), { point: [0, 0], heading: 0, speed, forwardSpeed: speed, vx: speed, gear: 4, crashPlan: plan, bodyY: high, roll, verticalSpeed: 1 })
  takeOff(car)
  car.flight.wx = wx
  let after
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, coast, dt)
    if (car.contactCount && after === undefined) after = Math.hypot(car.vx, car.vz) * 3.6
    assert.ok(Number.isFinite(car.point[0] + car.bodyY + car.vx))
  }
  return { car, id, contact: car.contacts[0], after }
}

test('a car in the air meets a post at its real height', () => {
  const clip = throwAt('lamppost', 100, { high: 3.2 })
  assert.ok(clip.contact.aloft && drawnBy(clip) === 'drop' && clip.after > 90, `clips the lantern and flies on at ${clip.after} km/h`)
  assert.equal(clip.car.gone.length, 0)
  assert.ok(clip.car.loose[0].kind === 'lantern' && clip.car.loose[0].resting && clip.car.loose[0].x > 20)
  assert.equal(throwAt('lamppost', 100, { high: 4.6, seconds: .4 }).car.contactCount, 0, 'and passes over it higher up')
  assert.equal(throwAt('sign', 100, { high: 3, seconds: .4 }).car.contactCount, 0)
  const low = throwAt('lamppost', 100, { high: .8, plan: bitOf('lamppost', 'tear'), seconds: .5 })
  assert.deepEqual(low.car.gone, [low.id])
})

test('a car on its roof folds a sign, and no pole or tree rides on a car that flies', () => {
  const fold = throwAt('sign', 90, { high: 2.9, roll: Math.PI })
  assert.equal(drawnBy(fold), 'fold')
  assert.ok(fold.car.leaning[0].angle > 1.4)
  for (const [kind, id] of [['sign', 'hook'], ['youngTree', 'carry']]) assert.equal(drawnBy(throwAt(kind, 120, { high: .8, plan: bitOf(kind, id), seconds: .3 })), 'tear')
})

test('a car that rolls into a trunk wraps round it and falls down beside it', () => {
  for (const [roll, wx] of [[1.2, 5], [Math.PI / 2, 0], [2.6, -6]]) for (const right of [-.5, -.3]) {
    const { car, contact } = throwAt('tree', 110, { high: 1, roll, wx, right, seconds: 8 })
    assert.ok(contact.aloft && contact.kind === 'tree')
    assert.ok(Math.abs(car.point[0]) < 25 && car.bodyY < 2.2, `${car.point} at ${car.bodyY} m`)
    assert.ok(Math.hypot(car.vx, car.vz) < 1, 'at rest')
  }
})
