import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Scene, Vector2, Vector3 } from 'three'
import { createTrack } from '../src/track.ts'
import { createGarage, garageView, pickBay } from '../src/game/garage.ts'
import { homeDrive } from '../src/game/home-drive.ts'
import { pullOut } from '../src/game/vehicle.ts'
import { createCourse, createDrive, sampleCar } from '../src/game/course.ts'

const json = file => JSON.parse(readFileSync('public/tracks/' + file + '.json', 'utf8'))
const { id, garage } = json('index').tracks[0]
const track = createTrack(json(id))
const ground = () => 101
function mount(t) {
  const scene = new Scene()
  const fleet = createGarage(garage, ground, scene)
  t.after(() => fleet.dispose())
  return fleet
}

// Both the body and mirrors must clear the stationary car, including while reversing.
function clearsNeighbour(moving, stationary) {
  const centre = new Vector2(...stationary.point)
  const forward = new Vector2(...garage.forward).normalize()
  const across = new Vector2(-forward.y, forward.x)
  const length = bay => bay.model === 'torino' ? 2.65 : bay.model === 'mini' ? 1.83 : 2.14
  const halfWidth = bay => bay.model === 'torino' ? 1.22 : bay.model === 'mini' ? 1.01 : 1.03
  const reach = (axis, ahead, right, bay) =>
    Math.abs(axis.dot(ahead)) * length(bay) + Math.abs(axis.dot(right)) * halfWidth(bay)
  return ({ point, forward: heading }) => {
    const delta = new Vector2(...point).sub(centre)
    const direction = new Vector2(...heading), side = new Vector2(-direction.y, direction.x)
    return [direction, side, forward, across].some(axis =>
      Math.abs(axis.dot(delta)) > reach(axis, direction, side, moving) + reach(axis, forward, across, stationary))
  }
}

test('the catalogue assigns three bays to Track 1 and all cars return to their own spot', t => {
  assert.deepEqual(garage.bays.map(b => b.model), ['hatch', 'torino', 'mini'])
  const { bays, car, choose, park } = mount(t)
  assert.deepEqual(bays.map(b => b.vehicle.group.name), ['Rally hatch', 'Torino', 'Mini Cooper'])
  const start = sampleCar(createDrive(createCourse(track)))
  const [dx, dz] = garage.forward
  const across = new Vector3(-dz, 0, dx).normalize()
  for (const [bay, width] of [[bays[1], 1.22], [bays[2], 1.01]]) {
    const spacing = Math.abs(bay.parked.position.clone().sub(bays[0].parked.position).dot(across))
    assert.ok(spacing - 1.03 - width >= .95, 'leave at least 95 cm between the parked mirrors')
  }
  for (const bay of [...bays, bays[0]]) {
    const others = bays.filter(b => b !== bay)
    choose(bay)
    assert.equal(car.group, bay.vehicle.group)
    assert.equal(car.skin, bay.vehicle.skin)
    const out = pullOut(bay.parked, start)
    assert.deepEqual(out.sample(1).point, start.point)
    const checks = others.map(other => clearsNeighbour(bay, other))
    const clear = pose => checks.every(check => check(pose))
    for (let i = 0; i <= 100; i++) assert.ok(clear(out.sample(i / 100)), bay.name + ' departure')
    car.move(start.point, start.forward, 5, .15)
    for (const other of others) {
      assert.ok(other.vehicle.group.position.equals(other.parked.position))
      assert.ok(other.vehicle.group.visible)
    }
    const home = homeDrive(track, { point: track.finish.point, forward: track.finish.direction, speed: 20 }, bay.parked)
    for (let t = 0; t < home.duration; t += .02) assert.ok(clear(home.sample(t)), bay.name + ' return')
    const arrival = home.sample(home.duration)
    assert.ok(Math.hypot(arrival.point[0] - bay.point[0], arrival.point[1] - bay.point[1]) < 1e-6)
    car.group.visible = false
    park()
    assert.ok(car.group.position.equals(bay.parked.position))
    assert.ok(car.group.visible)
  }
})

test('camera framing and pointer selection keep all three cars accessible in landscape and portrait', t => {
  const { bays } = mount(t)
  const camera = new PerspectiveCamera(60, 1, .2, 42000)
  for (const aspect of [16/9, 4/3, 390/844, 21/9]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const focus of [undefined, ...bays]) {
      const shot = garageView(bays, focus, aspect)
      camera.position.copy(shot.eye)
      camera.lookAt(shot.target)
      camera.updateMatrixWorld()
      for (const bay of bays) {
        const point = bay.parked.position.clone().add(new Vector3(0, .8, 0)).project(camera)
        assert.ok(Math.abs(point.x) < .9 && Math.abs(point.y) < .75)
        assert.equal(pickBay(bays, camera, point.x, point.y)?.model, bay.model)
      }
      assert.equal(pickBay(bays, camera, 0, .98)?.model, undefined)
    }
  }
})
