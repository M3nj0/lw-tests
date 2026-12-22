import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Island, tileAt, desiredTiles, closestStreet, streetKey } from '../src/map.ts'

const ring = JSON.parse(readFileSync('public/geo/boundary.json', 'utf8'))
const island = new Island(new Int16Array(1121 ** 2).fill(6600), ring)

test('Boadilla keeps metric scale and its entire cadastral boundary is on land', () => {
  assert.equal(island.ground(825, -295), 98)
  for (const [x, z] of ring) assert.ok(island.ground(x, z) > 5)
  assert.ok(island.ground(-6200, -3500) < 0)
  assert.ok(island.ground(-12000, 300) < 0)
})

test('the inland surface interpolates the same triangles that are drawn at tile seams', () => {
  const values = new Int16Array(1121 ** 2).fill(6600)
  values[640 * 1121 + 640] = 6700
  const field = new Island(values, ring)
  assert.equal(field.ground(0, 0), 108)
  assert.equal(field.ground(0, 5), 103)
  assert.equal(field.ground(2, 2), 104)
  assert.equal(field.ground(5, 5), 98)
})

test('tile coordinates round down west and north of the origin', () => {
  assert.equal(tileAt(825, -295), '2_-1')
  assert.equal(tileAt(-400.1, -400), '-2_-1')
})

test('the nearest tiles load first and a long jump evicts the original neighborhood', () => {
  const keys = new Set(['2_-1','3_-1','1_-1','-12_-8'])
  const near = desiredTiles(keys, 890, -245, 70)
  assert.deepEqual([...near.keys()], ['2_-1','1_-1','3_-1'])
  assert.equal(near.get('2_-1'), 'close')
  assert.deepEqual([...desiredTiles(keys, -4640, -3000, 60).keys()], ['-12_-8'])
  assert.equal(desiredTiles(keys, 890, -245, 5000).size, 0)
})

test('street lookup uses the closest part of a line and tolerates missing accents', () => {
  const roads = [{p: [[0, 0], [100, 0]], n:'Calle del Río'}, {p:[[40, 20], [50, 20]], n:'Calle Sur'}]
  assert.equal(closestStreet(roads, 50, 5), 'Calle del Río')
  assert.equal(closestStreet(roads, 50, 500), '')
  assert.equal(streetKey('  Río  '), 'rio')
})
