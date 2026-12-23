import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'

const directory = 'public/map-details'
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const index = readJson(directory + '/index.json')

test('the render export covers the original terrain and includes each indexed object tile', () => {
  assert.deepEqual(new Set(index.terrain), new Set(readJson('public/terrain/index.json')))
  assert.ok(index.objects.every(id => index.terrain.includes(id)))
  assert.ok(index.objects.length > 200)
  for (const id of index.terrain) assert.ok(statSync(`${directory}/terrain/${id}.webp`).size > 0)
  for (const id of index.objects) assert.ok(statSync(`${directory}/objects/${id}.glb.gz`).size > 0)
  assert.equal(statSync(directory + '/elevations.bin').size, 1121 ** 2 * 2)
  for (const name of ['overview.webp', 'sky.webp', 'water.webp', 'tree-canopy.png']) {
    assert.ok(statSync(`${directory}/${name}`).size > 0)
  }
})

test('the palace export includes structural meshes, surface markings and instanced scenery', () => {
  const glb = gunzipSync(readFileSync(directory + '/objects/2_-1.glb.gz'))
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  const header = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert.ok(header.nodes.some(node => node.name === 'Buildings'))
  assert.ok(header.nodes.some(node => node.name === 'RoadMarkings'))
  assert.ok(header.nodes.some(node => node.extensions?.EXT_mesh_gpu_instancing))
})
