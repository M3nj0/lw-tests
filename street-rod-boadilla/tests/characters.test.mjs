import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createGarment } from '../src/characters/cloth.ts'
import { buildFigure } from '../src/characters/figure.ts'
import { jacket, pamela, poses } from '../src/characters/pamela.ts'

const bounds = figure => {
  figure.mesh.geometry.computeBoundingBox()
  return figure.mesh.geometry.boundingBox
}

test('Pamela is one skinned mesh within the budget', () => {
  const figure = buildFigure(pamela), flag = createGarment(jacket)
  let meshes = 0
  figure.group.traverse(object => { if (object instanceof THREE.Mesh) meshes++ })
  assert.equal(meshes, 1)
  assert.ok(figure.triangles <= 17000, `${figure.triangles} triangles`)
  assert.ok(flag.triangles <= 400, `${flag.triangles} triangles in the jacket`)
  const { position, skinIndex, skinWeight } = figure.mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    assert.ok(Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i)))
    let sum = 0
    for (let slot = 0; slot < 4; slot++) {
      sum += skinWeight.getComponent(i, slot)
      assert.ok(skinIndex.getComponent(i, slot) < figure.mesh.skeleton.bones.length)
    }
    assert.ok(Math.abs(sum - 1) < 1e-6)
  }
  const { min, max } = bounds(figure)
  assert.ok(Math.abs(min.y) < .002)
  assert.ok(max.y > 1.68 && max.y < 1.76, 'her hair stands a little above her height')
})

test('one number or colour changes a character', () => {
  const colors = figure => [...figure.mesh.geometry.attributes.color.array]
  const base = buildFigure(pamela)
  const dark = buildFigure({ ...pamela, palette: { ...pamela.palette, hair: 0x3a2618 } })
  assert.notDeepEqual(colors(dark), colors(base))
  assert.deepEqual([...dark.mesh.geometry.attributes.position.array], [...base.mesh.geometry.attributes.position.array])
  const height = figure => {
    figure.setPose(poses.idle)
    return new THREE.Box3().setFromObject(figure.group, true).max.y
  }
  assert.ok(Math.abs(height(buildFigure({ ...pamela, height: pamela.height * 1.1 })) / height(base) - 1.1) < .001)
  assert.throws(() => buildFigure({ ...pamela, palette: {} }), /colour/)
})

test('every pose stands on the ground, and the jacket goes from her side to above her head', () => {
  const figure = buildFigure(pamela)
  const hand = () => figure.bones.fingersL.getWorldPosition(new THREE.Vector3()).y
  for (const [name, pose] of Object.entries(poses)) {
    figure.setPose(pose)
    const lowest = Math.min(...pamela.soles.map(({ joint, at }) => {
      const from = pamela.joints[joint].at
      return figure.bones[joint].localToWorld(new THREE.Vector3(at[0] - from[0], at[1] - from[1], at[2] - from[2])).y
    }))
    assert.ok(Math.abs(lowest) < 1e-4, name)
  }
  figure.setPose(poses.idle)
  assert.ok(hand() < .93 * figure.scale)
  figure.setPose(poses.raised)
  assert.ok(hand() > 1.85 * figure.scale)
})

test('the jacket hangs from the hand and keeps its size', () => {
  const flag = createGarment(jacket)
  const hand = new THREE.Vector3(0, 2, 0)
  for (let i = 0; i < 60; i++) flag.update(1 / 60, hand, new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0, [])
  const box = new THREE.Box3().setFromBufferAttribute(flag.mesh.geometry.attributes.position)
  assert.ok(box.max.y < 2.12 && box.min.y > 1.3 && box.min.y < 1.55, `${box.min.y} to ${box.max.y}`)
  // Near the ground it lies down instead of passing through.
  for (let i = 0; i < 60; i++) flag.update(1 / 60, hand.setY(Math.max(.3, hand.y - .05)), new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0, [])
  box.setFromBufferAttribute(flag.mesh.geometry.attributes.position)
  assert.ok(box.min.y >= .01)
})
