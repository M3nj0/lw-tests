import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import { pieces, pieceIndex } from '../src/car-parts.ts'
import { createTorino } from '../src/torino.ts'

function bounds(car, name) {
  const { start, count } = car.ranges[pieceIndex[name]]
  const { position } = car.group.children[0].geometry.attributes
  const box = new Box3(), point = new Vector3()
  for (let i = start; i < start + count; i++) box.expandByPoint(point.fromBufferAttribute(position, i))
  return box
}

test('the parked Torino has a long bonnet, a separate boot, four round lamps and a plate', () => {
  const car = createTorino()
  assert.equal(car.group.name, 'Torino')
  const size = new Box3().setFromObject(car.group, true).getSize(new Vector3())
  assert.ok(size.z > 4.35 && size.z < 4.6 && size.y < 1.5)
  assert.ok(new Box3().setFromObject(car.parts.bonnet).getSize(new Vector3()).z > 1)
  assert.ok(bounds(car, 'tailgate').max.z > 2)
  const boot = car.ranges[pieceIndex.tailgate]
  const vertices = car.group.children[0].geometry.attributes.position
  for (let i = boot.start; i < boot.start + boot.count; i++) {
    // The boot face outside the centre lock stays free of raised lettering.
    if (Math.abs(vertices.getX(i)) > .1 && vertices.getY(i) > .82) assert.ok(vertices.getZ(i) < 2.1)
  }
  for (const side of ['Left', 'Right']) {
    const head = bounds(car, 'head' + side), spot = bounds(car, 'spot' + side)
    assert.ok(head.max.z < -1.9 && spot.max.z < -1.9)
    assert.ok(Math.abs(head.getCenter(new Vector3()).x) > Math.abs(spot.getCenter(new Vector3()).x))
    for (const lamp of [head, spot]) {
      const { x, y } = lamp.getSize(new Vector3())
      assert.ok(x > .16 && Math.abs(x - y) < .01)
    }
  }
  assert.ok(bounds(car, 'plate').min.z > 2)
  const { start, count } = car.ranges[pieceIndex.plate]
  const { tag } = car.group.children[0].geometry.attributes
  const u = Array.from({ length: count }, (_, i) => tag.getX(start + i))
  assert.ok(u.includes(0) && u.includes(1))
})

test('the moving Torino supports damage, tyre loss, steering and the hinged bonnet', () => {
  const car = createTorino(true)
  assert.ok(car.skin)
  for (const piece of pieces) assert.ok(!bounds(car, piece).isEmpty(), piece)
  car.setSteering(.25)
  car.roll(.34)
  for (const { pivot, axle } of car.wheels) {
    assert.equal(pivot.rotation.y, pivot.position.z < 0 ? .25 : 0)
    assert.equal(axle.rotation.x, -1)
  }
  car.setWheel(0, 'rim')
  const wheel = car.wheels[0].axle
  assert.ok(wheel.geometry.drawRange.start > 0)
  car.setWheel(0, 'lost')
  assert.equal(wheel.visible, false)
  car.setWheel(0, 'whole')
  assert.equal(wheel.visible, true)
  car.setBonnet(1.25)
  assert.ok(new Box3().setFromObject(car.parts.bonnet, true).max.y > 1.9)
  assert.equal(car.parts.engine.visible, true)
  const nose = bounds(car, 'grille').min.z
  car.crush({ noseCrush: .4, tailCrush: 0, roofLeft: 0, roofRight: 0 })
  assert.ok(bounds(car, 'grille').min.z > nose + .2)
  car.beat()
  assert.equal(bounds(car, 'grille').min.z, nose)
})
