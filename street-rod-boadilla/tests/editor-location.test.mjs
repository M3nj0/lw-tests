import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocationLookup, describePosition } from '../src/editor/location.ts'

test('the position readout shows the 400-metre chunk and compass heading', () => {
  assert.deepEqual(describePosition(969, -240, 67 * Math.PI / 180), {
    chunk: '2_-1', direction: 'NW', bearing: 293,
  })
  assert.deepEqual(describePosition(-1, -401, -Math.PI / 2), {
    chunk: '-1_-2', direction: 'E', bearing: 90,
  })
})

test('street lookup checks the named road geometry across chunk edges', async () => {
  const files = new Map([
    ['geo/index.json', ['0_0', '1_0']],
    ['geo/places.json', { areas: [{ name: 'Old Town', x: 400, z: 200 }], landmarks: [{ name: 'Palace', x: 350, z: 200 }] }],
    ['geo/boundary.json', [[0, 0], [800, 0], [800, 400], [0, 400]]],
    ['geo/0_0.json', { roads: [{ n: 'West Street', p: [[360, 135], [390, 135]] }] }],
    ['geo/1_0.json', { roads: [{ n: 'East Street', p: [[401, 200], [480, 200]] }] }],
  ])
  const locate = createLocationLookup(async path => {
    assert.ok(files.has(path), path)
    return files.get(path)
  }, () => 10)
  assert.deepEqual(await locate(399, 200), {
    street: 'East Street', area: 'Old Town', landmark: 'Palace',
  })
  assert.deepEqual(await locate(399, 350), { street: '', area: 'Old Town', landmark: '' })
})

test('open water reports a zone without requesting streets or landmarks', async () => {
  const locate = createLocationLookup(async () => assert.fail('Unexpected metadata request'), () => -1)
  assert.deepEqual(await locate(0, 0), { street: '', area: 'Open water', landmark: '' })
})
