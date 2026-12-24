import assert from 'node:assert/strict'
import test from 'node:test'
import { energyOf, stepFlight, stunts, takeOff, toWorld } from '../src/game/chassis.ts'
import { createObstacles, kinds } from '../src/game/collision.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { chaseCamera } from '../src/game/chase.ts'
import { createCrashEffects } from '../src/game/crash-effects.ts'
import { coastOut, createDrive, stepDrive } from '../src/game/course.ts'
import { stageImpact, stageRow, stuntStages } from '../src/game/dev/crash-stage.ts'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { createRallyCar } from '../src/rally-car.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const radius = .15
const tear = kinds.bollard.outcomes.find(({ id }) => id === 'tear').bit

function plant(places, top = .64) {
  const obstacles = createObstacles()
  for (const { ahead, right } of places) obstacles.add({ kind: 'bollard', at: [ahead, right], radius, base: 0, bottom: 0, top })
  return obstacles
}

function rolling(kmh, places = [], seed = 1) {
  const car = createDrive(course, undefined, seed, plant(places))
  car.point = [0, 0]
  car.speed = car.forwardSpeed = car.vx = kmh / 3.6
  return car
}

// A car in the air, with its nose up or its right side up by an angle, falling or turning.
function aloft({ height = 1, kmh = 0, aside = 0, pitch = 0, roll = 0, pitchRate = 0, rollRate = 0, yawRate = 0, climb = 0, places, seed } = {}) {
  const car = rolling(kmh, places, seed)
  Object.assign(car, { bodyY: height, pitch, roll, pitchRate, rollRate, yawRate, vz: aside, verticalSpeed: climb })
  takeOff(car)
  return car
}

function run(car, seconds, each, input = coast) {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

const numbers = car => [...car.point, car.bodyY, car.heading, car.pitch, car.roll, car.speed, car.vx, car.vz, car.verticalSpeed, car.yawRate, ...Object.values(car.flight).filter(value => typeof value === 'number')]
const upright = car => Math.cos(car.pitch) * Math.cos(car.roll)

test('a flight never gains energy, however the car tumbles', () => {
  for (let seed = 0; seed < 40; seed++) {
    const wave = k => Math.sin(seed * 12.9898 + k * 78.233)
    const car = aloft({ height: 1.5 + wave(0), kmh: 90 + 80 * wave(1), aside: 12 * wave(2), pitch: 1.4 * wave(3), roll: 3 * wave(4), pitchRate: 4 * wave(5), rollRate: 6 * wave(6), yawRate: 3 * wave(7) })
    let energy = energyOf(car)
    run(car, 8, () => {
      if (!car.flight.flying) return
      const now = energyOf(car)
      // Pushing a corner out of the ground may lift the car by a few millimetres.
      assert.ok(now <= energy + .09, `${seed}: ${energy} to ${now}`)
      energy = now
    })
  }
})

test('in the air the car follows an arc, keeps its spin and ignores the pedals', () => {
  const fly = input => {
    const car = aloft({ height: 4, kmh: 120, climb: 3, rollRate: 1.2, yawRate: .5 })
    car.gear = 3
    return run(car, .6, undefined, input)
  }
  const car = fly(coast)
  assert.ok(car.flight.flying && Math.abs(car.rollRate - 1.2) < .3 && car.verticalSpeed < -2)
  assert.ok(car.wheels.every(({ offset, load, contact }) => offset < -.1 && !load && !contact), 'the wheels hang')
  const pushed = fly({ throttle: true, brake: false, steer: 1 }), braked = fly({ throttle: false, brake: true, steer: -1, handbrake: true })
  for (const other of [pushed, braked]) assert.deepEqual([other.point, other.bodyY, other.heading, other.roll], [car.point, car.bodyY, car.heading, car.roll])
  assert.ok(pushed.rpm > car.rpm, 'the engine revs free')
  assert.ok(pushed.wheels[0].spin !== car.wheels[0].spin)
})

test('a dropped car lands on its wheels, squats and stands', () => {
  for (const height of [.5, 1, 2.5]) for (const lean of [0, .15]) {
    const car = aloft({ height, pitch: lean, roll: -lean })
    let lowest = 0
    run(car, 4, () => { lowest = Math.min(lowest, car.bodyY) })
    assert.ok(!car.flight.flying && car.landingCount >= 1 && car.landingCount <= 2 && car.landingSpeed > 1.2, `${height}, ${lean}: ${car.landingCount}, ${car.landingSpeed}`)
    assert.ok(lowest < -.02, `it sinks into its springs: ${lowest}`)
    for (const value of [car.bodyY, car.pitch, car.roll, car.verticalSpeed, car.speed]) assert.ok(Math.abs(value) < .02, `${value}`)
  }
})

test('taking off and landing keep the place, the speed and the heading', () => {
  const car = rolling(110)
  Object.assign(car, { bodyY: .3, pitch: .2, roll: -.15, pitchRate: .4, rollRate: -.6, yawRate: .3, verticalSpeed: 2, heading: .4, vx: 28, vz: 9 })
  const before = { ...car, point: [...car.point] }
  takeOff(car)
  stepFlight(car, 1e-9)
  for (const key of ['bodyY', 'pitch', 'roll', 'pitchRate', 'rollRate', 'yawRate', 'verticalSpeed', 'heading', 'vx', 'vz']) assert.ok(Math.abs(car[key] - before[key]) < 1e-6, `${key}: ${before[key]} to ${car[key]}`)
  assert.ok(Math.hypot(car.point[0] - before.point[0], car.point[1] - before.point[1]) < 1e-6)
  let last, landed = false
  run(car, 3, () => {
    const now = [car.point[0], car.point[1], car.bodyY, car.heading, car.vx, car.vz]
    if (last && !car.flight.flying && !landed) {
      landed = true
      const [x, z, y, heading, vx, vz] = last
      assert.ok(Math.abs(now[2] - y) < .06 && Math.abs(now[3] - heading) < .03)
      assert.ok(Math.abs(Math.hypot(now[0] - x, now[1] - z) / dt - Math.hypot(vx, vz)) < 1)
      assert.ok(Math.hypot(now[4] - vx, now[5] - vz) < 1.5, `${vx}, ${vz} to ${now[4]}, ${now[5]}`)
    }
    last = now
  })
  assert.ok(landed)
})

test('a bollard under the nose lifts it, and a harder blow throws the whole car', () => {
  const vault = kmh => {
    const car = rolling(kmh, [stageImpact('front', kmh, radius)])
    car.crashPlan = tear
    let height = 0, nose = 0, front = 0, rear = 0, away = 0
    run(car, 3, () => {
      height = Math.max(height, car.bodyY)
      nose = Math.max(nose, car.pitch)
      front += !car.wheels[0].contact && !car.wheels[1].contact
      rear += !car.wheels[2].contact && !car.wheels[3].contact
      if (car.flight.flying) away += car.speed * dt
    })
    return { car, height, nose, front, rear, away }
  }
  const crash = vault(90), wreck = vault(150)
  assert.ok(crash.nose > .12 && crash.front > 20, `the nose jumps: ${crash.nose}, ${crash.front}`)
  assert.ok(wreck.height > .4 && wreck.nose > .3 && wreck.away > 15, `${wreck.height}, ${wreck.nose}, ${wreck.away}`)
  for (const { car, front, rear } of [crash, wreck]) assert.ok(front > rear && !car.flight.flying && upright(car) > .99 && car.speed > 15)
  assert.equal(vault(45).car.flight.launches, 0)
  // Backwards it is the tail that jumps.
  const { ahead, right } = stageImpact('rear', 120, radius), back = rolling(120, [{ ahead, right }])
  back.forwardSpeed = -back.speed
  let tail = 0
  run(back, 2, () => { tail = Math.min(tail, back.pitch) })
  assert.ok(tail < -.2)
})

test('every bollard of a row adds to the climb, and one under a corner rolls the car away from it', () => {
  const peak = places => {
    const car = rolling(150, places)
    let height = 0
    run(car, 1.2, () => { height = Math.max(height, car.flight.altitude) })
    return { height, hits: car.contactCount }
  }
  const row = stageRow(150, radius)
  const one = peak(row.slice(0, 1)), all = peak(row)
  assert.ok(all.hits > 1 && all.height > 1.3 * one.height, `${one.height}, ${all.height}`)
  for (const [zone, side] of [['front-left', -1], ['front-right', 1]]) {
    const car = rolling(230, [stageImpact(zone, 230, radius)])
    run(car, .5)
    assert.ok(side * car.roll > .1, `${zone}: ${car.roll}`)
  }
})

test('a car that crosses the finish in the air comes down and rolls to a stop', () => {
  const car = aloft({ height: 2, kmh: 90 }), short = { ...course, finish: { point: [4, 0], direction: [1, 0] } }
  car.startedAt = 0
  for (let i = 0; i < 60; i++) stepDrive(short, car, coast, dt)
  const time = car.finishedAt
  assert.ok(time > 0 && car.flight.flying)
  let ticks = 0
  while (coastOut(car, dt) && ticks < 2000) ticks++
  assert.ok(!car.flight.flying && car.speed === 0 && ticks < 1200 && Math.abs(car.bodyY) < .05)
  assert.equal(car.finishedAt, time)
})

test('the same seed and input give the same flight', () => {
  const flight = seed => JSON.stringify(numbers(run(rolling(190, stageRow(190, radius), seed), 5)))
  assert.equal(flight(3), flight(3))
  assert.notEqual(flight(3), flight(4))
})

test('a minute of tumbling leaves only finite numbers', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const car = aloft({ height: 6, kmh: 220, aside: 20, pitch: seed, roll: 2 * seed, pitchRate: 7, rollRate: -5, yawRate: 4, seed })
    run(car, 60, i => { if (i % 60 === 0) for (const value of numbers(car)) assert.ok(Number.isFinite(value)) })
    assert.ok(!car.flight.flying || car.flight.asleep, 'it comes to rest')
  }
})

test('a point of the car is in the same place for the springs and for the box', () => {
  const car = rolling(0)
  Object.assign(car, { bodyY: .5, pitch: .3, roll: -.2, heading: 1.1 })
  const before = toWorld(car, .8, 1.2, -1.7, {})
  takeOff(car)
  const after = toWorld(car, .8, 1.2, -1.7, {})
  for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(before[axis] - after[axis]) < 1e-9)
})

test('a car that comes down on its roof slides, lies still and cannot drive until it is put back', () => {
  const car = aloft({ height: 2, kmh: 80, roll: Math.PI - .3, rollRate: .6 })
  let slid = 0
  run(car, 12, () => { if (car.flight.rub > 1) slid += car.speed * dt })
  assert.ok(car.flight.asleep && upright(car) < -.9 && slid > 10, `${upright(car)}, ${slid}`)
  const { point, bodyY } = car
  car.gear = 1
  run(car, 2, undefined, { throttle: true, brake: false, steer: 1 })
  assert.deepEqual([car.point, car.bodyY, car.speed], [point, bodyY, 0])
  assert.ok(car.rpm > 5000 && car.wheels.every(({ load }) => !load))
  assert.equal(car.finishedAt, undefined, 'nothing ends')
})

// A kerb along the road, two metres to the right of the car, and nothing else.
const kerb = [[[-50, 3], [400, 3]]]
function sliding(kmh, slip, terrain) {
  const car = createDrive(course, undefined, 1, undefined, terrain)
  car.point = [0, 0]
  Object.assign(car, { speed: kmh / 3.6, forwardSpeed: kmh / 3.6 * Math.cos(slip), sideslip: slip, vx: kmh / 3.6 * Math.cos(slip), vz: kmh / 3.6 * Math.sin(slip) })
  return car
}

test('a fast slide into a kerb trips the car, and a slow one or a straight climb does not', () => {
  const terrain = createTerrainMap([], kerb)
  for (const kmh of [100, 150]) {
    const car = sliding(kmh, 1.2, terrain)
    let most = 0
    run(car, 6, () => { most = Math.max(most, -car.roll) })
    assert.ok(car.flight.launches > 0 && most > 1, `${kmh}: ${most}`)
  }
  for (const [kmh, slip] of [[25, 1.2], [60, 1.2], [120, .15], [60, 0]]) assert.equal(run(sliding(kmh, slip, terrain), 4).flight.launches, 0, `${kmh}, ${slip}`)
})

test('wheels that plough sideways through grass dig in and roll the car', () => {
  const lawn = { liftAt(_a, _b, _c, _d, out) { out.height = 0 }, surfaceAt: () => surfaceNumber.grass }
  assert.ok(run(sliding(160, 1.25, lawn), 3).flight.launches > 0)
  assert.equal(run(sliding(90, 1.25, lawn), 3).flight.launches, 0)
  assert.equal(run(sliding(160, 1.25, { ...lawn, surfaceAt: () => surfaceNumber.asphalt }), 3).flight.launches, 0)
})

test('a violent blow on a flank rolls the car over what it hit', () => {
  for (const [zone, side] of [['left', 1], ['right', -1]]) {
    const stage = stageImpact(zone, 200, radius)
    let turned = 0
    const car = rolling(0, [stage])
    Object.assign(car, { speed: stage.speed, sideslip: stage.sideslip, forwardSpeed: stage.speed * Math.cos(stage.sideslip) })
    run(car, 8, () => { if (car.flight.flying) turned += car.rollRate * dt })
    assert.ok(side * turned > 1.5 * Math.PI, `${zone}: ${turned}`)
  }
})

test('below the speed of a rollover the car stays on its wheels, whatever it hits', () => {
  const over = (car, seconds = 8) => {
    let tipped = false
    run(car, seconds, () => { tipped ||= upright(car) < 0 })
    return tipped
  }
  for (let seed = 1; seed <= 8; seed++) {
    for (const kmh of [90, 130, 150]) {
      assert.ok(!over(rolling(kmh, stageRow(kmh, radius), seed)), `a row at ${kmh}, seed ${seed}`)
      for (const zone of ['front', 'front-left', 'front-right']) assert.ok(!over(rolling(kmh, [stageImpact(zone, kmh, radius)], seed)), `${zone} at ${kmh}, seed ${seed}`)
    }
    const stage = stageImpact('left', 120, radius), car = rolling(0, [stage], seed)
    Object.assign(car, { speed: stage.speed, sideslip: stage.sideslip, forwardSpeed: stage.speed * Math.cos(stage.sideslip) })
    assert.ok(!over(car), `a flank at 120, seed ${seed}`)
    assert.ok(over(rolling(230, [stageImpact('front-left', 230, radius)], seed)), `a corner at 230, seed ${seed}`)
  }
})

test('each forced stunt does what its name says', () => {
  for (const id of stunts) for (let seed = 1; seed <= 12; seed++) {
    const { zone, kmh } = stuntStages[id], car = rolling(kmh, [stageImpact(zone, kmh, radius)], seed)
    car.flight.plan = id
    let rolled = 0, over = 0, was = 1, first, rocked = 0, turns = 0, side = 0
    run(car, 14, () => {
      const { flight } = car, up = upright(car)
      if (flight.teeter > 0) {
        rocked += dt
        if (side * car.rollRate < 0) turns++
        side = Math.sign(car.rollRate)
      }
      if (flight.flying && !flight.asleep) rolled += car.rollRate * dt
      if (Math.abs(up) > .3 && Math.sign(up) !== was) {
        was = Math.sign(up)
        over++
      }
      if (first === undefined && flight.slams && flight.age > .3) first = up
    })
    const name = `${id}, seed ${seed}: ${rolled}, ${over}, ${upright(car)}`
    if (id === 'barrel' || id === 'corkscrew') assert.ok(Math.abs(rolled) > 1.7 * Math.PI && Math.abs(rolled) < 9.2 * Math.PI, name)
    if (id === 'flip') assert.ok(over >= 1 && over <= 6, name)
    if (id === 'side') assert.ok(car.flight.asleep && Math.abs(upright(car)) < .5, name)
    if (id === 'roof') assert.ok(car.flight.asleep && upright(car) < -.9, name)
    if (id === 'hero') assert.ok(!car.flight.flying && over === 2 && Math.abs(Math.abs(rolled) - 2 * Math.PI) < .3 && car.flight.launches === 1, name)
    if (id === 'teeter') assert.ok(rocked > 2 && turns >= 3 && Math.abs(upright(car)) > .9, `${name}, ${rocked}, ${turns}`)
    assert.equal(car.flight.plan, undefined)
  }
})

test('a car above a bollard clears it, and a lower one clips it with what hangs down', () => {
  const over = (height, extra = {}) => {
    const car = aloft({ height, kmh: 150, climb: .8, places: [{ ahead: 8, right: .2 }], ...extra })
    run(car, .3)
    return car
  }
  // The box starts .18 m above the tyres, and the stone is .64 m high.
  assert.equal(over(.75).contactCount, 0)
  const [floor] = over(.75, { climb: -1 }).contacts
  assert.equal(floor.zone, 'floor')
  assert.equal(floor.band, 'under')
  const [roof] = over(2.45, { roll: Math.PI - .05, climb: -1.5 }).contacts
  assert.equal(roof.zone, 'roof')
  assert.ok(roof.up > 1.45 && roof.normalUp > .7)
  // On its left side the right flank looks at the sky, and the left one meets the stone.
  const [side] = over(1.85, { roll: Math.PI / 2, climb: -1, places: [{ ahead: 8, right: -.6 }] }).contacts
  assert.equal(side.zone, 'left')
  assert.ok(side.aloft && side.normalRight < -.7)
})

test('nothing jumps over a stone in the air, at any speed and attitude', () => {
  for (let i = 0; i < 60; i++) {
    const car = aloft({ height: .35, kmh: 220, roll: i / 60 * 2 * Math.PI, rollRate: 6, yawRate: i % 7 - 3, seed: i })
    // A tall post, so that every pose has to meet it.
    car.obstacles = plant([{ ahead: 12.3 + i * .031, right: 0 }], 3)
    car.bodyY += car.flight.y < .9 ? .9 - car.flight.y : 0
    car.flight.y = Math.max(car.flight.y, .9)
    run(car, .35)
    assert.ok(car.contactCount > 0, `${i}`)
  }
})

// What the presentation paints on the real car while a drive runs.
function painted(car, seconds) {
  const model = createRallyCar(true), nothing = () => {}
  const meshes = model.group.children.filter(child => child.geometry)
  const clean = meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  const effects = createCrashEffects({
    models: new Map(), scars: { mark: nothing, clear: nothing }, particles: { emit: nothing }, debris: { throw: nothing }, shadows: { cast: nothing, clear: nothing },
    sound: { knock: nothing, thud: nothing, grate: nothing, bang: nothing, clang: nothing, boom: nothing, screech: nothing }, camera: { direct: nothing }, refreshShadows: nothing,
    car: { scratch: mark => 'wayX' in mark ? model.graze(mark) : model.scratch(mark), polish: model.polish },
  })
  const marks = { roof: 0, left: 0, right: 0, under: 0 }
  let half
  const count = () => {
    for (const side in marks) marks[side] = 0
    meshes.forEach(({ geometry: { attributes: { color, position, normal } }, position: home }, m) => {
      for (let i = 0; i < color.count; i++) {
        if (color.array[3 * i] === clean[m][3 * i]) continue
        const x = position.getX(i) + home.x, y = position.getY(i) + home.y
        if (normal.getY(i) > .7 && y > 1.4) marks.roof++
        else if (Math.abs(normal.getX(i)) > .5) marks[x < 0 ? 'left' : 'right']++
      }
    })
    return marks.roof
  }
  run(car, seconds, i => {
    effects.observe(car)
    if (half === undefined && car.flight.rub > 1 && car.speed < 8) half = count()
  })
  count()
  return { marks, half, meshes, clean, effects }
}

test('a slide on the roof scratches the roof, more the longer it goes, and leaves the flanks alone', () => {
  const { marks, half, meshes, clean, effects } = painted(aloft({ height: 1.7, kmh: 90, roll: Math.PI }), 8)
  assert.ok(marks.roof > 400 && half > 0 && marks.roof >= half, `${half}, ${marks.roof}`)
  assert.ok(marks.left + marks.right < .2 * marks.roof, JSON.stringify(marks))
  effects.reset()
  meshes.forEach(({ geometry }, m) => assert.deepEqual(geometry.attributes.color.array, clean[m]))
})

test('a slide on one side scratches that side', () => {
  for (const [name, roll] of [['left', Math.PI / 2], ['right', -Math.PI / 2]]) {
    const { marks } = painted(aloft({ height: 1.1, kmh: 70, roll }), 6)
    const other = name === 'left' ? 'right' : 'left'
    assert.ok(marks[name] > 300 && marks[name] > 3 * marks[other], `${name}: ${JSON.stringify(marks)}`)
  }
})

test('the hero drives on at speed', () => {
  const { zone, kmh } = stuntStages.hero, car = rolling(kmh, [stageImpact(zone, kmh, radius)], 5)
  car.flight.plan = 'hero'
  car.gear = 4
  run(car, 4, undefined, { throttle: true, brake: false, steer: 0 })
  assert.ok(!car.flight.flying && car.speed * 3.6 > .8 * kmh && car.wheels.every(({ load }) => load > 0))
})

// Watch a drive with the effects and note what they ask for.
function watched(car, seconds) {
  const calls = { knock: [], thud: [], grate: [], bang: [], clang: [], boom: [], screech: [] }, beats = [], nothing = () => {}
  let sparks = 0, puffs = 0
  const effects = createCrashEffects({
    models: new Map(), scars: { mark: nothing, clear: nothing }, particles: { emit: ({ shape }) => shape ? sparks++ : puffs++ }, debris: { throw: nothing }, shadows: { cast: nothing, clear: nothing },
    sound: Object.fromEntries(Object.entries(calls).map(([name, list]) => [name, level => list.push(level)])), camera: { direct: (beat, scale = 1) => beats.push(beat.shake * scale) }, refreshShadows: nothing,
    car: { scratch: nothing, polish: nothing }, random: () => .5,
  })
  run(car, seconds, i => {
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60, 1)
  })
  return { calls, beats, effects, sparks, puffs }
}

test('a landing on the wheels thumps and shakes more the higher it falls, and nothing screeches', () => {
  let shake = 0, thud = 0
  for (const height of [.4, 1.2, 3]) {
    const { calls, beats, puffs, sparks } = watched(aloft({ height, kmh: 80 }), 2)
    assert.ok(beats[0] > shake && calls.thud[0] > thud && puffs > 0, `${height}`)
    ;[shake] = beats
    ;[thud] = calls.thud
    assert.equal(calls.screech.length + sparks, 0)
  }
})

test('a slide on the roof screeches and throws sparks until it stops', () => {
  const { calls, sparks, effects } = watched(aloft({ height: 2.6, kmh: 90, roll: Math.PI }), 10)
  assert.ok(Math.max(...calls.screech) > .7 && calls.clang.length > 0 && sparks > 100)
  assert.equal(calls.screech.at(-1), 0)
  // Soft ground takes no sparks.
  const field = aloft({ height: 1.7, kmh: 90, roll: Math.PI })
  field.terrain = { liftAt(_a, _b, _c, _d, out) { out.height = 0 }, surfaceAt: () => surfaceNumber.grass }
  const grass = watched(field, 10)
  assert.equal(grass.sparks, 0)
  assert.ok(Math.max(...grass.calls.screech) < .3)
  // A reset in the middle of a slide goes quiet.
  const cut = watched(aloft({ height: 1.7, kmh: 90, roll: Math.PI }), 1.2)
  assert.ok(cut.calls.screech.at(-1) > 0)
  cut.effects.reset()
  assert.equal(cut.calls.screech.at(-1), 0)
  effects.reset()
})

test('the chase camera backs off from a flying car, keeps it in the picture and never rolls with it', () => {
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 500), chase = chaseCamera(camera, () => 0)
  const position = new Vector3(), aloftNow = { flying: false, x: 0, y: 0, z: 0, altitude: 0 }
  chase.start(0)
  const follow = seconds => { for (let i = 0; i < seconds * 60; i++) chase.follow(position, 0, 30, 0, 1 / 60, false, 1 / 60, aloftNow) }
  follow(3)
  const back = -camera.position.x, height = camera.position.y
  const view = () => new Vector3(position.x + aloftNow.x, position.y + aloftNow.y + .55, position.z + aloftNow.z).project(camera)
  for (let i = 0; i < 90; i++) {
    // Four metres up and once round about its length.
    const roll = i / 90 * 2 * Math.PI, y = 4 * Math.sin(Math.PI * i / 90)
    Object.assign(aloftNow, { flying: true, x: 0, y: .55 * Math.cos(roll) - .55, z: .55 * Math.sin(roll), altitude: y })
    position.set(0, y - aloftNow.y, -aloftNow.z)
    follow(1 / 60)
    camera.updateMatrixWorld()
    const { x, y: up } = view()
    assert.ok(Math.abs(x) < .3 && Math.abs(up) < .85, `${i}: ${x}, ${up}`)
    assert.ok(Math.abs(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y) < 1e-6, 'the horizon stays level')
    if (i === 45) assert.ok(-camera.position.x > back + 1.5 && camera.position.y > height + 2)
  }
  Object.assign(aloftNow, { flying: false, x: 0, y: 0, z: 0, altitude: 0 })
  position.set(0, 0, 0)
  follow(6)
  assert.ok(Math.abs(-camera.position.x - back) < .02 && Math.abs(camera.position.y - height) < .02)
})
