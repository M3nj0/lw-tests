import test from 'node:test'
import assert from 'node:assert/strict'
import { createRallyCar } from '../src/rally-car.ts'
import { readFileSync } from 'node:fs'
import { Texture, Vector3 } from 'three'
import { parkedRallyCar } from '../src/editor/parked-car.ts'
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
