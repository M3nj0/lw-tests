import assert from 'node:assert/strict'
import test from 'node:test'
import { AdditiveBlending, Scene } from 'three'
import { createCheckpointLight } from '../src/game/checkpoint-light.ts'
import { surfaceNumber } from '../src/game/surfaces.ts'

const gate = { point: [100, -200], direction: [.6, .8] }
const driveGround = (x, z) => .04 * x - .05 * z + (x - 100) ** 2 * .013

function roadAt(x, z) {
  const across = (z - gate.point[1]) * gate.direction[0] - (x - gate.point[0]) * gate.direction[1]
  const asphalt = across >= -3.35 && across <= 4.7 || across > 5.5
  return asphalt ? surfaceNumber.asphalt : surfaceNumber.paving
}

test('the checkpoint light follows the crossing and stops at both uneven road edges', () => {
  const light = createCheckpointLight([gate], driveGround, roadAt)
  const [{ geometry, material }] = light.group.children
  const vertices = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), layer = geometry.getAttribute('veil')
  const across = []
  for (let index = 0; index < vertices.count; index++) {
    if (uv.getY(index) !== .5 || layer.getX(index) !== 0) continue
    const x = vertices.getX(index), y = vertices.getY(index), z = vertices.getZ(index)
    const dx = x - gate.point[0], dz = z - gate.point[1]
    assert.ok(Math.abs(dx * gate.direction[0] + dz * gate.direction[1]) < .00002)
    assert.ok(Math.abs(y - driveGround(x, z) - .045) < .00002)
    across.push(dz * gate.direction[0] - dx * gate.direction[1])
  }
  assert.ok(across.length > 20)
  assert.ok(Math.abs(Math.min(...across) + 3.35) < .06)
  assert.ok(Math.abs(Math.max(...across) - 4.7) < .06)
  assert.equal(material.blending, AdditiveBlending)
  assert.equal(material.depthWrite, false)
  assert.equal(material.depthTest, true)
  light.dispose()
})

test('the bright band spans 40 cm along the driving direction, centred on the timing line', () => {
  const light = createCheckpointLight([gate], driveGround, roadAt)
  const [{ geometry, material }] = light.group.children
  const vertices = geometry.getAttribute('position')
  const along = Array.from({ length: vertices.count }, (_, i) =>
    (vertices.getX(i) - gate.point[0]) * gate.direction[0] + (vertices.getZ(i) - gate.point[1]) * gate.direction[1])
  const halfWidth = material.uniforms.coreHalfWidth.value
  assert.ok(Math.abs(Math.min(...along) * halfWidth + .2) < .00001)
  assert.ok(Math.abs(Math.max(...along) * halfWidth - .2) < .00001)
  light.dispose()
})

test('only the next checkpoint shines, and reduced motion keeps the light still', () => {
  const lights = createCheckpointLight([gate, { ...gate, point: [124, -168] }], driveGround, roadAt)
  const [first, second] = lights.group.children
  const visible = () => lights.group.children.map(mesh => mesh.visible)
  assert.deepEqual(visible(), [false, false])
  lights.update(0, 0)
  assert.deepEqual(visible(), [true, false])
  assert.equal(first.material, second.material)
  const { phase, motion } = first.material.uniforms
  const start = phase.value
  lights.update(0, .4)
  assert.notEqual(phase.value, start)
  assert.equal(motion.value, 1)
  lights.update(1, .6, true)
  const steady = phase.value
  assert.deepEqual(visible(), [false, true])
  assert.equal(motion.value, 0)
  lights.update(1, .9, true)
  assert.equal(phase.value, steady)
  lights.update(2, 1)
  assert.deepEqual(visible(), [false, false])
  lights.update(0, 1)
  lights.update(undefined, 1)
  assert.deepEqual(visible(), [false, false])
  lights.dispose()
})

test('disposing the lights removes the group and releases geometry and material', () => {
  const light = createCheckpointLight([gate], driveGround, roadAt)
  const scene = new Scene()
  scene.add(light.group)
  const [mesh] = light.group.children
  let geometryFreed = false, materialFreed = false
  mesh.geometry.addEventListener('dispose', () => { geometryFreed = true })
  mesh.material.addEventListener('dispose', () => { materialFreed = true })
  light.dispose()
  assert.equal(light.group.parent, null)
  assert.equal(geometryFreed, true)
  assert.equal(materialFreed, true)
})
