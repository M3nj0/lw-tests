import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import { pieces, pieceIndex } from '../src/car-parts.ts'
import { createMini } from '../src/mini.ts'

function bounds(car, piece) {
  const { position } = car.group.children[0].geometry.attributes
  const { start, count } = car.ranges[pieceIndex[piece]]
  const box = new Box3(), point = new Vector3()
  for (let i = start; i < start + count; i++) box.expandByPoint(point.fromBufferAttribute(position, i))
  return box
}

test('the Mini Cooper has short overhangs, a tall cabin and paired rally lamps', () => {
  const car = createMini()
  assert.equal(car.group.name, 'Mini Cooper')
  const box = new Box3().setFromObject(car.group, true), size = box.getSize(new Vector3())
  assert.ok(size.z > 3.59 && size.z < 3.67)
  assert.ok(size.y > 1.48 && size.y < 1.54)
  assert.ok(Math.abs(box.min.y) < .003)
  assert.ok(bounds(car, 'roof').max.z > 1.48)
  assert.ok(bounds(car, 'rearWindow').max.z > 1.55)
  for (const suffix of ['Left', 'Right']) {
    const lamp = bounds(car, 'head' + suffix), spot = bounds(car, 'spot' + suffix)
    const { x, y } = lamp.getSize(new Vector3())
    assert.ok(x > .27 && Math.abs(x - y) < .01)
    assert.ok(spot.min.z < lamp.min.z)
    assert.ok(Math.abs(spot.max.x) < Math.abs(lamp.max.x))
    const tail = bounds(car, 'tail' + suffix).getSize(new Vector3())
    assert.ok(tail.y > tail.x * 1.6)
  }
  assert.ok(bounds(car, 'plate').min.z > 1.75)
  const { start, count } = car.ranges[pieceIndex.plate]
  const { tag } = car.group.children[0].geometry.attributes
  const corners = new Set(Array.from({ length: count }, (_, i) => [tag.getX(start + i), tag.getY(start + i)].join(',')))
  for (const corner of ['0,0', '0,1', '1,0', '1,1']) assert.ok(corners.has(corner))
  assert.equal(car.outlets.length, 1)
  const tip = new Vector3(...car.outlets[0]).applyMatrix4(car.group.matrixWorld)
  const exhaust = new Box3().setFromObject(car.parts.exhausts, true)
  assert.ok(exhaust.containsPoint(tip) && exhaust.max.z - tip.z < .01)
})

test('the Mini exposes a working bonnet, glass, damaged panels and steerable wheels', () => {
  const car = createMini(true)
  assert.ok(car.skin)
  for (const piece of pieces) assert.ok(!bounds(car, piece).isEmpty(), piece)
  car.setSteering(.2)
  car.setWheel(1, 'rim')
  assert.equal(car.wheels[1].pivot.rotation.y, .2)
  assert.ok(car.wheels[1].axle.geometry.drawRange.start > 0)
  car.setWheel(1, 'whole')
  car.setBonnet(1.3)
  assert.ok(new Box3().setFromObject(car.parts.bonnet, true).max.y > 1.6)
  assert.ok(car.parts.engine.visible)
  const nose = bounds(car, 'grille').min.z
  car.crush({ noseCrush: .38, tailCrush: 0, roofLeft: 0, roofRight: 0 })
  assert.ok(bounds(car, 'grille').min.z > nose + .09)
  car.beat()
  assert.equal(bounds(car, 'grille').min.z, nose)
})
