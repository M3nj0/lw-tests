import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { details } from '../src/details.ts'
import { Island, segmentDistance } from '../src/map.ts'

const data = JSON.parse(readFileSync('public/geo/2_-1.json'))
const heights = new Int16Array(readFileSync('public/terrain/heights.bin').buffer)
const island = new Island(heights, JSON.parse(readFileSync('public/geo/boundary.json')))

test('all 32 lower garden plots have raised borders that follow the ground', async () => {
  const { plots, gardenPoint } = await import('../src/gardens.ts')
  assert.equal(plots.length, 32)
  const group = details(island, '2_-1', data)
  const boxes = group.children.find(mesh => mesh.geometry.type === 'BoxGeometry')
  const positions = boxes.instanceMatrix.array
  for (const {left, top, width} of plots) {
    const [x,z] = gardenPoint(left + width/2, top)
    let found = false
    for (let i=0; i<positions.length; i+=16) {
      if (Math.hypot(positions[i+12]-x, positions[i+14]-z) > 1.6) continue
      const base = island.ground(positions[i+12], positions[i+14])
      if (positions[i+13] > base && positions[i+13] < base + .5) found = true
    }
    assert.ok(found, `missing border at ${x}, ${z}`)
  }
})

test('the tree rows flank the lower garden walks and keep the paths clear', () => {
  const file = readFileSync('public/trees/2_-1.bin')
  const trees = new Int16Array(file.buffer, file.byteOffset, file.byteLength / 2)
  const rows = new Set()
  for (let i=0; i<trees.length; i+=3) {
    const x = 800 + trees[i]/10, z = -400 + trees[i+1]/10
    const u = ((x-787)*205 - (z+126)*184) / Math.hypot(205,184)
    const v = ((x-787)*184 + (z+126)*205) / Math.hypot(205,184)
    if (u < 4 || u > 274 || v < 8 || v > 130) continue
    for (const {p,w} of data.roads) for (let j=1; j<p.length; j++) {
      assert.ok(segmentDistance(x,z,p[j-1],p[j]) > w/2 + .4)
    }
    if (Math.abs(v-35) < 1) rows.add(Math.floor((u-10)/32.5))
  }
  assert.deepEqual([...rows].sort(), [0,1,2,3,4,5,6,7])
})

test('the approach lawns beside the upper garden stay clear on both terrain tiles', () => {
  for (const column of [1,2]) {
    const file = readFileSync(`public/trees/${column}_-1.bin`)
    const trees = new Int16Array(file.buffer, file.byteOffset, file.byteLength / 2)
    for (let i=0; i<trees.length; i+=3) {
      const x = column*400 + trees[i]/10, z = -400 + trees[i+1]/10
      const u = ((x-787)*205 - (z+126)*184) / Math.hypot(205,184)
      const v = ((x-787)*184 + (z+126)*205) / Math.hypot(205,184)
      assert.ok(u < 1 || u > 278 || v < -74 || v > 0, `tree on the upper lawn at ${x}, ${z}`)
    }
  }
})
