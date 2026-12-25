import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Scene } from 'three'
import { createTrackPreview } from '../src/editor/track-view.ts'
import { createTrack, traceStreetSelection } from '../src/track.ts'
import { createTrackArrows } from '../src/track-arrows.ts'

test('a saved selection recovers travel direction from pick order', () => {
  const sections = [
    { points: [[20, 0], [30, 0]] },
    { points: [[10, 0], [20, 0]] },
    { points: [[10, 0], [10, 10]] },
  ]
  assert.deepEqual(traceStreetSelection(sections), [[30, 0], [20, 0], [10, 0], [10, 10]])
  assert.throws(() => traceStreetSelection([sections[0], sections[2]]), /continuous/)
})

test('a track exposes ordered start, checkpoints and finish with forward directions', () => {
  const track = createTrack({
    version: 1,
    name: 'Test track',
    points: [[0, 0], [10, 0], [10, 20]],
    checkpoints: [4, 17],
  })
  assert.equal(track.lengthMeters, 30)
  assert.deepEqual(track.start, { point: [0, 0], direction: [1, 0] })
  assert.deepEqual(track.checkpoints, [
    { point: [4, 0], direction: [1, 0] },
    { point: [10, 7], direction: [0, 1] },
  ])
  assert.deepEqual(track.finish, { point: [10, 20], direction: [0, 1] })
  assert.deepEqual(track.sample(10), { point: [10, 0], direction: [0, 1] })
})

test('checkpoints must be ordered and strictly between the endpoints', () => {
  const data = { version: 1, name: 'Test track', points: [[0, 0], [10, 0]] }
  assert.deepEqual(createTrack({ ...data, checkpoints: [] }).checkpoints, [])
  for (const checkpoints of [[0], [10], [5, 3], [3, 3]]) {
    assert.throws(() => createTrack({ ...data, checkpoints }), /checkpoint/i)
  }
})

const branched = {
  version: 2,
  name: 'Two ways around',
  start: 'start',
  finish: 'finish',
  nodes: { start: [0, 0], split: [10, 0], merge: [20, 0], finish: [30, 0] },
  legs: [
    { from: 'start', to: 'split', points: [] },
    { from: 'split', to: 'merge', points: [[15, 5]] },
    { from: 'split', to: 'merge', points: [[15, -5]] },
    { from: 'merge', to: 'finish', points: [] },
  ],
  checkpoints: ['merge'],
}

test('a directed track retains both approaches to the same merge', () => {
  const track = createTrack(branched)
  const choices = track.legs.filter(leg => leg.from === 'split')
  assert.equal(choices.length, 2)
  assert.ok(choices.every(leg => leg.to === 'merge'))
  assert.ok(choices[0].sample(2).direction[1] > 0)
  assert.ok(choices[1].sample(2).direction[1] < 0)
  assert.deepEqual(track.start.point, [0, 0])
  assert.deepEqual(track.finish.point, [30, 0])
  assert.deepEqual(track.checkpoints.map(checkpoint => checkpoint.point), [[20, 0]])
  const arrows = createTrackArrows(track, () => 105)
  const positions = arrows.geometry.getAttribute('position')
  const z = Array.from({ length: positions.count }, (_, i) => positions.getZ(i))
  assert.ok(Math.max(...z) > 3 && Math.min(...z) < -3)
  arrows.geometry.dispose()
  arrows.material.dispose()
})

test('every branch must connect a directed route from start to finish', () => {
  const legs = [...branched.legs, { from: 'split', to: 'dead-end', points: [] }]
  assert.throws(() => createTrack({ ...branched, legs, nodes: { ...branched.nodes, 'dead-end': [20, 10] } }), /start to finish/)
})

test('track 1 keeps the two marked roundabout routes and ends on the painted Palace crossing', () => {
  const data = JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8'))
  const draft = JSON.parse(readFileSync('editor/selections/street-track-1-v1-draft.json', 'utf8'))
  const track = createTrack(data)
  const edgeKey = (a, b) => [a, b].map(point => point.map(value => Math.round(value * 10)).join(',')).sort().join('/')
  const edges = new Set(data.legs.flatMap(leg => {
    const points = [data.nodes[leg.from], ...leg.points, data.nodes[leg.to]]
    return points.slice(1).map((point, i) => edgeKey(points[i], point))
  }))
  const streets = draft.sections.filter(section => section.highway !== 'footway')
  assert.equal(edges.size, streets.length)
  for (const section of streets) assert.ok(edges.has(edgeKey(...section.points)))
  assert.equal(track.legs.filter(leg => leg.from === 'roundabout-entry' && leg.to === 'roundabout-exit').length, 2)
  assert.deepEqual(track.start.point, [884.05, 60.95])
  assert.deepEqual(track.finish.point.map(value => Math.round(value * 100)), [74120, -24998])
  const { paint } = JSON.parse(readFileSync('public/map-details/corridors/nacedero-surfaces.json', 'utf8'))
  const [x, z] = track.finish.point
  const stripes = paint.filter(poly => poly.every(([px, pz]) => Math.hypot(px - x, pz - z) < 6))
  assert.ok(stripes.length >= 10)
  for (const [dx, dz] of [track.finish.direction, [-track.finish.direction[1], track.finish.direction[0]]]) {
    const offsets = stripes.flat().map(([px, pz]) => (px - x) * dx + (pz - z) * dz)
    assert.ok(Math.min(...offsets) < -1 && Math.max(...offsets) > 1)
  }
})

test('arrows point in the track direction and follow the road grade at half a metre', () => {
  const data = { version: 1, name: 'Test track', points: [[0, 0], [8, 0]], checkpoints: [] }
  const ground = (x, z) => 105 + x / 10 - z / 5
  for (const points of [data.points, [...data.points].reverse()]) {
    const track = createTrack({ ...data, points })
    const mesh = createTrackArrows(track, ground)
    const positions = mesh.geometry.getAttribute('position')
    assert.equal(positions.count, 12)
    assert.equal(positions.getX(0), 4 + track.start.direction[0])
    for (let i = 0; i < positions.count; i++) {
      assert.ok(Math.abs(positions.getY(i) - ground(positions.getX(i), positions.getZ(i)) - .5) < .001)
    }
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
})

test('the editor shows, hides, and disposes track arrows', async () => {
  const scene = new Scene()
  const lifecycle = new AbortController()
  const world = {
    scene,
    ground: () => 105,
    readJson: async path => ({
      'tracks/first-track.json': { version: 1, name: 'First track', points: [[0, 0], [25, 0]], checkpoints: [] },
    })[path],
  }
  const preview = createTrackPreview(world, lifecycle.signal)
  await preview.show('first-track')
  assert.ok(scene.getObjectByName('Track arrows: First track'))
  await preview.show(null)
  assert.equal(scene.children.length, 0)
  await preview.show('first-track')
  lifecycle.abort()
  assert.equal(scene.children.length, 0)
})
