import test from 'node:test'
import assert from 'node:assert/strict'
import { paintPaving, roadStrokes } from '../src/paving.ts'

function recordStrokes(data) {
  const strokes = []
  let points, dash
  const ctx = {
    save() {},
    restore() {},
    beginPath() { points = [] },
    moveTo(x, z) { points.push([x, z]) },
    lineTo(x, z) { points.push([x, z]) },
    setLineDash(value) { dash = value },
    stroke() {
      strokes.push({ points, dash, width: this.lineWidth, color: this.strokeStyle })
    },
  }
  paintPaving(ctx, { areas: [], ...data })
  return strokes
}

test('walking and cycling paths use their mapped lines and recorded widths', () => {
  const types = ['footway', 'path', 'cycleway', 'track', 'steps', 'bridleway']
  const roads = types.map((t, i) => ({ t, w: 1.4 + i * .2, p: [[0, i], [9, i]] }))
  const strokes = recordStrokes({ roads })
  for (const { p, w } of roads) {
    assert.ok(strokes.some(({ points, width }) =>
      points.length === p.length && points.every(([x, z], i) => x === p[i][0] && z === p[i][1]) && width === w))
  }
})

test('road junctions paint all sidewalks and paths underneath the travel lanes', () => {
  const street = { t: 'residential', w: 6, p: [[0, 0], [20, 0]] }
  const alley = { t: 'service', w: 2.5, p: [[10, 0], [10, 10]] }
  const walkway = { t: 'pedestrian', w: 4, p: [[5, -8], [5, 8]] }
  const path = { t: 'footway', w: 1.8, p: [[15, -8], [15, 8]] }
  const strokes = recordStrokes({ roads: [street, alley, walkway, path] })
  for (const [road, index] of [[street, -2], [alley, -1]]) {
    assert.deepEqual(strokes.at(index).points, road.p)
    assert.equal(strokes.at(index).width, road.w)
    assert.equal(strokes.at(index).color, roadStrokes(road)[2].color)
  }
})

test('light rail keeps its continuous bed and dashed sleepers', () => {
  const rail = [[2, -8], [2, 8]]
  const strokes = recordStrokes({ roads: [], rails: [rail] })
  assert.equal(strokes.length, 2)
  assert.deepEqual(strokes.map(({ points }) => points), [rail, rail])
  assert.deepEqual(strokes[0].dash, [])
  assert.equal(strokes[1].dash.length, 2)
  assert.ok(strokes[0].width > strokes[1].width)
})
