import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createDrive, lockedRpm, stepDrive } from '../src/game/course.ts'
import { besideSurface, facingKerb } from '../src/game/dev/surface-stage.ts'
import { createDebris } from '../src/game/debris.ts'
import { kerbSize } from '../src/editor/corridor-profile.ts'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { chaseCamera } from '../src/game/chase.ts'
import { createParticles } from '../src/game/particles.ts'
import { createSurfaceEffects } from '../src/game/surface-effects.ts'
import { createTerrainMap, surfaceNumber, surfaces } from '../src/game/surfaces.ts'
import { createTrack } from '../src/track.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }, brake = { ...coast, brake: true }

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const corridors = ['nacedero', ...streetBands.map(([id]) => id)].map(id => read(`public/map-details/corridors/${id}-surfaces.json`))
const terrain = createTerrainMap(corridors)
const track = createTrack(read('public/tracks/track-1-v1-draft.json'))

const liftAt = (fromX, fromZ, x, z, out) => { out.height = 0 }
const only = id => ({ liftAt, surfaceAt: () => surfaceNumber[id] })
// Asphalt to the left of the car and another surface to its right.
const split = id => ({ liftAt, surfaceAt: (x, z) => surfaceNumber[z > 0 ? id : 'asphalt'] })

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
  ({ point, heading, speed, sideslip, yawRate, bodyY, pitch, roll, rpm, wheels: wheels.map(({ surface, x, z, ...rest }) => rest) })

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
  const mix = { liftAt, surfaceAt: (x, z) => 1 + (Math.floor(x / 3) + Math.floor(z / 2) & 0xff) % 5 }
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
  const car = rolling(kmh, ground), calls = { roll: [], tremble: [], parts: [], kerb: [], beats: [] }
  const particles = createParticles(), debris = createDebris(() => 0)
  const effects = createSurfaceEffects({
    particles, debris: { throw: chunk => { calls.parts.push(chunk.part); debris.throw(chunk) }, stats: debris.stats },
    sound: { roll: (...levels) => calls.roll.push(levels), kerb: level => calls.kerb.push(level) },
    camera: { tremble: level => calls.tremble.push(level), direct: beat => calls.beats.push(beat) },
  })
  let most = 0
  for (let i = 0; i < seconds / dt; i++) {
    stepDrive(course, car, input, dt)
    effects.observe(car)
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
    assert.deepEqual([emitted, tracks, calls.roll, calls.parts], [0, { gravel: 0, grass: 0 }, [], []])
    assert.ok(calls.tremble.every(level => level === 0))
  }
})

test('each surface throws, sounds and keeps what belongs to it', () => {
  const at = Object.fromEntries(['stone', 'paving', 'gravel', 'grass'].map(id => [id, shown(only(id), 70)]))
  const heard = ({ calls }) => calls.roll.at(-1)?.map(level => level > 0)
  assert.deepEqual([heard(at.stone), heard(at.gravel), heard(at.grass)], [[true, false, false], [false, true, false], [false, false, true]])
  // A pavement rattles without a break like the paving stones, only softer.
  const [paved, stone] = [at.paving, at.stone].map(({ calls }) => calls.roll.map(([level]) => level))
  assert.ok(paved.every((level, i) => level > 0 && level < .8 * stone[i]))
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
  effects.observe(car)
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

// A long kerb across the way of the car, `metres` ahead, that it meets at an angle in degrees.
function kerbAhead(angle, metres = 8) {
  const cos = Math.cos(angle * Math.PI / 180), sin = Math.sin(angle * Math.PI / 180)
  return createTerrainMap([], [[[metres - 40 * cos, -40 * sin], [metres + 40 * cos, 40 * sin]]])
}

test('a kerb lifts a wheel by its height in a curve, and no speed skips it', () => {
  const ground = kerbAhead(90), out = { height: 0, x: 0, z: 0 }
  const height = x => { ground.liftAt(x - .01, 0, x, 0, out); return out.height }
  assert.ok(Math.abs(height(8) - kerbSize.height) < 1e-9)
  assert.equal(height(7.6), 0)
  assert.ok(height(7.75) > 0 && height(7.75) < height(7.85) && height(7.85) < kerbSize.height)
  assert.ok(out.x < 0, 'the push points back at the car')
  for (let x = 7.4; x < 8; x += .07) {
    ground.liftAt(x, 0, x + .7, 0, out)
    assert.ok(out.height > 0, 'a wheel that jumps over the kerb in one tick still climbs it')
  }
})

test('a kerb rocks the body a little, once for each axle, never throws it up, and costs a little speed', () => {
  for (const kmh of [25, 50, 100, 180]) {
    const car = rolling(kmh, kerbAhead(90)), flat = rolling(kmh, only('none'))
    let low = 0, high = 0, top = 0, before = car.speed
    for (let i = 0; i < 240; i++) {
      run(car, dt)
      run(flat, dt)
      low = Math.min(low, car.pitch)
      high = Math.max(high, car.pitch)
      top = Math.max(top, car.bodyY)
      assert.ok(!car.airborne, `${kmh} km/h leaves the ground`)
      assert.ok(car.speed <= before + 1e-9, 'a kerb never pushes the car on')
      before = car.speed
    }
    assert.equal(car.kerbCount, 2, `${kmh} km/h`)
    assert.ok((high - low) * 57 > .4 && (high - low) * 57 < 5.5, `${kmh} km/h: ${low * 57} to ${high * 57}`)
    assert.ok(top > .01 && top < .06, `${kmh} km/h lifts the body by ${top} m`)
    assert.ok(car.speed > .6 * flat.speed)
    assert.ok(Math.abs(car.pitch) < .01, 'and it settles')
  }
})

test('a kerb met at a shallow angle at speed rolls and turns the car, and one met square does not', () => {
  const nudge = angle => {
    const car = rolling(90, kerbAhead(angle, 14))
    let turn = 0, roll = 0
    for (let i = 0; i < 200; i++) {
      run(car, dt)
      turn = Math.max(turn, Math.abs(car.yawRate))
      roll = Math.max(roll, Math.abs(car.roll))
    }
    return { turn, roll }
  }
  const [square, shallow] = [90, 15].map(nudge)
  assert.ok(square.turn < .01 && square.roll < .01)
  assert.ok(shallow.turn > .3 && shallow.roll > .03, `${shallow.turn}, ${shallow.roll}`)
})

test('a car that stands at a kerb climbs it under power, and one that crawls against it stops', () => {
  const car = rolling(0, kerbAhead(90, 1.7), 1)
  run(car, 4, gas)
  assert.ok(car.point[0] > 5)
  const slow = rolling(2, kerbAhead(90, 2), 0)
  run(slow, 4)
  assert.ok(slow.speed < .05 && slow.point[0] < 1 && slow.forwardSpeed >= 0)
})

test('a kerb leaves no contact, no mark and no engine damage, and taps louder with speed', () => {
  const [slow, fast] = [20, 90].map(kmh => shown(kerbAhead(90), kmh, 2))
  for (const { car, calls } of [slow, fast]) {
    assert.deepEqual([car.contactCount, car.damage, car.failures], [0, 0, 0])
    assert.equal(calls.kerb.length, 2)
    assert.ok(calls.beats.length)
    // The picture tilts by less than half a degree and never shakes.
    for (const { shake, roll } of calls.beats) assert.ok(!shake && Math.abs(roll) > .003 && Math.abs(roll) < .0088)
  }
  assert.ok(fast.calls.kerb[0] > slow.calls.kerb[0] && Math.abs(fast.calls.beats[0].roll) > Math.abs(slow.calls.beats[0].roll))
})

test('the picture stays tilted while a wheel is on a kerb and goes back to level when it is off', () => {
  const view = new PerspectiveCamera(), chase = chaseCamera(view, () => 0), car = rolling(20, { surfaceAt: () => 0,
    liftAt(fromX, fromZ, x, z, out) { out.height = z > 0 && x > 3 && x < 12 ? .1 : 0; out.x = -1; out.z = 0 } })
  chase.start(0)
  const effects = createSurfaceEffects({
    particles: createParticles(), debris: createDebris(() => 0), sound: { roll() {}, kerb() {} }, camera: chase,
  })
  const tilt = () => Math.asin(new Vector3(1, 0, 0).applyQuaternion(view.quaternion).y)
  let on = 0, off = 0
  for (let i = 0; i < 480; i++) {
    run(car, dt)
    effects.observe(car)
    chase.follow(new Vector3(car.point[0], 0, 0), 0, car.speed, 0, dt, false)
    if (!car.wheels.some(({ kerb }) => kerb > 0)) { if (on) off++; if (off === 60) break }
    else if (++on > 30) assert.ok(tilt() > .003, `${tilt()} on the kerb`)
  }
  assert.ok(on > 60)
  assert.equal(off, 60)
  assert.ok(Math.abs(tilt()) < 1e-6, `${tilt()} half a second after it`)
})

test('the tilt of a kerb never cuts the camera move of a crash short', () => {
  const rolls = kerb => {
    const view = new PerspectiveCamera(), chase = chaseCamera(view, () => 0)
    chase.start(0)
    chase.direct({ roll: .05, attack: .04, hold: .2, release: .6 })
    return Array.from({ length: 60 }, () => {
      if (kerb) chase.direct({ roll: -.005, attack: .04, hold: .05, release: .08, faint: true })
      chase.follow(new Vector3(), 0, 0, 0, 1 / 60, false)
      return Math.asin(new Vector3(1, 0, 0).applyQuaternion(view.quaternion).y)
    })
  }
  assert.deepEqual(rolls(true), rolls(false))
})

test('the picture tilts up on the side that climbs the kerb first', () => {
  const [right, left] = [15, -15].map(angle => shown(kerbAhead(angle), 60, 1).calls.beats[0].roll)
  assert.ok(right * left < 0, `${right}, ${left}`)
  const { car, calls } = shown({ surfaceAt: () => 0, liftAt(fromX, fromZ, x, z, out) { out.height = z > 0 && x > 8 ? .1 : 0; out.x = -1; out.z = 0 } }, 60, 1)
  assert.ok(car.kerbCount && calls.beats[0].roll > 0, 'the right side goes up')
})

test('the map hands over every kerb that it draws', () => {
  const kerbs = [], ground = () => 0
  const surfaces = { asphalt: [], paving: [], islands: [], paint: [], kerbs: [[[0, 0], [4, 0], [4, 3]]] }
  const details = createStreetDetails('Test', surfaces, ground, [], [], kerbs)
  assert.deepEqual(kerbs, [[[0, 0], [4, 0]], [[4, 0], [4, 3]]])
  assert.ok(details.children.length)
})

test('the start straight and the left turn onto Paseo de Madrid stay clear of kerbs and paving seams', async () => {
  const { terrain: street } = await loadWorld()
  const check = (x, z) => {
    const lift = {}
    street.liftAt(x, z, x, z, lift)
    assert.equal(lift.height, 0, 'raised kerb at ' + [x, z])
    assert.equal(street.surfaceAt(x, z), surfaceNumber.asphalt, 'pavement at ' + [x, z])
  }
  for (let distance = 58; distance <= 101; distance += .125) {
    const { point: [x, z], direction: [dx, dz] } = track.legs[0].sample(distance)
    const halfWidth = distance < 59 ? 3.5 : 3.75
    for (let offset = -halfWidth; offset <= halfWidth; offset += .125) check(x - offset * dz, z + offset * dx)
  }
  for (let step = 0; step <= 60; step++) {
    const t = step / 60
    for (const tyre of [-.754, .754]) check(820 - 4 * (2 * t - t * t) + tyre, -7 + 7 * t)
  }
  for (let z = -3; z <= 1; z += .125) {
    for (let x = 813; x <= 818.5; x += .125) check(x, z)
  }
})

test('the grass island between the two side streets has a continuous raised perimeter', () => {
  const paseo = read('public/map-details/corridors/repair-2-paseo-surfaces.json')
  const island = paseo.islands.find(ring => ring.every(([x, z]) => x > 817 && x < 824 && z > -3 && z < 5))
  assert.ok(island)
  const border = paseo.kerbs.find(run => run[0][0] === island[0][0] && run[0][1] === island[0][1])
  assert.deepEqual(border, [...island, island[0]])
})

test('the lab finds a kerb to drive at', () => {
  const kerbs = corridors.flatMap(({ kerbs = [] }) => kerbs.flatMap(run => run.slice(1).map((point, i) => [run[i], point])))
  for (const angle of [70, 15]) {
    const spot = facingKerb(kerbs, createTerrainMap(corridors, kerbs), angle, [667, -300])
    assert.ok(spot)
    assert.equal(terrain.surfaceAt(...spot.point), surfaceNumber.asphalt)
  }
})
