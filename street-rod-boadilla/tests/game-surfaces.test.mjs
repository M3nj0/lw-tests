import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createDrive, lockedRpm, stepDrive } from '../src/game/course.ts'
import { besideSurface } from '../src/game/dev/surface-stage.ts'
import { createDebris } from '../src/game/debris.ts'
import { createParticles } from '../src/game/particles.ts'
import { createSurfaceEffects } from '../src/game/surface-effects.ts'
import { createTerrainMap, surfaceNumber, surfaces } from '../src/game/surfaces.ts'
import { createTrack } from '../src/track.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }, brake = { ...coast, brake: true }

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const corridors = ['nacedero', ...streetBands.map(([id]) => id)].map(id => read(`public/map-details/corridors/${id}-surfaces.json`))
const terrain = createTerrainMap(corridors)
const track = createTrack(read('public/tracks/track-1-v1-draft.json'))

const only = id => ({ surfaceAt: () => surfaceNumber[id] })
// Asphalt to the left of the car and another surface to its right.
const split = id => ({ surfaceAt: (x, z) => surfaceNumber[z > 0 ? id : 'asphalt'] })

function rolling(kmh, ground, gear = 3) {
  const car = createDrive(course, undefined, 3, undefined, ground)
  car.point = [0, 0]
  car.speed = car.forwardSpeed = kmh / 3.6
  car.gear = gear
  car.rpm = lockedRpm(car.speed, gear)
  return car
}

function run(car, seconds, input = coast) {
  for (let i = 0; i < seconds / dt; i++) stepDrive(course, car, input, dt)
  return car
}

const motion = ({ point, heading, speed, sideslip, yawRate, bodyY, pitch, roll, rpm, wheels }) =>
  ({ point, heading, speed, sideslip, yawRate, bodyY, pitch, roll, rpm, wheels: wheels.map(({ surface, ...rest }) => rest) })

test('asphalt and ground without data drive exactly like no surface at all', () => {
  const inputs = [gas, { ...gas, steer: 1 }, { ...brake, steer: -1 }, { ...gas, handbrake: true, steer: 1 }, coast]
  const drive = ground => {
    const car = rolling(70, ground)
    return inputs.map(input => motion(run(car, .8, input)))
  }
  const before = drive(undefined)
  for (const id of ['none', 'asphalt']) assert.deepEqual(drive(only(id)), before)
})

test('the raster agrees with the polygons of the corridors away from their edges', () => {
  const kinds = { island: ['grass'], verge: ['grass'], paving: ['paving', 'stone'], asphalt: ['asphalt', 'stone'], shoulder: ['gravel'] }
  const named = (x, z) => corridors.reduce((finish, corridor) => corridorSurfaceAt(corridor, x, z) || finish, undefined)
  const seen = new Set()
  for (const leg of track.legs) for (let along = 0; along < leg.lengthMeters; along += 7) {
    const { point: [x, z], direction: [dx, dz] } = leg.sample(along)
    for (let right = -14; right <= 14; right += 1.3) {
      const px = x - right * dz, pz = z + right * dx, expected = named(px, pz)
      if ([[.4, 0], [-.4, 0], [0, .4], [0, -.4]].some(([ox, oz]) => named(px + ox, pz + oz) !== expected)) continue
      const { id } = surfaces[terrain.surfaceAt(px, pz)]
      seen.add(id)
      if (expected) assert.ok(kinds[expected].includes(id), `${px}, ${pz}: ${id} for ${expected}`)
      else assert.ok(id === 'none' || id === 'grass', `${px}, ${pz}: ${id}`)
    }
  }
  assert.deepEqual([...seen].sort(), surfaces.map(({ id }) => id).sort(), 'the track passes every surface')
  assert.equal(terrain.surfaceAt(-5000, 3000), 0)
})

test('less hold means longer braking, wider turns and a slower answer, in the order of the table', () => {
  const order = ['asphalt', 'stone', 'paving', 'gravel', 'grass']
  const stop = order.map(id => {
    const car = rolling(100, only(id))
    while (car.speed > .1) run(car, dt, brake)
    return car.point[0]
  })
  const turn = order.map(id => run(rolling(80, only(id)), 1.2, { ...gas, steer: 1 }).heading)
  for (let i = 1; i < order.length; i++) {
    assert.ok(stop[i] >= stop[i - 1] - .01 && turn[i] < turn[i - 1], `${order[i]}: ${stop[i]} m, ${turn[i]} rad`)
  }
  assert.ok(stop[4] > 1.5 * stop[0] && turn[4] < .7 * turn[0])
  const slide = id => {
    const car = rolling(80, only(id))
    let most = 0
    for (let i = 0; i < 120; i++) most = Math.max(most, Math.abs(run(car, dt, { ...gas, steer: 1 }).sideslip))
    return most
  }
  assert.ok(slide('gravel') > 2.5 * slide('asphalt'), 'gravel lets the tail out')
})

test('soft ground slows a rolling car', () => {
  const [road, gravel, grass] = ['asphalt', 'gravel', 'grass'].map(id => run(rolling(60, only(id), 0), 3).speed)
  assert.ok(road > gravel + .5 && gravel > grass + .5)
})

test('two wheels on soft ground pull the car to that side under braking and power', () => {
  for (const id of ['grass', 'gravel']) for (const input of [gas, brake]) {
    const car = rolling(90, split(id))
    run(car, .5, input)
    assert.deepEqual(car.wheels.map(({ surface }) => surfaces[surface].id), ['asphalt', id, 'asphalt', id])
    run(car, 1, input)
    assert.ok(car.point[1] > .3 && car.heading > 0, `${id}: ${car.point[1]}`)
    assert.ok(car.point[1] < 6)
  }
})

test('every surface keeps the car finite and on its wheels, and a drive over them repeats', () => {
  const mix = { surfaceAt: (x, z) => 1 + (Math.floor(x / 3) + Math.floor(z / 2) & 0xff) % 5 }
  const drive = () => {
    const car = rolling(110, mix)
    for (const input of [{ ...gas, steer: 1 }, { ...brake, steer: -1 }, { ...gas, handbrake: true, steer: 1 }, gas, brake]) run(car, 1.2, input)
    for (const value of [...car.point, car.heading, car.speed, car.sideslip, car.bodyY, car.pitch, car.roll]) assert.ok(Number.isFinite(value))
    assert.ok(Math.abs(car.pitch) < .1 && Math.abs(car.roll) < .15)
    return motion(car)
  }
  assert.deepEqual(drive(), drive())
})

test('tyres do not squeal on loose ground', () => {
  for (const id of ['gravel', 'grass']) {
    const car = run(rolling(80, only(id)), .5, { ...coast, handbrake: true, steer: 1 })
    assert.equal(car.skid, 0)
    assert.ok(car.wheels.some(({ skid }) => skid > .5), 'but the wheels still dig in')
  }
})

test('the lab finds a stretch of each surface next to the track', () => {
  for (const { id } of surfaces.slice(1)) {
    const spot = besideSurface(track.legs, terrain, id)
    assert.ok(spot, id)
    const { point: [x, z], direction: [dx, dz] } = spot
    let near = false
    for (let ahead = 0; ahead < 30; ahead += 2) for (const right of [-5.4, -3.6, 0, 3.6, 5.4]) near ||= terrain.surfaceAt(x + ahead * dx - right * dz, z + ahead * dz + right * dx) === surfaceNumber[id]
    assert.ok(near, id)
    if (id !== 'asphalt') assert.notEqual(terrain.surfaceAt(x, z), surfaceNumber[id], 'the car starts next to it')
  }
})

// Drive on one surface with everything that it shows and sounds like.
function shown(ground, kmh, seconds = 1, input = coast) {
  const car = rolling(kmh, ground), calls = { roll: [], joint: [], tremble: [], parts: [] }
  const particles = createParticles(), debris = createDebris(() => 0)
  const effects = createSurfaceEffects({
    particles, debris: { throw: chunk => { calls.parts.push(chunk.part); debris.throw(chunk) }, stats: debris.stats },
    sound: { roll: (...levels) => calls.roll.push(levels), joint: level => calls.joint.push(level) },
    camera: { tremble: level => calls.tremble.push(level) },
  })
  let most = 0
  for (let i = 0; i < seconds / dt; i++) {
    stepDrive(course, car, input, dt)
    effects.observe(car, dt)
    if (i % 2) continue
    particles.advance(2 * dt)
    debris.update(2 * dt)
    effects.render(car, 2 * dt)
    most = Math.max(most, particles.stats().live)
  }
  const [gravel, grass] = effects.group.children
  return { car, calls, effects, most, emitted: particles.stats().emitted, tracks: { gravel: gravel.geometry.drawRange.count / 6, grass: grass.geometry.drawRange.count / 6 } }
}

test('asphalt and ground without data show and sound like nothing', () => {
  for (const id of ['none', 'asphalt']) {
    const { calls, emitted, tracks } = shown(only(id), 90)
    assert.deepEqual([emitted, tracks, calls.roll, calls.joint, calls.parts], [0, { gravel: 0, grass: 0 }, [], [], []])
    assert.ok(calls.tremble.every(level => level === 0))
  }
})

test('each surface throws, sounds and keeps what belongs to it', () => {
  const at = Object.fromEntries(['stone', 'paving', 'gravel', 'grass'].map(id => [id, shown(only(id), 70)]))
  const heard = ({ calls }) => calls.roll.at(-1)?.map(level => level > 0)
  assert.deepEqual([heard(at.stone), heard(at.gravel), heard(at.grass)], [[true, false, false], [false, true, false], [false, false, true]])
  // Both axles cross a joint every 3 m.
  const joints = at.paving.calls.joint.length, expected = 2 * at.paving.car.point[0] / 3
  assert.ok(Math.abs(joints - expected) < 3, `${joints} joints`)
  for (const id of ['stone', 'gravel', 'grass']) assert.equal(at[id].calls.joint.length, 0)
  assert.ok(at.gravel.tracks.gravel > 100 && !at.gravel.tracks.grass)
  assert.ok(at.grass.tracks.grass > 100 && !at.grass.tracks.gravel)
  for (const id of ['stone', 'paving']) assert.ok(at[id].emitted > 0 && at[id].emitted < .2 * at.gravel.emitted, `${id} raises only a little dust`)
  assert.ok(at.grass.calls.parts.length > 0 && at.grass.calls.parts.every(part => part === 'turf'))
})

test('a slide digs deeper, inside the particle budget', () => {
  const slide = { ...coast, handbrake: true, steer: 1 }
  for (const id of ['gravel', 'grass']) {
    const [plain, dug] = [coast, slide].map(input => shown(only(id), 90, 1.2, input))
    assert.ok(dug.calls.parts.length > plain.calls.parts.length, id)
    assert.ok(dug.most < 700, `${dug.most} particles`)
  }
})

test('tracks stay for the whole run, and a reset clears them and silences the ground', () => {
  const { car, effects, calls } = shown(only('grass'), 60)
  const [, grass] = effects.group.children, count = grass.geometry.drawRange.count
  car.wheels.forEach(wheel => { wheel.surface = 1 })
  car.activeTime += 1000
  effects.observe(car, dt)
  assert.equal(grass.geometry.drawRange.count, count)
  effects.reset()
  assert.equal(grass.geometry.drawRange.count, 0)
  assert.deepEqual([calls.roll.at(-1), calls.tremble.at(-1)], [[0, 0, 0], 0])
  effects.dispose()
})

test('what the wheels throw never changes the drive', () => {
  for (const id of ['stone', 'gravel', 'grass']) {
    const input = { ...gas, steer: 1 }, bare = run(rolling(70, only(id)), 1, input)
    assert.deepEqual(motion(shown(only(id), 70, 1, input).car), motion(bare))
  }
})
