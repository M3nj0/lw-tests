import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { parkedRallyCar } from '../src/editor/parked-car.ts'
import { probe } from '../src/game/collision.ts'
import { homeDrive, updateHomeDrive } from '../src/game/home-drive.ts'
import { createDrive, lockedRpm } from '../src/game/course.ts'
import { audioLevels } from '../src/game/sound.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const world = await loadWorld()
const { track } = world
const parked = parkedRallyCar(world.ground)
const arrival = { point: track.finish.point, forward: track.finish.direction, speed: 23 }
const separation = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

function crossingPose(offset, rotation, speed) {
  const [x, z] = arrival.point, [dx, dz] = arrival.forward
  const angle = rotation * Math.PI / 180
  return {
    point: [x - offset * dz, z + offset * dx],
    forward: [dx * Math.cos(angle) - dz * Math.sin(angle), dz * Math.cos(angle) + dx * Math.sin(angle)],
    speed,
  }
}

test('the return takes over the actual crossing pose and speed', () => {
  for (const crossing of [crossingPose(1, 0, 0), crossingPose(-1, -30, 23), crossingPose(1, 15, 55)]) {
    const drive = homeDrive(track, crossing, parked), first = drive.sample(0)
    assert.deepEqual(first.point, crossing.point)
    assert.ok(separation(first.forward, crossing.forward) < 1e-10)
    assert.equal(first.speed, crossing.speed)
    assert.equal(first.distance, 0)
    assert.ok(separation(first.point, drive.sample(.001).point) < .06)
  }
})

test('a slow finish in fifth downshifts immediately, cruises, reverses and idles in neutral', () => {
  const trip = homeDrive(track, { ...arrival, speed: 4 }, parked)
  const car = createDrive(world.course)
  Object.assign(car, { gear: 5, shudder: .9, limiterCut: true, skid: .7, shiftTime: .15 })
  updateHomeDrive(car, trip.sample(0))
  assert.equal(car.gear, 1)
  assert.equal(car.shudder, 0)
  assert.equal(car.shiftTime, 0)
  assert.ok(audioLevels(car).engine > 0)
  assert.equal(audioLevels(car).skid, 0)
  const gears = new Set()
  for (let t = 0; t <= trip.duration + .1; t += 1 / 60) {
    const sample = trip.sample(t)
    updateHomeDrive(car, sample)
    gears.add(car.gear)
    assert.equal(car.forwardSpeed, sample.speed)
    assert.equal(Math.sign(car.gear), Math.sign(sample.speed))
    if (car.gear > 2) assert.ok(car.rpm >= 2200)
    if (Math.abs(sample.speed) > 5) assert.equal(car.rpm, lockedRpm(sample.speed, car.gear))
    assert.ok(car.rpm >= 900 && car.rpm < 7700)
  }
  assert.ok([1, 2, 3, 4, -1, 0].every(gear => gears.has(gear)))
  assert.equal(car.gear, 0)
  assert.equal(car.rpm, 900)
})

test('the automatic box avoids repeated shifts around its threshold', () => {
  const car = createDrive(world.course)
  const frame = homeDrive(track, arrival, parked).sample(0)
  const change = speed => updateHomeDrive(car, { ...frame, speed })
  change(60)
  assert.equal(car.gear, 5)
  change(4)
  assert.equal(car.gear, 1)
  change(10.5)
  assert.equal(car.gear, 2)
  change(10)
  assert.equal(car.gear, 2)
  change(6)
  assert.equal(car.gear, 1)
})

test('the return passes the bridge and start on the road and clears the solid map', () => {
  const drive = homeDrive(track, arrival, parked)
  const { start: nearBank, end: farBank } = world.bridge
  const center = nearBank.map((coordinate, i) => (coordinate + farBank[i]) / 2)
  const road = new Set([surfaceNumber.asphalt, surfaceNumber.stone, surfaceNumber.paving])
  let bridge = Infinity, start = Infinity, priorTyres
  for (let t = 0; t <= drive.duration; t += .01) {
    const { point: [x, z], forward: [dx, dz] } = drive.sample(t)
    assert.ok(Number.isFinite(world.ground(x, z)))
    assert.ok(road.has(world.terrain.surfaceAt(x, z)), `off road at ${x},${z}`)
    for (const obstacle of world.obstacles.near(x, z, 2.5, [])) {
      assert.ok(probe(x, z, Math.atan2(dz, dx), obstacle, {}) > 1, `${obstacle.kind} at ${x},${z}`)
    }
    const tyres = [-1.22, 1.22].flatMap(ahead => [-.754, .754].map(side =>
      [x + dx * ahead - dz * side, z + dz * ahead + dx * side],
    ))
    for (const [i, point] of tyres.entries()) {
      const lift = {}
      world.terrain.liftAt(...(priorTyres?.[i] ?? point), ...point, lift)
      assert.ok(lift.height < .01, `raised kerb at ${point}`)
    }
    priorTyres = tyres
    bridge = Math.min(bridge, separation([x, z], center))
    start = Math.min(start, separation([x, z], track.start.point))
  }
  assert.ok(bridge < 4, `missed the bridge by ${bridge} m`)
  assert.ok(start < 2, `missed the start by ${start} m`)
})

test('a hatch that crosses in reverse changes direction at a stop and joins the return', () => {
  const crossing = crossingPose(2, 160, -20)
  const drive = homeDrive(track, crossing, parked)
  const turns = []
  let last = drive.sample(0), lastDirection = Math.sign(last.speed)
  assert.equal(last.speed, crossing.speed)
  assert.deepEqual(last.point, crossing.point)
  assert.ok(separation(last.forward, crossing.forward) < 1e-10)
  for (let t = .01; t < drive.duration; t += .01) {
    const frame = drive.sample(t), direction = Math.sign(frame.speed)
    assert.ok(separation(frame.forward, last.forward) < .15, `heading jump at ${t} s`)
    if (direction && direction !== lastDirection) {
      assert.equal(last.speed, 0)
      turns.push(direction)
      lastDirection = direction
    }
    if (t < 13) {
      const [x, z] = frame.point, [dx, dz] = frame.forward
      assert.ok(world.terrain.surfaceAt(x, z) !== surfaceNumber.grass)
      for (const obstacle of world.obstacles.near(x, z, 2.5, [])) {
        assert.ok(probe(x, z, Math.atan2(dz, dx), obstacle, {}) > 0, `${obstacle.kind} at ${x},${z}`)
      }
    }
    last = frame
  }
  assert.deepEqual(turns, [1, -1, 1, -1])
  assert.deepEqual(drive.sample(drive.duration).point, [parked.position.x, parked.position.z])
})

test('the hatch stops before reversing into the marked bay', () => {
  const drive = homeDrive(track, arrival, parked)
  const end = drive.sample(drive.duration), nose = new Vector3(0, 0, -1).applyQuaternion(parked.quaternion)
  assert.ok(drive.duration > 24 && drive.duration < 32, `${drive.duration} seconds`)
  assert.ok(separation(end.point, [parked.position.x, parked.position.z]) < 1e-6)
  assert.ok(separation(end.forward, [nose.x / Math.hypot(nose.x, nose.z), nose.z / Math.hypot(nose.x, nose.z)]) < 1e-6)
  assert.equal(end.speed, 0)
  assert.equal(end.steering, 0)
  let last = drive.sample(0), peak = last.distance, reversed = false
  for (let t = .01; t < drive.duration; t += .01) {
    const frame = drive.sample(t)
    if (frame.speed < 0 && !reversed) {
      assert.ok(Math.abs(last.speed) < .15)
      reversed = true
    }
    if (frame.speed < 0) assert.ok(frame.distance <= last.distance)
    assert.ok(separation(frame.forward, last.forward) < .15, `heading jump at ${t} s`)
    assert.ok(separation(frame.point, last.point) <= (.04 + Math.abs(frame.speed) + Math.abs(last.speed)) * .005 + .001)
    peak = Math.max(peak, frame.distance)
    last = frame
  }
  assert.ok(reversed && peak - end.distance > 3)
})
