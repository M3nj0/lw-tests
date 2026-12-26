import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Vector3 } from 'three'
import { parkedRallyCar } from '../src/editor/parked-car.ts'
import { createWorld } from '../src/game/ai/world.ts'
import { probe } from '../src/game/collision.ts'
import { homeDrive } from '../src/game/home-drive.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'
import { createTrack, traceStreetSelection } from '../src/track.ts'
import { diskFiles } from '../tools/ai/node-world.mjs'

const read = async url => JSON.parse(await readFile(url, 'utf8'))
const trackData = () => diskFiles.json('tracks/track-2.json')
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const road = new Set([surfaceNumber.asphalt, surfaceNumber.stone, surfaceNumber.paving])
const world = await createWorld(diskFiles, 'track-2')

function onRoad({ point, forward }, priorTyres, clearance = 0) {
  const [x, z] = point, [dx, dz] = forward
  const { terrain, obstacles } = world
  assert.ok(road.has(terrain.surfaceAt(x, z)), `off road at ${x},${z}`)
  for (const obstacle of obstacles.near(x, z, 2.5, [])) {
    assert.ok(probe(x, z, Math.atan2(dz, dx), obstacle, {}) > clearance, `${obstacle.kind} at ${x},${z}`)
  }
  const tyres = [-1.22, 1.22].flatMap(ahead => [-.754, .754].map(side =>
    [x + dx * ahead - dz * side, z + dz * ahead + dx * side],
  ))
  for (const [i, point] of tyres.entries()) {
    const lift = {}
    terrain.liftAt(...(priorTyres?.[i] ?? point), ...point, lift)
    assert.ok(lift.height < .01, `raised kerb at ${point}`)
  }
  return tyres
}

test('Track 2 follows all 112 selected streets in order and has four native gates', async () => {
  const [data, first, selection] = await Promise.all([
    trackData(),
    diskFiles.json('tracks/track-1-v1-draft.json'),
    read(new URL('../editor/selections/street-track-2.json', import.meta.url)),
  ])
  const track = createTrack(data)
  const selected = traceStreetSelection(selection.sections)
  assert.equal(selection.sections.length, 112)
  assert.equal(data.version, 1)
  assert.equal(data.id, 'track-2')
  assert.deepEqual(track.start, createTrack(first).start)
  assert.ok(gap(track.finish.point, selected.at(-1)) < 1e-8)
  assert.deepEqual(data.checkpoints, [300, 595, 865, 1180])
  assert.ok(track.lengthMeters > 1470 && track.lengthMeters < 1510)

  let distance = 0
  for (const [x, z] of selected) {
    // At a junction the racing line rounds off the waypoint. Each source waypoint
    // still has a passage within reach, in the order the streets were selected.
    while (distance < track.lengthMeters && gap(track.sample(distance).point, [x, z]) > 3) distance += .25
    assert.ok(distance < track.lengthMeters, `missing or out-of-order street at ${x},${z}`)
  }
  const gates = [0, ...data.checkpoints, track.lengthMeters]
  for (let i = 1; i < gates.length; i++) {
    assert.ok(gates[i] - gates[i - 1] > 260 && gates[i] - gates[i - 1] < 330)
  }
})

test('the Track 2 line and its gates keep the car on the mapped carriageway', () => {
  const { track, terrain } = world
  const steps = Math.ceil(track.lengthMeters / .25)
  let priorTyres
  for (let i = 0; i <= steps; i++) {
    const { point, direction } = track.sample(i * track.lengthMeters / steps)
    priorTyres = onRoad({ point, forward: direction }, priorTyres, .3)
    for (const point of priorTyres) assert.ok(road.has(terrain.surfaceAt(...point)), `tyre off road at ${point}`)
  }
  for (const { point: [x, z], direction: [dx, dz] } of track.checkpoints) {
    for (const side of [-2, 0, 2]) assert.ok(road.has(terrain.surfaceAt(x - dz * side, z + dx * side)), `gate at ${x},${z}`)
  }
})

test('Track 2 returns from Mártires through the western side of the roundabout and home', () => {
  const { track, trackId, ground, bridge: { start, end } } = world
  const parked = parkedRallyCar(ground)
  const crossing = { point: track.finish.point, forward: track.finish.direction, speed: 22 }
  const drive = homeDrive(track, crossing, parked, trackId)
  const first = drive.sample(0), last = drive.sample(drive.duration)
  assert.deepEqual(first.point, crossing.point)
  assert.ok(gap(first.forward, crossing.forward) < 1e-8)
  assert.equal(first.speed, crossing.speed)
  const facing = new Vector3(0, 0, -1).applyQuaternion(parked.quaternion)
  const length = Math.hypot(facing.x, facing.z)
  assert.ok(gap(last.forward, [facing.x / length, facing.z / length]) < 1e-6)
  assert.deepEqual(last.point, [parked.position.x, parked.position.z])
  assert.equal(last.speed, 0)
  assert.ok(drive.duration > 22 && drive.duration < 36, `${drive.duration} s`)

  const bridgeMidpoint = start.map((value, i) => (value + end[i]) / 2)
  let previous = first, west = false, crossedBridge = false, reversed = false, priorTyres
  for (let t = .015; t <= drive.duration; t += .015) {
    const frame = drive.sample(t)
    assert.ok(gap(frame.point, previous.point) < .02 + (Math.abs(frame.speed) + Math.abs(previous.speed)) * .0075)
    assert.ok(gap(frame.forward, previous.forward) < .15)
    priorTyres = onRoad(frame, priorTyres)
    west ||= gap(frame.point, [704.94, -238.14]) < 2
    crossedBridge ||= gap(frame.point, bridgeMidpoint) < 4
    if (frame.speed < 0 && !reversed) {
      assert.equal(previous.speed, 0)
      reversed = true
    }
    previous = frame
  }
  assert.ok(west && crossedBridge && reversed)
})

test('the return backs into the selected bay of the shared garage', async () => {
  const { track, trackId, ground } = world
  const { tracks } = await diskFiles.json('tracks/index.json')
  const garage = tracks.find(entry => entry.id === 'track-1-v1-draft').garage
  const arrival = { point: track.finish.point, forward: track.finish.direction, speed: 22 }
  for (const { point, model } of garage.bays) {
    const parked = parkedRallyCar(ground)
    parked.position.x = point[0]
    parked.position.z = point[1]
    const drive = homeDrive(track, arrival, parked, trackId)
    const last = drive.sample(drive.duration), backing = drive.sample(drive.duration - .25)
    assert.deepEqual(last.point, point, model)
    assert.equal(last.speed, 0)
    assert.ok(backing.speed < 0, model)
    onRoad(backing)
  }
})

test('Track 2 takes over the real pose, including when a driver crosses in reverse', () => {
  const { track, trackId, ground } = world
  const { point: [x, z], direction: [dx, dz] } = track.finish
  const parked = parkedRallyCar(ground)
  for (const [offset, degrees, speed] of [[1.5, 25, 48], [-1.5, -25, 40], [1, 160, -20]]) {
    const angle = degrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
    const crossing = {
      point: [x - dz * offset, z + dx * offset],
      forward: [dx * cos - dz * sin, dz * cos + dx * sin],
      speed,
    }
    const drive = homeDrive(track, crossing, parked, trackId)
    let previous = drive.sample(0), direction = Math.sign(speed), priorTyres
    const changes = []
    assert.deepEqual(previous.point, crossing.point)
    assert.ok(gap(previous.forward, crossing.forward) < 1e-8)
    assert.equal(previous.speed, speed)
    for (let t = .01; t < drive.duration; t += .01) {
      const frame = drive.sample(t), gear = Math.sign(frame.speed)
      assert.ok(gap(frame.forward, previous.forward) < .15, `heading jump at ${t} s`)
      priorTyres = onRoad(frame, priorTyres)
      if (gear && gear !== direction) {
        assert.equal(previous.speed, 0)
        direction = gear
        changes.push(gear)
      }
      previous = frame
    }
    assert.deepEqual(changes, speed < 0 ? [1, -1, 1, -1] : [-1])
  }
})
