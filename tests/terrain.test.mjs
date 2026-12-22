import test from 'node:test'
import assert from 'node:assert/strict'
import { roadStrokes } from '../src/terrain.ts'

test('street strokes are opaque so vehicles baked into the aerial photo stay hidden', () => {
  const roads = [
    { p: [[0, 0], [40, 0]], t: 'residential', w: 6 },
    { p: [[0, 0], [40, 0]], t: 'motorway_link', w: 7.5 },
    { p: [[0, 0], [40, 0]], t: 'pedestrian', w: 5 },
  ]
  for (const road of roads) {
    const strokes = roadStrokes(road)
    assert.equal(strokes.length, 3)
    for (const { color } of strokes) assert.match(color, /^#[0-9a-f]{6}$/, 'stroke must be opaque')
    assert.ok(strokes[0].width > strokes[1].width, 'shoulder stays outside the curb')
    assert.ok(strokes[1].width > strokes[2].width, 'curb stays outside the surface')
    assert.equal(strokes[2].width, road.w)
  }
})