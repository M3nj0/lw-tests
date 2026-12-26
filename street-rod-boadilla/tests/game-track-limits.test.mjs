import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { corridorSurfaceAt } from '../src/editor/corridor-surfaces.ts'
import { createRoute, wrap } from '../src/game/ai/route.ts'
import { tickSeconds } from '../src/game/clock.ts'
import { createCourse, createDrive, lockedRpm, stepDrive } from '../src/game/course.ts'
import { createTerrainMap, surfaceNumber } from '../src/game/surfaces.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'
import { raceScore } from '../src/game/score.ts'
import { createTrack } from '../src/track.ts'

const trackFrom = points => createTrack({ version: 1, name: 'Test track', points, checkpoints: [] })
const straight = trackFrom([[0, 0], [120, 0]])
const corner = side => trackFrom([
  [0, 0],
  ...Array.from({ length: 49 }, (_, i) => {
    const angle = i * Math.PI / 96
    return [45 + 24 * Math.sin(angle), side * 24 * (1 - Math.cos(angle))]
  }),
  [69, side * 70],
])

function prepare(track, terrain, ground, surfaces, roundabout) {
  const course = createCourse(track)
  const route = createRoute(track, terrain)
  return { course, route, drive: createDrive(course, ground, 1, undefined, terrain), limits: createTrackLimits(route, track, surfaces, roundabout) }
}

function pointBeside(route, branch, distance, offset) {
  const [x, z] = route.pointAt(branch, distance), heading = route.headingAt(branch, distance)
  return [x - offset * Math.sin(heading), z + offset * Math.cos(heading)]
}

function follow({ route, drive, limits }, branch, to, offset = 0, from = 0) {
  for (let distance = from; distance <= to; distance += .5) {
    drive.point = pointBeside(route, branch, distance, offset)
    drive.heading = route.headingAt(branch, distance)
    assert.equal(limits.step(drive, tickSeconds), false, `route ${branch} at ${distance} m`)
  }
}

function expectDistanceReset({ limits, drive }) {
  assert.equal(limits.step(drive, 2 - tickSeconds), false)
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.equal(limits.outside, undefined)
  assert.equal(limits.warning, false)
}

test('the distance grace requires two continuous seconds past the current limit on either side', () => {
  for (const [side, threshold] of [[-1, 2], [1, 5]]) {
    const setup = prepare(trackFrom([[0, 0], [40, 0], [40, -40]])), { route, drive, limits } = setup
    follow(setup, 0, 32)
    const at = gap => pointBeside(route, 0, 32, side * (4.5 + .91 + gap))
    for (const back of [threshold, threshold - .01, -.01]) {
      drive.point = at(threshold + .01)
      for (let i = 0; i < 239; i++) assert.equal(limits.step(drive, tickSeconds), false)
      drive.point = at(back)
      assert.equal(limits.step(drive, tickSeconds), false)
      assert.equal(!!limits.outside, back > 0)
    }
    drive.point = at(threshold + .01)
    for (let i = 0; i < 239; i++) assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.step(drive, tickSeconds), true)
    drive.point = at(threshold + .01)
    drive.heading = route.headingAt(0, 32)
    expectDistanceReset(setup)
  }
})

test('three short departures keep the clean run and a sustained one costs points just once', () => {
  const setup = prepare(straight), { drive, limits } = setup
  follow(setup, 0, 48)
  const score = raceScore()
  const finish = () => score.finish({ nickname: 'D', plate: 'X' }, undefined, 77, [32, 21, 24, 19, 21]).summary
  function run(z, ticks) {
    drive.point = [48, z]
    for (let i = 0; i < ticks; i++) {
      const recovered = limits.step(drive, tickSeconds)
      score.road(limits, recovered, 1, 0)
    }
  }
  score.shift('perfect')
  for (let i = 0; i < 3; i++) {
    run(6, 239)
    run(0, 1)
  }
  assert.equal(finish().total, (200 + 500 + 40) * 2)
  run(6, 480)
  run(11, 240)
  assert.equal(finish().total, 200 + 400 - 250 + 40)
})

test('the warning waits for two uninterrupted seconds off road and clears on reentry or recovery', () => {
  const setup = prepare(straight)
  const { drive, limits } = setup
  follow(setup, 0, 48)
  for (const side of [-1, 1]) {
    drive.point = [48, side * 6]
    for (let i = 0; i < 239; i++) limits.step(drive, tickSeconds)
    assert.ok(limits.outside)
    assert.equal(limits.warning, false)
    limits.step(drive, tickSeconds)
    assert.equal(limits.warning, true)
    drive.point = [48, side === -1 ? 0 : 11]
    if (side === 1) expectDistanceReset(setup)
    else assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.warning, false)
  }
})

test('the straight allows five metres beyond either edge for any duration', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(straight)
    const { drive, limits } = setup
    follow(setup, 0, 48)
    drive.point = [48, side * (9.5 + .91)]
    for (let i = 0; i < 1440; i++) assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [48, side * (9.51 + .91)]
    expectDistanceReset(setup)
    assert.deepEqual(drive.point, [38, 0])
  }
})

test('either curve has a two-metre inside limit and a five-metre outside limit', () => {
  for (const side of [-1, 1]) {
    for (const [offset, limit] of [[side, 2], [-side, 5]]) {
      const setup = prepare(corner(side)), { route, drive, limits } = setup
      follow(setup, 0, 62)
      drive.point = pointBeside(route, 0, 62, offset * (4.5 + .91 + limit - .05))
      assert.equal(limits.step(drive, tickSeconds), false)
      drive.point = pointBeside(route, 0, 62, offset * (4.5 + .91 + limit + .05))
      expectDistanceReset(setup)
    }
  }
})

test('exactly two metres beyond the inside edge is allowed', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(trackFrom([[0, 0], [40, 0], [40, side * 40]])), { drive, limits } = setup
    follow(setup, 0, 32)
    drive.point = [32, side * (6.5 + .91)]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [32, side * (6.51 + .91)]
    expectDistanceReset(setup)
  }
})

test('ten consecutive seconds are allowed on the inside, and returning resets the count', () => {
  const setup = prepare(corner(-1)), { route, drive, limits } = setup
  follow(setup, 0, 62)
  const justOver = pointBeside(route, 0, 62, -4.52 - .91)
  drive.point = justOver
  for (let i = 0; i < 480; i++) assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = pointBeside(route, 0, 62, -4.48 - .91)
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = justOver
  for (let i = 0; i < 1200; i++) assert.equal(limits.step(drive, tickSeconds), false, `tick ${i + 1}`)
  assert.equal(limits.step(drive, tickSeconds), true)
})

test('the two edges follow the actual carriageway and a separate strip of asphalt does not extend it', () => {
  const terrain = {
    surfaceAt: (x, z) => z >= -2 && z <= 6 || z > 9 && z < 22 ? surfaceNumber.asphalt : surfaceNumber.grass,
    liftAt: (_fromX, _fromZ, _x, _z, out) => { out.height = 0 },
  }
  for (const [at, beyond] of [[-7, -7.01], [11, 11.01]]) {
    const setup = prepare(straight, terrain), { drive, limits } = setup
    follow(setup, 0, 45)
    drive.point = [45, at + Math.sign(at) * .91]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [45, beyond + Math.sign(beyond) * .91]
    expectDistanceReset(setup)
  }
})

test('a visit to nearby asphalt does not skip to a later part of the track', () => {
  const hairpin = trackFrom([[0, 0], [90, 0], [90, 12], [0, 12]])
  const setup = prepare(hairpin), { drive, limits } = setup
  follow(setup, 0, 35)
  drive.point = [36, 12]
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [26, 0])
  assert.equal(drive.heading, 0)
})

test('OFF TRACK waits for the entire rotated body to leave the road, including its last corner', () => {
  const surfaces = [{ asphalt: [[[-10, -5], [120, -5], [120, 5], [-10, 5]]], paving: [], islands: [], paint: [] }]
  const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces), { drive, limits } = setup
  follow(setup, 0, 40)
  for (const heading of [0, .4, -1.1, Math.PI / 2]) {
    drive.heading = heading
    const extent = Math.abs(Math.sin(heading)) * 2.05 + Math.abs(Math.cos(heading)) * .91
    for (const side of [-1, 1]) for (const depth of [-.5, .2, extent - .01, extent, extent + .01, .4]) {
      drive.point = [40, side * (5 + depth)]
      assert.equal(limits.step(drive, tickSeconds), false)
      assert.equal(!!limits.outside, depth > extent, `heading ${heading}, depth ${depth}`)
    }
  }
})

test('a wide carriageway and an open junction both use the continuous asphalt edge', () => {
  const rectangle = (x, z, endX, endZ) => [[x, z], [endX, z], [endX, endZ], [x, endZ]]
  for (const [width, connecting, edge] of [[12, [], 12], [4.5, [rectangle(40, 4, 50, 15)], 15]]) {
    const surfaces = [{ asphalt: [rectangle(-10, -4.5, 120, width), ...connecting], paving: [], islands: [], paint: [] }]
    const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces), { drive, limits } = setup
    follow(setup, 0, 45)
    drive.point = [45, edge - .01]
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = [45, edge + .91 + .01]
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'outside')
    assert.ok(Math.abs(limits.outside.metres - .01) < .001)
    drive.point = [45, edge + .91 + 5]
    assert.equal(limits.step(drive, tickSeconds), false)
    drive.point = [45, edge + .91 + 5.01]
    expectDistanceReset(setup)
  }
})

test('the first manual tick after repositioning counts input and still checks the road', () => {
  const setup = prepare(straight), { drive, limits } = setup
  follow(setup, 0, 48)
  drive.point = [48, 11]
  expectDistanceReset(setup)
  assert.equal(limits.position.distance, 38)
  stepDrive(setup.course, drive, { steer: 1, brake: false, throttle: true }, tickSeconds)
  assert.ok(drive.steering < 0 && drive.throttle > 0 && drive.collisionGrace > 1.49)
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = [38, 10.51]
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [28, 0])
})

test('a tumble beyond the limit completes before the wheels can rejoin the road', () => {
  const setup = prepare(straight), { drive, limits } = setup
  follow(setup, 0, 48)
  drive.point = [48, 11]
  drive.flight.flying = true
  drive.rollRate = 8
  assert.equal(limits.step(drive, tickSeconds), false, 'a free roll before its first roof impact')
  drive.rollRate = 0
  drive.wreck.live = true
  assert.equal(limits.step(drive, 2), false)
  assert.equal(drive.flight.flying, true)
  assert.deepEqual(drive.point, [48, 11])
  drive.flight.flying = false
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.deepEqual(drive.point, [38, 0])
})

test('rejoining preserves speed and damage and resamples the road at the new pose', () => {
  const ground = (x, z) => 112 + x / 100 + z / 5
  const setup = prepare(straight, undefined, ground), { drive, course, limits } = setup
  follow(setup, 0, 48)
  const { harm, wreck, pilot } = drive
  harm.lamps[0] = 'dark'
  harm.limbs[0].drop = drive.wheels[0].drop = .08
  drive.flight.flying = true
  drive.flight.launches = 4
  drive.landingCount = 3
  Object.assign(drive, {
    point: [48, 11], speed: 28, forwardSpeed: -8, vx: -8, vz: 25, yawRate: 4, steering: 1,
    activeTime: 9, startedAt: 2, checkpoint: 3, damage: .6, cylinders: 3,
    pinned: 1, stun: .2, touching: 2, touchAge: .02, over: 2,
  })
  expectDistanceReset(setup)
  assert.deepEqual(drive.point, [38, 0])
  assert.equal(drive.heading, 0)
  assert.equal(drive.speed, 28)
  assert.equal(drive.collisionGrace, 1.5)
  assert.equal(drive.forwardSpeed, 28)
  assert.deepEqual([drive.vx, drive.vz, drive.yawRate, drive.sideslip], [28, 0, 0, 0])
  assert.ok(drive.gear > 0 && drive.rpm === lockedRpm(28, drive.gear) && drive.rpm < 7700)
  assert.deepEqual([drive.activeTime, drive.startedAt, drive.checkpoint, drive.damage, drive.cylinders], [9, 2, 3, .6, 3])
  assert.equal(drive.harm, harm)
  assert.equal(drive.wreck, wreck)
  assert.equal(drive.pilot, pilot)
  assert.equal(drive.harm.lamps[0], 'dark')
  assert.equal(drive.wheels[0].drop, .08)
  assert.equal(drive.flight.flying, false)
  assert.equal(drive.flight.launches, 4)
  assert.equal(drive.landingCount, 3)
  assert.deepEqual([drive.pinned, drive.stun, drive.touching, drive.touchAge, drive.over], [0, 0, 0, Infinity, 0])
  assert.ok(Math.abs(drive.bodyY - ground(...drive.point)) < .001)
  stepDrive(course, drive, { steer: 0, throttle: false, brake: false }, tickSeconds)
  assert.ok(drive.point[0] > 38)
})

test('the start queue is legal and running beyond a missed finish brings the car back', () => {
  const setup = prepare(straight), { drive, limits } = setup
  assert.equal(limits.step(drive, tickSeconds), false)
  follow(setup, 0, 120)
  drive.point = [125, 0]
  assert.equal(limits.step(drive, tickSeconds), false)
  drive.point = [125.01, 0]
  assert.equal(limits.step(drive, tickSeconds), true)
  assert.deepEqual(drive.point, [110, 0])
})

test('the warning comes earlier at faster speeds, mirrors turns, and clears at the turn', () => {
  for (const side of [-1, 1]) {
    const setup = prepare(trackFrom([[0, 0], [85, 0], [85, side * 80]])), { drive, limits } = setup
    follow(setup, 0, 30)
    drive.speed = drive.forwardSpeed = 8
    limits.step(drive, tickSeconds)
    assert.equal(limits.turn, undefined)
    drive.speed = drive.forwardSpeed = 35
    limits.step(drive, tickSeconds)
    assert.equal(limits.turn, side < 0 ? 'left' : 'right')
    follow(setup, 0, 96, 0, 30)
    assert.equal(limits.turn, undefined)
  }
})

test('straight roads and gentle bends do not show turn advice', () => {
  for (const track of [straight, trackFrom([[0, 0], [60, 0], [120, 8]])]) {
    const setup = prepare(track), { drive, limits } = setup
    drive.speed = drive.forwardSpeed = 35
    for (let distance = 0; distance < 118; distance++) {
      follow(setup, 0, distance, 0, distance)
      assert.equal(limits.turn, undefined)
    }
  }
})

test('a single route through a roundabout gives its exit direction once, even with another bend ahead', () => {
  for (const sign of [-1, 1]) for (const speed of [10, 25, 60]) {
    const track = trackFrom([[0, 0], [120, 0], [120, sign * 12], [138, sign * 12],
      [138, sign * 105], [200, sign * 105]])
    const setup = prepare(track, undefined, undefined, undefined, { entry: 120, exit: 150 })
    const { drive, limits } = setup
    const cues = []
    let before
    for (let distance = 0; distance <= 150; distance++) {
      drive.forwardSpeed = distance === 115 ? 1 : speed
      follow(setup, 0, distance, 0, distance)
      if (limits.turn && limits.turn !== before) cues.push(limits.turn)
      before = limits.turn
    }
    assert.deepEqual(cues, [sign < 0 ? 'left' : 'right'])
    follow(setup, 0, 220, 0, 151)
    assert.equal(limits.turn, sign < 0 ? 'right' : 'left')
  }
})

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const track1 = createTrack(read('public/tracks/track-1-v1-draft.json'))
const surfaces1 = ['nacedero', ...streetBands.map(([id]) => id)].map(id => read(`public/map-details/corridors/${id}-surfaces.json`))
const terrain1 = createTerrainMap(surfaces1)
const roundaboutEntry = track1.legs.find(leg => leg.to === 'roundabout-entry').lengthMeters
const prepareTrack1 = () => prepare(track1, terrain1, undefined, surfaces1)

function markedEdge(route, distance, side) {
  const [x, z] = route.pointAt(0, distance)
  const [ax, az] = route.pointAt(0, distance - .1), [bx, bz] = route.pointAt(0, distance + .1)
  const heading = Math.atan2(bz - az, bx - ax)
  const at = offset => [x - side * offset * Math.sin(heading), z + side * offset * Math.cos(heading)]
  // Find the last corner on the road independently of the game's segment clipping.
  const facing = route.headingAt(0, distance), cos = Math.cos(facing), sin = Math.sin(facing)
  const asphalt = offset => [-2.05, 2.05].some(ahead => {
    const [x, z] = at(offset)
    const point = [x + ahead * cos + side * .91 * sin, z + ahead * sin - side * .91 * cos]
    return surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean) === 'asphalt'
  })
  let low = 0, high = 8
  assert.ok(asphalt(low) && !asphalt(high))
  while (high - low > 1e-8) {
    const middle = (low + high) / 2
    if (asphalt(middle)) low = middle
    else high = middle
  }
  return metres => at(low + metres)
}

test('a paving join between lanes cannot trigger OFF TRACK on the asphalt beyond it', () => {
  const setup = prepareTrack1(), { drive, limits } = setup
  for (const [distance, point] of [[59, [846.62, 15.16]], [92, [819.32, -4.47]], [94, [821.6, -9.35]]]) {
    follow(setup, 0, distance, 0, Math.max(0, limits.position.distance))
    drive.point = point
    assert.equal(surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean), 'asphalt')
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
  }
})

test('an angled kerb measures the perpendicular distance to the asphalt', () => {
  const surfaces = [{ asphalt: [[[-10, -5], [120, -5], [120, 25], [-10, -1]]], paving: [], islands: [], paint: [] }]
  const setup = prepare(straight, createTerrainMap(surfaces), undefined, surfaces), { drive, limits } = setup
  follow(setup, 0, 20)
  for (const gap of [0.01, 5, 5.01]) {
    drive.point = [20, 5 + .91 + 2.05 * .2 + gap * Math.hypot(1, .2)]
    if (gap > 5) expectDistanceReset(setup)
    else assert.equal(limits.step(drive, tickSeconds), false)
    if (gap <= 5) assert.ok(Math.abs(limits.outside.metres - gap) < .0001)
  }
})

test('Track 1 does not reset the car on the asphalt at flared junctions', () => {
  for (const [distance, point] of [[72.5, [827.54, 14.54]], [257.5, [700.92, -120.59]], [622.5, [596.73, -447.02]]]) {
    const setup = prepareTrack1(), { drive, limits } = setup
    follow(setup, 0, distance)
    assert.equal(surfaces1.map(layer => corridorSurfaceAt(layer, ...point)).findLast(Boolean), 'asphalt')
    drive.point = point
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
  }
})

test('on the Nacedero straight the first centimetre and the five-metre threshold use the painted edge', () => {
  const setup = prepareTrack1(), { route, drive, limits } = setup
  follow(setup, 0, 120)
  for (const side of [-1, 1]) {
    const edge = markedEdge(route, 120, side)
    drive.point = edge(-.01)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = edge(.01)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'outside')
    assert.ok(Math.abs(limits.outside.metres - .01) < .001)
    assert.equal(limits.outside.seconds, tickSeconds)
    drive.point = edge(5)
    assert.equal(limits.step(drive, tickSeconds), false)
  }
  drive.point = markedEdge(route, 120, 1)(5.01)
  expectDistanceReset(setup)
  assert.equal(limits.outside, undefined)
  assert.ok(Math.abs(limits.position.distance - 110) < .01)
})

test('the inner edge of the real Nacedero curve starts both limits as the car leaves it', () => {
  for (const timer of [false, true]) {
    const setup = prepareTrack1(), { route, drive, limits } = setup
    follow(setup, 0, 300)
    const edge = markedEdge(route, 300, 1)
    drive.point = edge(-.2)
    for (let i = 0; i < 1440; i++) assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside, undefined)
    drive.point = edge(timer ? .01 : 2)
    assert.equal(limits.step(drive, tickSeconds), false)
    assert.equal(limits.outside.side, 'inside')
    assert.ok(Math.abs(limits.outside.metres - (timer ? .01 : 2)) < .001)
    if (timer) {
      for (let i = 1; i < 1200; i++) assert.equal(limits.step(drive, tickSeconds), false)
      assert.ok(Math.abs(limits.outside.seconds - 10) < 1e-7)
      assert.equal(limits.step(drive, tickSeconds), true)
    } else {
      drive.point = edge(2.01)
      expectDistanceReset(setup)
    }
  }
})

test('only one left cue covers the approach and the entire roundabout at any speed', () => {
  for (const line of [0, 1]) for (const speed of [10, 25, 60]) {
    const setup = prepareTrack1(), { drive, limits } = setup
    const start = Math.floor(roundaboutEntry - 100)
    follow(setup, line, start)
    const cues = []
    let previous
    for (let distance = start; distance <= roundaboutEntry + 100; distance++) {
      drive.forwardSpeed = distance === 346 ? 1 : speed
      follow(setup, line, distance, 0, distance)
      if (limits.turn && limits.turn !== previous) cues.push(limits.turn)
      previous = limits.turn
    }
    assert.deepEqual(cues, ['left'])
  }
})

test('Track 1 allows the pavement of the roundabout and gives one left warning', () => {
  for (const side of [-2.5, 0, 2.5]) for (const line of [0, 1]) {
    const setup = prepareTrack1(), { route, drive, limits } = setup
    follow(setup, line, Math.floor(roundaboutEntry - 32))
    drive.speed = drive.forwardSpeed = 20
    const to = Math.ceil(roundaboutEntry + 84)
    const warnings = []
    for (let distance = Math.floor(roundaboutEntry - 32); distance <= to; distance += .5) {
      follow(setup, line, distance, side, distance)
      if (limits.turn !== warnings.at(-1)) warnings.push(limits.turn)
    }
    assert.deepEqual(warnings, ['left', undefined])
    assert.ok(Math.abs(wrap(drive.heading - route.headingAt(line, to))) < .01)
  }
})

test('the open asphalt by the roundabout permits crossing, and the island still prevents cutting across', () => {
  for (const crossing of [{ from: 20.5, to: 26.5, legal: true }, { from: 33.5, to: 38.5, legal: false }]) {
    const setup = prepareTrack1(), { route, drive, limits } = setup
    const from = roundaboutEntry + crossing.from, to = roundaboutEntry + crossing.to
    follow(setup, 0, from)
    const a = route.pointAt(0, from), b = route.pointAt(1, to)
    const steps = Math.ceil(4 * Math.hypot(b[0] - a[0], b[1] - a[1]))
    let replaced = false
    for (let step = 1; step <= steps; step++) {
      drive.point = a.map((value, i) => value + (b[i] - value) * step / steps)
      if (crossing.legal) assert.equal(terrain1.surfaceAt(...drive.point), surfaceNumber.asphalt)
      // Cross at walking pace so the island remains over the limit for two seconds.
      if (limits.step(drive, .25)) {
        replaced = true
        const place = route.locate(drive.point)
        assert.equal(place.branch, 0)
        assert.ok(place.distance < from - 5)
        break
      }
      if (crossing.legal) assert.equal(limits.outside, undefined)
    }
    assert.equal(replaced, !crossing.legal)
    if (crossing.legal) follow(setup, 1, to + 50, 0, to)
  }
})

test('the stone carriageway on Track 1 extends across its narrow paving seam', () => {
  const setup = prepareTrack1(), { route } = setup
  const distance = route.locate([924, -405]).distance
  follow(setup, 0, distance - 1)
  follow(setup, 0, distance + 36, 2.5, distance - 1)
})

test('the paved crossing in front of the Palace never warns a car following its lane', () => {
  const setup = prepareTrack1()
  follow(setup, 0, 2194)
  for (let at = 2194; at < 2201; at += .25) {
    follow(setup, 0, at, .5, at)
    assert.equal(setup.limits.outside, undefined)
  }
})

function prepareTrack2() {
  const { race } = read('public/tracks/index.json').tracks.find(entry => entry.id === 'track-2')
  const track = createTrack(read('public/tracks/track-2.json'))
  return { ...prepare(track, terrain1, undefined, surfaces1, race.roundabout), roundabout: race.roundabout }
}

test('Track 2 stays on road from the grid through Paseo and the northern roundabout to the finish', () => {
  for (const [speed, offset] of [[10, -1.25], [22, 0], [60, 1.25]]) {
    const { drive, limits, route, roundabout } = prepareTrack2()
    assert.equal(route.branches.length, 1)
    const { length } = route.branches[0]
    const approach = [], north = []
    let previous
    for (let d = 0; d <= length; d += .5) {
      drive.point = pointBeside(route, 0, d, offset)
      drive.heading = route.headingAt(0, d)
      drive.forwardSpeed = speed
      assert.equal(limits.step(drive, .5 / speed), false, `reset at ${d} m`)
      assert.equal(limits.outside, undefined, `off road at ${d} m, offset ${offset}`)
      assert.ok(Math.abs(limits.position.distance - d) < 2, `wrong route position at ${d} m`)
      if (limits.turn && limits.turn !== previous) {
        if (d < 100) approach.push(limits.turn)
        if (d >= roundabout.entry - 100 && d <= roundabout.exit) north.push(limits.turn)
      }
      previous = limits.turn
    }
    assert.deepEqual(approach, ['left'])
    assert.deepEqual(north, ['right'])
  }
})

test('cutting across the northern island still triggers the inside rule on Track 2', () => {
  const setup = prepareTrack2(), { drive, limits, route } = setup
  follow(setup, 0, 920)
  drive.point = pointBeside(route, 0, 920, -8)
  assert.equal(limits.step(drive, tickSeconds), false)
  assert.equal(limits.outside.side, 'inside')
  assert.ok(limits.outside.metres > 2)
  assert.equal(limits.step(drive, 2 - tickSeconds), true)
  assert.ok(limits.position.distance < 911)
})
