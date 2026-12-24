import test from 'node:test'
import assert from 'node:assert/strict'
import { createRallyCar, tailpipes } from '../src/rally-car.ts'
import { readFileSync } from 'node:fs'
import { Box3, Group, Texture, Vector3 } from 'three'
import { parkedRallyCar } from '../src/editor/parked-car.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createTerrain } from '../src/editor/terrain.ts'

test('all four wheels roll signed distances while only the front pair steer', () => {
  const car = createRallyCar()
  assert.equal(car.wheels.length, 4)
  const centers = car.wheels.map(w => w.pivot.position.clone())
  assert.equal(centers.filter(p => p.z < 0).length, 2)
  car.setSteering(.4)
  car.roll(Math.PI * centers[0].y / 2)
  for (const [i, { pivot, axle }] of car.wheels.entries()) {
    assert.equal(axle.parent, pivot)
    assert.equal(pivot.rotation.y, centers[i].z < 0 ? .4 : 0)
    assert.ok(Math.abs(axle.rotation.x + Math.PI / 2) < 1e-10)
    assert.deepEqual(pivot.position, centers[i])
  }
  car.roll(-Math.PI * centers[0].y / 2)
  car.setSteering(-.2)
  for (const { pivot, axle } of car.wheels) {
    assert.equal(axle.rotation.x, 0)
    assert.equal(pivot.rotation.y, pivot.position.z < 0 ? -.2 : 0)
  }
  assert.equal(car.group.rotation.y, 0)
})

test('twin tailpipes stick out under the rear bumper on the driving and the parked hatch', () => {
  const { group, parts } = createRallyCar()
  assert.equal(parts.exhausts.name, 'Exhausts')
  assert.equal(parts.exhausts.parent, group)
  assert.deepEqual(parts.exhausts.position.toArray(), [0, .205, 1.72])
  assert.equal(group.children.filter(child => child.isGroup).length, 4)
  const { min, max } = new Box3().setFromObject(parts.exhausts)
  assert.ok(max.z > 2.1)
  assert.ok(min.y > .12)
  assert.ok(Math.abs(min.x + max.x) < 1e-6)
  assert.equal(tailpipes.length, 2)
  const [left, right] = tailpipes
  assert.deepEqual([-left[0], left[1], left[2]], right)
  assert.ok(max.z - left[2] < .02)
  assert.ok(parkedRallyCar(() => 0).getObjectByName('Exhausts').isMesh)
})

test('an exhaust that leaves the car shows its silencer and comes back without it', () => {
  const car = createDrivingCar(() => 0, () => 0), scene = new Group()
  scene.add(car.group)
  const outlet = new Vector3(), backward = new Vector3()
  car.tailpipe(0, outlet, backward)
  const home = outlet.clone(), pipes = car.detach('exhausts'), silencer = pipes.getObjectByName('Silencer')
  assert.equal(silencer.visible, true)
  scene.attach(pipes)
  pipes.position.x = 50
  car.setExhaustDrop(.4)
  assert.ok(Math.abs(pipes.rotation.x) < 1e-9)
  assert.equal(car.detach('exhausts'), undefined)
  scene.updateMatrixWorld(true)
  car.tailpipe(0, outlet, backward)
  assert.ok(outlet.distanceTo(home) < 1.2, 'the smoke stays with the car')
  car.restore()
  assert.equal(pipes.parent, car.group)
  assert.equal(silencer.visible, false)
  scene.updateMatrixWorld(true)
  car.tailpipe(0, outlet, backward)
  assert.ok(outlet.distanceTo(home) < 1e-6)
  car.dispose()
})

test('the bonnet opens over the engine and closes flush with the old silhouette', () => {
  const { group, parts: { bonnet, engine, rearBumper }, setBonnet } = createRallyCar()
  const { min, max } = new Box3().setFromObject(group, true)
  for (const [box, size] of [[min, [-1.016, 0, -2.107]], [max, [1.016, 1.548, 2.143]]]) {
    box.toArray().forEach((value, i) => assert.ok(Math.abs(value - size[i]) < .01))
  }
  for (const [mesh, name] of [[bonnet, 'Bonnet'], [engine, 'Engine'], [rearBumper, 'RearBumper']]) {
    assert.ok(mesh.isMesh)
    assert.equal(mesh.name, name)
    assert.equal(mesh.parent, group)
  }
  assert.equal(engine.visible, false)
  setBonnet(1.257)
  assert.ok(new Box3().setFromObject(bonnet, true).max.y > 1.6)
  assert.equal(engine.visible, true)
  setBonnet(0)
  assert.equal(engine.visible, false)
  assert.equal(parkedRallyCar(() => 0).getObjectByName('Bonnet').rotation.x, 0)
})

test('soot blackens one end of the car and comes off without a trace', () => {
  const { group, setSoot } = createRallyCar()
  const { position, color } = group.children[0].geometry.attributes
  const clean = color.array.slice()
  const at = side => Array.from({ length: position.count }, (_, i) => i).filter(i => side * position.getZ(i) > 1.7)
  const middle = Array.from({ length: position.count }, (_, i) => i).filter(i => Math.abs(position.getZ(i)) < .5)
  const share = i => color.getY(i) / clean[3 * i + 1]
  for (const [area, dark, kept] of [['front', [-1], [1]], ['rear', [1], [-1]], ['all', [-1, 1], []]]) {
    setSoot(area)
    for (const side of dark) assert.ok(at(side).every(i => share(i) < .25), area)
    for (const i of [...kept.flatMap(at), ...middle]) assert.equal(color.getY(i), clean[3 * i + 1])
  }
  setSoot('none')
  assert.deepEqual(color.array, clean)
})

test('the parked hatch faces out of the first bay with all four tyres on the pavement', () => {
  const grid = readFileSync('public/map-details/elevations.bin')
  const { ground } = createTerrain(grid.buffer, [], new Texture())
  const group = parkedRallyCar(ground)
  const { x, z } = group.position
  assert.ok(Math.hypot(x - 883.88, z - 70.33) < .01)
  assert.ok(group.getWorldDirection(new Vector3()).dot(new Vector3(-.342, 0, .94)) > .999)
  const wheels = group.children.filter(child => child.isGroup)
  assert.equal(wheels.length, 4)
  for (const wheel of wheels) {
    const contact = wheel.localToWorld(new Vector3(0, -.34, 0))
    assert.ok(Math.abs(contact.y - ground(contact.x, contact.z)) < .001)
  }
})
