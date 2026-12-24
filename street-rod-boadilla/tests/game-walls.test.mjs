import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BufferAttribute, PerspectiveCamera, Vector3 } from 'three'
import { createCorridorFrontage } from '../src/editor/corridor-frontage.ts'
import { chaseCamera } from '../src/game/chase.ts'
import { takeOff, toWorld } from '../src/game/chassis.ts'
import { createObstacles, footprint, kinds, lineOfSight } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { openWall, stageWall, wallAngles } from '../src/game/dev/crash-stage.ts'
import { addBarriers, addBuildings, blockAt, centreline, createBreakage, insideRing, sourceFootprints, tilesAlong } from '../src/game/walls.ts'
import { createTrack } from '../src/track.ts'

const dt = 1 / 120, degrees = 180 / Math.PI
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }
const json = path => JSON.parse(readFileSync('public/' + path, 'utf8'))

function run(car, ticks, input = coast, each) {
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

function driving(point, heading, kmh, obstacles, seed = 1) {
  const car = createDrive(course, undefined, seed, obstacles)
  const speed = kmh / 3.6
  return Object.assign(car, { point: [...point], heading, speed, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading), gear: kmh > 100 ? 4 : kmh > 60 ? 3 : 2 })
}

// A car about to meet a long wall along the x axis at an angle, coming from negative z.
function towards(angle, kmh, { seed = 1, kind = 'wall', top = 9, plan = 0 } = {}) {
  const obstacles = createObstacles(), heading = angle / degrees
  obstacles.add({ kind, at: [-200, 0], to: [600, 0], radius: .15, base: 0, bottom: 0, top })
  const away = footprint.length * Math.sin(heading) + footprint.width * Math.cos(heading) + .2 + kmh / 3.6 * Math.sin(heading) * .1
  return Object.assign(driving([0, -away], heading, kmh, obstacles, seed), { crashPlan: plan })
}
const untilHit = car => {
  for (let i = 0; i < 600 && !car.contactCount; i++) stepDrive(course, car, coast, dt)
  assert.ok(car.contactCount, 'it reaches the wall')
  return car
}
const wayOf = ({ vx, vz }) => Math.atan2(vz, vx) * degrees
// The deepest corner of the car, past the face of the wall.
const past = ({ point: [, z], heading }) => z + footprint.length * Math.abs(Math.sin(heading)) + footprint.width * Math.abs(Math.cos(heading)) + .15

test('a wall that lies almost along the way scrapes the car, turns it and lets it go on', () => {
  for (const angle of [5, 10]) {
    const car = untilHit(towards(angle, 100)), before = 100 / 3.6
    run(car, 36)
    assert.ok(car.speed > .85 * before, `${angle}: ${car.speed * 3.6} km/h left`)
    assert.ok(Math.abs(wayOf(car)) < 4, `${angle}: goes ${wayOf(car)}`)
    assert.ok(Math.abs(car.heading * degrees) < 4, `${angle}: points ${car.heading * degrees}`)
    // The driver can still leave.
    run(car, 60, { ...gas, steer: -1 })
    assert.ok(car.point[1] < -1.4, `${angle}: steers away to ${car.point[1]}`)
  }
})

test('at a medium angle the car bounces off with its tail swinging, and square on it stops', () => {
  for (const kmh of [60, 100, 160]) {
    const car = untilHit(towards(30, kmh))
    let swing = 0
    run(car, 60, coast, () => { swing = Math.max(swing, Math.abs(car.yawRate)) })
    assert.ok(swing > 1 && car.speed * 3.6 > .5 * kmh, `${kmh}: swing ${swing}, ${car.speed * 3.6} km/h`)
    assert.ok(past(car) < -.2, `${kmh}: ${past(car)} m from the wall`)
  }
  const stopped = untilHit(towards(90, 30)), at = stopped.point[1]
  assert.ok(stopped.speed * 3.6 < 8 && stopped.forwardSpeed <= 0)
  run(stopped, 480)
  assert.ok(stopped.speed < .1 && at - stopped.point[1] < 1.2, `rolls back ${at - stopped.point[1]} m`)
})

test('the steeper the angle, the more speed the car loses and the steeper it leaves', () => {
  for (const kmh of [40, 100]) {
    let lost = 0, exit = -1
    for (const angle of [5, 10, 15, 30, 45, 60, 75, 90]) {
      const car = untilHit(towards(angle, kmh)), loss = 1 - car.speed * 3.6 / kmh
      // Of the first blow, before the tail comes round. Below zero it still leans on the wall.
      const leaves = Math.max(0, -wayOf(car))
      assert.ok(loss >= lost - .02 || angle > 60, `${angle} at ${kmh}: loses ${loss} after ${lost}`)
      assert.ok(leaves >= exit - .01, `${angle} at ${kmh}: leaves at ${leaves} after ${exit}`)
      lost = Math.max(lost, loss)
      exit = leaves
    }
    assert.ok(lost > .8)
  }
})

test('fifty metres along a wall are one contact, without a tremble', () => {
  const car = untilHit(towards(6, 100)), lean = { ...gas, steer: .6 }, from = car.point[0]
  let rest = 0, turned = 0
  run(car, 120, lean)
  run(car, 240, lean, () => {
    rest = Math.max(rest, Math.abs(past(car)))
    turned = Math.max(turned, Math.abs(car.heading * degrees))
  })
  assert.equal(car.contactCount, 1)
  assert.ok(car.contacts[0].rubbed > 45, `rubbed ${car.contacts[0].rubbed}`)
  assert.ok(car.point[0] - from > 45, `it stays on the move, ${car.point[0] - from} m`)
  assert.ok(rest < .03 && turned < 4, `${rest} m off the wall, turned ${turned}`)
  assert.ok(car.contacts[0].spanTo - car.contacts[0].spanFrom > 3.8, 'the whole flank lies against it')
})

test('a tap on a wall stays a tap, and a car that pushes against it lies still', () => {
  const car = untilHit(towards(90, 4))
  assert.equal(car.contacts[0].tier, 'tap')
  run(car, 120, gas)
  const { point: [, z], heading } = car
  run(car, 240, gas, () => assert.ok(Math.abs(car.point[1] - z) < .01 && Math.abs(car.heading - heading) < .002))
})

// A house of 12 by 8 metres round the origin.
const house = { building: 'house', ring: [[-6, -4], [6, -4], [6, 4], [-6, 4]], bottom: -1, top: 7, front: .1, plinth: { top: .3, front: .1 }, color: '#fff' }

test('no speed or angle brings the car into a house, corners included', () => {
  const obstacles = createObstacles()
  addBuildings(obstacles, [house])
  assert.equal(obstacles.size, 4)
  for (const kmh of [30, 100, 220]) for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24, aim = [6 * Math.cos(i * 1.7), 4 * Math.sin(i * 1.7)]
    const car = driving([aim[0] - 16 * Math.cos(angle), aim[1] - 16 * Math.sin(angle)], angle, kmh, obstacles, i + 1)
    run(car, 240, i % 2 ? gas : coast, () => {
      // Only the nose of a car that is stuck in a wall is inside.
      for (const ahead of [-1.9, 0, car.pinned ? 1 : 1.9]) for (const right of [-.8, .8]) for (const up of [.4, 1.3]) {
        if (up > 1 && Math.abs(ahead) > 1) continue
        const { x, z } = toWorld(car, right, up, -ahead, {}), at = [x, z]
        assert.ok(!insideRing(at, house.ring), `${kmh} km/h, ${i}: ${at}`)
      }
    })
    assert.ok(car.contactCount, `${kmh}, ${i}`)
  }
})

test('a corner of a house catches a headlamp and spins the car', () => {
  const obstacles = createObstacles()
  addBuildings(obstacles, [house])
  const car = driving([-16, -4.6], 0, 60, obstacles)
  run(car, 120)
  assert.equal(car.contacts[0].zone, 'front-right')
  assert.ok(Math.abs(car.heading * degrees) > 20, `turned ${car.heading * degrees}`)
})

test('a flying car is stopped by a tall wall, and passes over a low one that its underside clears', () => {
  const fly = (kind, top, height) => {
    const car = towards(90, 80, { kind, top })
    Object.assign(car, { bodyY: height, verticalSpeed: 1 })
    takeOff(car)
    let passed = false
    run(car, 90, coast, () => { passed ||= car.point[1] > 2.5 })
    return { car, passed }
  }
  const high = fly('wall', 9, 1.6)
  assert.ok(!high.passed && high.car.contacts[0].aloft)
  assert.ok(fly('parapet', .84, 1.5).passed)
  assert.ok(!fly('parapet', .84, .3).passed)
})

test('what stands between two houses is left out, and a house on the road is reported and ignored', () => {
  const next = { ...house, building: 'next', ring: house.ring.map(([x, z]) => [x + 12, z]) }
  const both = createObstacles()
  assert.equal(addBuildings(both, [house, next]).size, 6)
  const wrong = [], one = createObstacles()
  addBuildings(one, [house, next], [[12, 0]], id => wrong.push(id))
  assert.deepEqual(wrong, ['next'])
  assert.equal(one.size, 4)
})

test('a low wall follows the ground in pieces of one run', () => {
  const obstacles = createObstacles()
  const pieces = addBarriers(obstacles, [
    { kind: 'parapet', from: [0, 0], to: [20, 0], width: .5, height: .84 }, { kind: 'parapet', from: [20, 0], to: [20, 8], width: .5, height: .84 },
    { kind: 'wall', from: [40, 0], to: [44, 0], width: .5, height: 1.3 },
  ], x => .1 * x)
  const list = [...pieces.keys()].map(id => obstacles.get(id))
  assert.equal(list.length, 8)
  assert.equal(new Set(list.map(({ run }) => run)).size, 2)
  assert.ok(list.every(({ base, ax, bx }) => Math.abs(base - .05 * (ax + bx)) < 1e-9))
})

// The buildings of the map, on level ground.
function town() {
  const track = createTrack(json('tracks/track-1-v1-draft.json')), road = centreline(track.legs), ground = () => 0, drawn = [], replaced = new Set()
  const add = (fronts, tiles) => {
    createCorridorFrontage('Test', fronts, tiles, ground, drawn)
    for (const { buildings } of Object.values(tiles)) for (const { id } of buildings) replaced.add(id)
  }
  add(json('map-details/corridors/nacedero.json').fronts, json('map-details/corridors/nacedero-blocks.json'))
  for (const id of ['martires', 'repair-2-casco', 'repair-2-paseo', 'repair-2-ronda']) {
    const { fronts, tiles } = json(`map-details/corridors/${id}-frontage.json`)
    add(fronts, tiles)
  }
  const index = new Set(json('buildings/index.json'))
  const houses = tilesAlong(road).filter(id => index.has(id)).flatMap(id => json(`buildings/${id}.json`))
  const obstacles = createObstacles(), wrong = [], footprints = [...drawn, ...sourceFootprints(houses, replaced, ground)]
  const faces = addBuildings(obstacles, footprints, road, id => wrong.push(id))
  return { track, road, obstacles, footprints, faces, wrong, houses }
}

test('every building within 60 m of the track is solid, and none stands on the road', () => {
  const { road, faces, wrong, houses, footprints } = town()
  assert.deepEqual(wrong, [])
  const solid = new Set([...faces.values()].map(({ building }) => building))
  const near = houses.filter(({ parts }) => parts.some(({ rings: [ring] }) => ring.some(([x, z]) => road.some(([a, b]) => Math.hypot(x - a, z - b) < 60))))
  assert.ok(near.length > 40)
  for (const { id } of [...near, ...footprints.map(({ building }) => ({ id: building }))]) assert.ok(solid.has(id), id)
})

test('the lab finds an open wall and brings the car to it at every angle', () => {
  const { obstacles, faces, road } = town(), paved = { surfaceAt: () => 1 }
  const face = openWall([...faces].filter(([, { front }]) => front).map(([id]) => obstacles.get(id)), paved, road, lineOfSight(obstacles), road[0])
  assert.ok(face.long > 15)
  for (const angle of wallAngles) {
    const { point, direction } = stageWall(face, angle, 60, .16)
    const car = run(driving(point, Math.atan2(direction[1], direction[0]), 60, obstacles), 90)
    assert.ok(car.contactCount, `${angle} degrees`)
    const { faceX, faceZ } = car.contacts[0]
    assert.ok(faceX * face.out[0] + faceZ * face.out[1] > .9, `${angle} degrees meets another wall`)
  }
})

test('a wall behind the car pushes the camera in instead of hiding the car', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'wall', at: [-4, -20], to: [-4, 20], radius: .15, base: 0, bottom: 0, top: 9 })
  const camera = new PerspectiveCamera(), chase = chaseCamera(camera, () => 0, lineOfSight(obstacles))
  chase.start(0)
  const car = new Vector3()
  for (let i = 0; i < 60; i++) chase.follow(car, 0, 0, 0, 1 / 60, false)
  assert.ok(camera.position.x > -3.85, `the camera is at ${camera.position.x}`)
  // Out in the open it backs off again.
  car.x = 60
  for (let i = 0; i < 240; i++) chase.follow(car, 0, 0, 0, 1 / 60, false)
  assert.ok(60 - camera.position.x > 6)
})

test('a hedge gives way piece by piece, slows the car and keeps its gap', () => {
  const crossing = (kmh, angle = 90, input = coast) => {
    const obstacles = createObstacles(), blocks = Array.from({ length: 100 }, () => [])
    const pieces = addBarriers(obstacles, [{ kind: 'hedge', from: [-32.5, 0], to: [32.5, 0], width: .5, height: .62, blocks }], () => 0)
    assert.equal(pieces.size, 100)
    const heading = angle / degrees, car = driving([-4 * Math.cos(heading), -4 * Math.sin(heading) - (angle < 45 ? .9 : 0)], heading, kmh, obstacles)
    let slowest = Infinity
    run(car, 180, input, () => { slowest = Math.min(slowest, car.speed) })
    return { car, slowest, obstacles }
  }
  const { car, slowest } = crossing(60)
  assert.ok(car.point[1] > 3, 'it comes out on the other side')
  assert.ok(car.gone.length >= 3 && car.gone.length <= 6, `${car.gone.length} pieces`)
  assert.ok(slowest * 3.6 > 34 && slowest * 3.6 < 54, `${slowest * 3.6} km/h`)
  assert.equal(car.contactCount, 0)
  assert.equal(car.flight.launches, 0)
  assert.ok(crossing(60, 6).car.speed < .6 * slowest, 'along it the drag goes on')
  assert.ok(crossing(12, 90, gas).car.point[1] > .5, 'a slow car gets through as well')
  // The gap is free on the way back.
  const before = car.gone.length
  Object.assign(car, { heading: -Math.PI / 2, vz: -5, vx: 0, speed: 5, forwardSpeed: 5, sideslip: 0 })
  run(car, 240, gas)
  assert.equal(car.gone.length, before)
})

test('a flying car over a hedge leaves it alone, and one that comes down in it does not stop', () => {
  for (const [height, some] of [[2.5, false], [.3, true]]) {
    const obstacles = createObstacles()
    addBarriers(obstacles, [{ kind: 'hedge', from: [-6, 0], to: [6, 0], width: .5, height: .62, blocks: Array.from({ length: 18 }, () => []) }], () => 0)
    const car = driving([0, -4], Math.PI / 2, 70, obstacles)
    car.bodyY = height
    takeOff(car)
    run(car, 45)
    assert.equal(car.gone.length > 0, some, `${height} m up`)
    assert.ok(car.speed > 12)
  }
})

const outcomes = Object.fromEntries(kinds.parapet.outcomes.map(({ id, bit }) => [id, bit]))

test('a car vaults a parapet only when it is planned or drawn, square on, and lands beyond it', () => {
  const at = (angle, plan, seed = 1, seconds = 3) => {
    const car = towards(angle, 150, { kind: 'parapet', top: .84, plan, seed })
    let up = 0
    run(car, seconds * 120, coast, () => { up = Math.max(up, car.flight.altitude) })
    return { car, up }
  }
  const { car, up } = at(90, outcomes.vault)
  assert.ok(car.point[1] > 12, `${car.point[1]} m beyond`)
  assert.ok(up > .9 && up < 3.5, `${up} m up`)
  assert.equal(car.over, 0)
  assert.ok(at(90, outcomes.chunk).car.point[1] < -1)
  assert.ok(at(40, outcomes.vault).car.point[1] < -.8, 'not at an angle')
  let over = 0
  for (let seed = 1; seed <= 300; seed++) if (at(90, 0, seed, .3).car.over) over++
  assert.ok(over > 18 && over < 55, `${over} of 300`)
})

test('the drawn blocks of a barrier are found by place, taken out once and put back', () => {
  const geometry = { attributes: { position: new BufferAttribute(Float32Array.from({ length: 36 }, (_, i) => i), 3) } }, before = [...geometry.attributes.position.array]
  const blocks = [0, 1, 2, 3].map(i => [{ mesh: { geometry }, start: 3 * i, count: 3 }]), barrier = { kind: 'parapet', from: [0, 0], to: [4, 0], width: .5, height: .84, blocks }
  assert.deepEqual([-3, .4, 2.7, 9].map(x => blockAt(barrier, x, 0).index), [0, 0, 2, 3])
  const breakage = createBreakage()
  assert.equal(breakage.take(blocks[1]), true)
  assert.equal(breakage.take(blocks[1]), false)
  const at = geometry.attributes.position.array
  assert.deepEqual([...at.slice(9, 18)], [9, 10, 11, 9, 10, 11, 9, 10, 11])
  assert.deepEqual([...at.slice(0, 9)], before.slice(0, 9))
  breakage.restore()
  assert.deepEqual([...at], before)
  assert.equal(breakage.size, 0)
})

test('a car that stood on its nose at a kerb falls over soon and never rests on an edge', () => {
  let stood = 0
  for (const kerb of [2, 3, 4.3]) for (const seed of [6, 9, 10, 15, 17]) {
    const car = towards(90, 175, { seed })
    car.ground = (x, z) => .04 * x + (-z < kerb ? .15 : -z < kerb + .2 ? .15 * (1 - (-z - kerb) / .2) : 0)
    let up = 0, longest = 0
    run(car, 720, coast, () => {
      up = car.flight.flying && Math.abs(Math.sin(car.pitch)) > .8 ? up + 1 : 0
      longest = Math.max(longest, up)
    })
    if (longest > 30) stood++
    assert.ok(longest * dt < 2.3, `seed ${seed}, kerb ${kerb}: ${(longest * dt).toFixed(1)} s on its nose`)
    const tilt = Math.acos(Math.cos(car.pitch) * Math.cos(car.roll)) * degrees
    assert.ok(tilt < 15 || tilt > 80 && tilt < 110 || tilt > 150, `seed ${seed}, kerb ${kerb}: rests at ${tilt.toFixed(0)}°`)
  }
  assert.ok(stood > 5)
})
