import assert from 'node:assert/strict'
import test from 'node:test'
import { createRoadIndex } from '../src/editor/roads.ts'

const streets = new Map([
  ['geo/index.json', ['0_0', '1_0']],
  ['geo/0_0.json', { roads: [{ n: 'Oak Street', t: 'residential', w: 6, p: [[336, 50], [400, 50]] }] }],
  ['geo/1_0.json', { roads: [
    { n: 'Oak Street', t: 'residential', w: 6, p: [[400, 50], [464, 50]] },
    { n: 'Oak Street', t: 'residential', w: 6, p: [[480, 90], [512, 90]] },
  ] }],
])
const roads = createRoadIndex(async filename => streets.get(filename))

test('road picks follow the clicked position and leave surrounding terrain unselected', async () => {
  const first = await roads.pick(345, 51)
  const later = await roads.pick(388, 52)
  assert.equal(first.name, 'Oak Street')
  assert.notEqual(first.partIndex, later.partIndex)
  assert.equal(await roads.pick(345, 75), undefined)
})

test('clicking farther along the same street fills the connected section across a tile edge', async () => {
  const first = await roads.pick(345, 50)
  const last = await roads.pick(460, 50)
  const added = await roads.extend(first, last)
  assert.deepEqual(added.map(section => section.points), [
    [[368, 50], [400, 50]],
    [[400, 50], [432, 50]],
    [[432, 50], [464, 50]],
  ])

  const disconnected = await roads.pick(500, 90)
  assert.deepEqual(await roads.extend(last, disconnected), [disconnected])
})

test('a distant click adds all intervening sections across street name and tile changes', async () => {
  const index = createRoadIndex(async filename => ({
    'geo/index.json': ['0_0', '1_0'],
    'geo/0_0.json': { roads: [{ n: 'Oak Street', t: 'residential', w: 6, p: [[240, 50], [400, 50]] }] },
    'geo/1_0.json': { roads: [
      { n: 'Elm Street', t: 'tertiary', w: 7, p: [[400, 50], [624, 50]] },
      { n: 'Cross Street', t: 'residential', w: 6, p: [[496, 34], [496, 66]] },
    ] },
  })[filename])
  const start = await index.pick(252, 50)
  const end = await index.pick(599, 50)
  const path = await index.extend(start, end)
  assert.equal(path.length, 11)
  assert.deepEqual(path.at(-1), end)
  const sections = [start, ...path]
  for (let i = 1; i < sections.length; i++) assert.deepEqual(sections[i - 1].points[1], sections[i].points[0])

  const crossing = await index.pick(496, 37)
  assert.deepEqual(await index.extend(start, crossing), [crossing])
})

test('connecting on different streets prefers the shortest road route in metres', async () => {
  const index = createRoadIndex(async filename => ({
    'geo/index.json': ['0_0'],
    'geo/0_0.json': { roads: [
      { n: 'Start Street', t: 'residential', w: 6, p: [[30, 55], [50, 55]] },
      { n: 'Short Street', t: 'residential', w: 6, p: [[50, 55], [56, 55], [62, 55], [68, 55], [74, 55], [80, 55]] },
      { n: 'Long Street', t: 'residential', w: 6, p: [[50, 55], [65, 75], [80, 55]] },
      { n: 'End Street', t: 'residential', w: 6, p: [[80, 55], [100, 55]] },
    ] },
  })[filename])
  const start = await index.pick(40, 55)
  const end = await index.pick(90, 55)
  assert.deepEqual((await index.extend(start, end)).map(section => section.name), [
    'Short Street', 'Short Street', 'Short Street', 'Short Street', 'Short Street', 'End Street',
  ])
})
