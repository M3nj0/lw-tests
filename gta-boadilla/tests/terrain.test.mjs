import test from 'node:test'
import assert from 'node:assert/strict'
import { roadStrokes } from '../src/terrain.ts'
import { paintMeadow } from '../src/vegetation.ts'

test('grass tufts and small groups of flowers keep their positions after a reload', () => {
  function draw() {
    const marks = []
    const ctx = {
      beginPath() {},
      ellipse(x,z,rx,rz) { marks.push([x,z,rx,rz,this.fillStyle]) },
      fill() {},
    }
    paintMeadow(ctx)
    return marks
  }
  const marks = draw()
  assert.deepEqual(draw(), marks)
  assert.ok(marks.some(([,,rx,rz]) => rx > 2 * rz), 'narrow blades')
  assert.ok(marks.some(([,,rx,rz]) => rx === rz), 'flower centres')
  assert.ok(new Set(marks.map(mark => mark[4])).size >= 4)
})

test('neighbourhood streets use warmer, lighter paving than motorways', () => {
  const surface = t => roadStrokes({ t, w: 6, p: [[0, 0], [40, 0]] })[2].color
  const channel = (hex, index) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)
  const local = surface('residential')
  assert.ok(channel(local, 0) > channel(local, 2))
  assert.ok(channel(local, 1) > channel(surface('motorway'), 1))
  assert.ok(channel(surface('pedestrian'), 1) > channel(local, 1))
})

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
