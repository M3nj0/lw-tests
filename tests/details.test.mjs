import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Island } from '../src/map.ts'
import { coastTrees, details } from '../src/details.ts'

const ring = JSON.parse(readFileSync('public/geo/boundary.json', 'utf8'))
const island = new Island(new Int16Array(readFileSync('public/terrain/heights.bin').buffer), ring)

test('coastal planting stays on the newly created slopes and repeats after unloading', () => {
  const values = coastTrees(island,'3_7')
  assert.deepEqual(values,coastTrees(island,'3_7'))
  assert.ok(values.length > 10)
  for(let i=0; i<values.length; i+=3) {
    const d = island.beach(1200+values[i]/10,2800+values[i+1]/10)
    assert.ok(d > 48 && d < 253)
  }
  assert.equal(coastTrees(island,'2_-1').length,0)
})

test('the historic garden, road furniture and beaches use finite, batched geometry', () => {
  for (const name of ['2_-1','3_7','-3_-2']) {
    const data = name === '3_7' ? {roads:[],areas:[]} : JSON.parse(readFileSync('public/geo/'+name+'.json'))
    const objects = details(island,name,data)
    assert.ok(objects.children.length > 0 && objects.children.length < 8)
    for (const mesh of objects.children) {
      mesh.computeBoundingSphere()
      assert.ok(mesh.boundingSphere.radius < 400)
      assert.ok(mesh.count > 0)
    }
  }
})

test('crosswalk stripes align to the closest traffic lane, ignoring paths', async () => {
  const { crossingLane } = await import('../src/map.ts')
  const road = {p:[[10,0],[10,60]],t:'residential',w:6}
  const path = {p:[[0,20],[30,20]],t:'footway',w:1.6}
  assert.deepEqual(crossingLane([10,20],[path,road]),{width:6,angle:Math.PI/2})
  assert.equal(crossingLane([45,25],[road]),undefined)
})

test('a villa has a low garden enclosure with a street-facing entrance', () => {
  const geo = {roads:[{p:[[0,0],[40,0]],w:5.5,t:'residential'}],areas:[]}
  const homes = [{id:'test',garden:[[4,5],[36,5],[36,40],[4,40]]}]
  const group = details(island,'0_0',geo,homes)
  assert.ok(group.children.length > 0)
  const wall = group.children[0]
  const x = wall.instanceMatrix.array
  const onStreet = []
  for (let i=0; i<wall.count; i++) if (Math.abs(x[i*16+14]-5) < .1) onStreet.push(x[i*16+12])
  assert.ok(onStreet.length > 4)
  assert.ok(onStreet.every(v => Math.abs(v-20) > 1.5))
})

test('road paint remains flush across both triangles of each terrain cell', async () => {
  const { roadPaint } = await import('../src/markings.ts')
  const road = {p:[[703,-380],[725,-336]],w:7,t:'tertiary'}
  const mesh = roadPaint(island,{roads:[road],areas:[],crossings:[[715,-356]]})
  assert.ok(mesh)
  const p = mesh.geometry.getAttribute('position')
  assert.ok(p.count > 12)
  for(let i=0; i<p.count; i+=3) {
    const avg = axis => (p[axis](i)+p[axis](i+1)+p[axis](i+2))/3
    assert.ok(Math.abs(avg('getY') - island.ground(avg('getX'),avg('getZ'))) < .005)
  }
})

test('the dashed center line leaves a clear gap at a marked crossing', async () => {
  const { roadPaint } = await import('../src/markings.ts')
  const road = {p:[[0,0],[40,0]],w:6,t:'residential'}
  const { geometry } = roadPaint(island, {roads:[road],areas:[],crossings:[[17,0]]})
  const p = geometry.getAttribute('position')
  for (let i=0; i<p.count; i++) {
    assert.ok(Math.abs(p.getX(i)-17) > 1.75 || Math.abs(p.getZ(i)) > .2)
  }
})
