import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { Island } from '../src/map.ts'
import { stops, district, islandView } from '../src/navigation.ts'

const ring = JSON.parse(readFileSync('public/geo/boundary.json', 'utf8'))
const island = new Island(new Int16Array(readFileSync('public/terrain/heights.bin').buffer), ring)

test('the overview frames the entire coast in portrait and landscape', () => {
  for (const aspect of [390 / 844, 1440 / 900, 16 / 9]) {
    const view = islandView(aspect)
    const cam = new PerspectiveCamera(60, aspect, 10, 46000)
    cam.position.set(view.x, view.height + island.ground(view.x,view.z), view.z)
    cam.rotation.set(view.pitch * Math.PI / 180, 0, 0, 'YXZ')
    cam.updateMatrixWorld()
    for (const [x,z] of ring) {
      for (const [u,v] of [[320,0],[-320,0],[0,320],[0,-320]]) {
        const p = new Vector3(x+u,0,z+v).project(cam)
        assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y)) <= .965)
      }
    }
  }
})

test('all featured destinations match their location and stand above the ocean', () => {
  for (const stop of stops) {
    assert.equal(district(island, stop),stop.district)
    assert.ok(island.ground(stop.x,stop.z) > 0)
  }
})

test('the seabed stops following the shoreline outside the wave zone', () => {
  assert.ok(island.beach(-6350, -6100) < -450)
  assert.ok(island.beach(4700, 4750) < -450)
})

test('every tile with exposed ground has a photo and ocean-only tiles are omitted', () => {
  const keys = new Set(JSON.parse(readFileSync('public/terrain/index.json','utf8')))
  for (let x = -6400; x < 4800; x+=400) for (let z = -6400; z < 4800; z+=400) {
    let land = false
    for (let i=0; i<=400 && !land; i+=10) for (let j=0; j<=400; j+=10) {
      if (island.ground(x+i,z+j) > 0) { land = true; break }
    }
    assert.equal(keys.has(`${x/400}_${z/400}`),land)
  }
  for(const layer of ['geo','trees','buildings']) {
    const ids = JSON.parse(readFileSync('public/'+layer+'/index.json','utf8'))
    for (const id of ids) assert.ok(keys.has(id),id)
  }
})
