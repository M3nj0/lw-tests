import test from 'node:test'
import assert from 'node:assert/strict'
import { paintLandscape, paintSurface } from '../src/landscape.ts'

const square = (x, z, width) => [[x, z], [x + width, z], [x + width, z + width], [x, z + width]]

function recordPaint(areas, x, z) {
  const fills = []
  let rings
  const ctx = {
    save() {},
    restore() {},
    fillRect(...rect) { fills.push({ rect, color: this.fillStyle }) },
    beginPath() { rings = [] },
    moveTo(...point) { rings.push([point]) },
    lineTo(...point) { rings.at(-1).push(point) },
    closePath() { rings.at(-1).push(rings.at(-1)[0]) },
    fill(rule) { fills.push({ rings, color: this.fillStyle, rule }) },
  }
  paintLandscape(ctx, areas, x, z)
  return fills
}

test('landscape covers an unmapped tile with opaque meadow green in world metres', () => {
  const fills = recordPaint([], -800, 1200)
  assert.equal(fills.length, 1)
  assert.deepEqual(fills[0].rect, [-800, 1200, 400, 400])
  const { color } = fills[0]
  assert.match(color, /^#[0-9a-f]{6}$/i)
  const [red, green, blue] = color.slice(1).match(/../g).map(channel => parseInt(channel, 16))
  assert.ok(green > red && green > blue)
})

test('landscape paints distinct opaque surfaces for all mapped land-cover types', () => {
  const types = [
    'forest', 'water', 'farmland', 'scrub', 'residential', 'parking', 'park', 'sports',
    'pool', 'grass', 'industrial', 'commercial', 'paved', 'sand', 'golf',
  ]
  const areas = types.map((t, i) => ({ t, p: square(i * 20, 0, 10) }))
  areas.push({ t: 'unknown', p: square(0, 20, 10) })
  const [, ...fills] = recordPaint(areas, 0, 0)
  assert.equal(fills.length, types.length)
  for (const { color } of fills) assert.match(color, /^#[0-9a-f]{6}$/i)
  assert.equal(new Set(fills.map(({ color }) => color)).size, types.length)
})

test('landscape follows the mapped stacking order and leaves polygon holes open', () => {
  const park = { t: 'park', p: square(-350, 50, 200) }
  const forest = { t: 'forest', p: square(-320, 80, 140), h: [square(-300, 100, 40)] }
  const pool = { t: 'pool', p: square(-295, 105, 10) }
  const [, ...fills] = recordPaint([park, forest, pool], -400, 0)
  const closed = ring => [...ring, ring[0]]
  assert.deepEqual(fills.map(({ rings }) => rings), [
    [closed(park.p)], [closed(forest.p), closed(forest.h[0])], [closed(pool.p)],
  ])
  assert.equal(fills[1].rule, 'evenodd')
})

test('a woodland crossing a tile edge has the same fill on both sides', () => {
  const west = { t: 'forest', p: square(-40, 0, 40) }
  const east = { t: 'forest', p: square(0, 0, 40) }
  assert.equal(recordPaint([west], -400, 0)[1].color, recordPaint([east], 0, 0)[1].color)
})

test('the palace layout replaces generic footpaths but leaves the access road visible', () => {
  const passes = []
  const ctx = {
    save() {}, restore() {}, setLineDash() {}, translate() {}, transform() {},
    beginPath() {}, moveTo() {}, lineTo() {}, strokeRect() {},
    fillRect() { if (this.fillStyle === '#92bc62') passes.push('lawn') },
    stroke() { if (this.lineWidth === 1.8 || this.lineWidth === 3.5) passes.push(this.lineWidth) },
  }
  paintSurface(ctx, '2_-1', {areas: [], roads: [
    {t: 'footway', w: 1.8, p: [[813,-192],[809,-188]]},
    {t: 'service', w: 3.5, p: [[858,-1],[862,-4]]},
  ]})
  assert.equal(passes[0], 1.8)
  assert.ok(passes.includes('lawn'))
  assert.equal(passes.at(-1), 3.5)
})
