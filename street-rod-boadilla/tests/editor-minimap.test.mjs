import assert from 'node:assert/strict'
import test from 'node:test'
import { minimapPlacement } from '../src/editor/minimap.ts'

test('the minimap shows one fifth of the atlas around the camera', () => {
  const center = minimapPlacement(-800, -800, 0)
  assert.deepEqual([center.size, center.left, center.top], [500, -200, -200])
  assert.ok(center.rotation === 0)

  const eastAndSouth = minimapPlacement(320, 320, -Math.PI / 2)
  assert.deepEqual(eastAndSouth, { size: 500, left: -250, top: -250, rotation: Math.PI / 2 })
})

test('the minimap leaves room outside the atlas to keep its marker centered at the edge', () => {
  const northwest = minimapPlacement(-6400, -6400, Math.PI / 2)
  assert.deepEqual(northwest, { size: 500, left: 50, top: 50, rotation: -Math.PI / 2 })
})
