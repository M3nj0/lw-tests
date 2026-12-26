import assert from 'node:assert/strict'
import test from 'node:test'
import { leaderboard, scoreShow } from '../src/game/score-show.ts'

class Element {
  attributes = new Map()
  classes = new Set()
  children = []
  dataset = {}
  textContent = ''
  classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name) }
  style = { setProperty(name, value) { this[name] = value } }
  hidden = false

  constructor(name) { this.name = name }
  setAttribute(name, value) { this.attributes.set(name, value) }
  append(...children) {
    for (const child of children) child.parent = this
    this.children.push(...children)
  }
  replaceChildren(...children) {
    this.children = []
    this.append(...children)
  }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this) }
}

function makeBoard(values, afterValue, nextRank) {
  const before = values.map((value, i) => ({ nickname: `Driver ${i + 1}`, plate: `TAG ${i + 1}`, value, player: false }))
  const player = { nickname: '<img src=x>', plate: 'R&D', value: null, player: true }
  before.push(player)
  const after = before.slice(0, -1)
  after.splice(nextRank - 1, 0, { ...player, value: afterValue })
  return { before, after }
}

const summary = {
  lines: [{ label: 'Shifts', points: 500 }, { label: 'Clean sectors', points: 100 }, { label: 'Spare time', points: 300 }, { label: 'Off track', points: -40 }],
  bonuses: [],
  total: 860,
  times: makeBoard(Array.from({ length: 10 }, (_, i) => 64000 + i * 1000), 65200, 3),
  scores: makeBoard(Array.from({ length: 10 }, (_, i) => 5550 - i * 100), 860, 11),
}

function mockDocument(t) {
  const previous = globalThis.document
  globalThis.document = { createElement: name => new Element(name), createElementNS: (_, name) => new Element(name) }
  t.after(() => { globalThis.document = previous })
}

function mount(t, reduced = false, result = summary) {
  mockDocument(t)
  const report = new Element('section')
  const show = scoreShow(report, result, reduced)
  return { show, report, stage: report.children[0] }
}

function findAll(node, label) {
  return [node, ...node.children.flatMap(child => findAll(child, label))].filter(child => child.className === `srb-score-${label}`)
}

const find = (node, label) => findAll(node, label)[0]
const playerAt = rows => rows.findIndex(row => row.dataset.player === 'true') + 1

test('a leaderboard omits an unrecorded pilot but includes a recorded zero', t => {
  mockDocument(t)
  const firstZero = makeBoard(Array.from({ length: 10 }, (_, i) => 100 - i), 0, 11)
  const empty = { before: firstZero.before, after: firstZero.before }
  for (const reduced of [false, true]) {
    const emptyRows = findAll(leaderboard('Top Players', empty, String, reduced).table, 'board-row')
    assert.equal(emptyRows.length, 10)
    assert.equal(playerAt(emptyRows), 0)
    assert.deepEqual(emptyRows.map(row => find(row, 'rank').textContent), Array.from({ length: 10 }, (_, i) => String(i + 1)))
    const last = leaderboard('Top Players', firstZero, String, reduced)
    const rows = findAll(last.table, 'board-row')
    assert.equal(rows.length, 11)
    assert.equal(playerAt(rows), 11)
    assert.equal(find(rows.at(-1), 'board-value').textContent, '0')
    last.advance(1.5, true)
    assert.equal(rows.at(-1).dataset.moving, undefined)
  }
})

test('a first mark is already visible at the foot before the pilot rises', t => {
  mockDocument(t)
  const board = leaderboard('Top Players', summary.times, String, false)
  const rows = () => findAll(board.table, 'board-row')
  const pilot = rows().at(-1)
  assert.equal(playerAt(rows()), 11)
  assert.equal(find(pilot, 'board-value').textContent, '65200')
  assert.equal(board.advance(.9, true), false)
  assert.equal(find(pilot, 'board-value').textContent, '65200')
  assert.equal(playerAt(rows()), 11)
  assert.equal(board.advance(1.4, true), false)
  assert.equal(playerAt(rows()), 3)
  assert.equal(rows()[2], pilot)
  assert.equal(pilot.dataset.moving, 'true')
})

test('one award at a time feeds a single fixed score after the other clocks stop', t => {
  const { show, stage } = mount(t)
  show.advance(2.4)
  assert.equal(stage.dataset.phase, 'waiting')
  show.advance(.25)
  const total = find(stage, 'total-value')
  assert.equal(findAll(stage, 'point-row').length, 1)
  assert.equal(find(stage, 'row-label').textContent, 'Shifts')
  assert.equal(find(stage, 'row-value').textContent, '+500')
  assert.equal(show.advance(.4), 'count')
  assert.ok(+total.textContent > 0 && +total.textContent < 500)
  assert.equal(find(stage, 'row-value').textContent, '+500')
  assert.equal(show.advance(.6), 'lock')
  assert.equal(total.textContent, '500')
  show.advance(.25)
  assert.equal(find(stage, 'row-label').textContent, 'Clean sectors')
  assert.deepEqual(findAll(stage, 'earned-name').map(el => el.textContent), ['Shifts'])
  show.advance(2.4)
  assert.equal(find(stage, 'row-value').textContent, '\u221240')
  show.advance(1.4)
  assert.equal(find(stage, 'total-value'), total)
  assert.equal(total.textContent, '860')
  assert.equal(find(stage, 'row-label').textContent, 'Final score')
  assert.deepEqual(findAll(stage, 'earned-amount').map(el => el.textContent), ['+500', '+100', '+300', '−40'])
})

test('zero awards are skipped, the multiplier follows the last award, and no movement keeps the score visible', t => {
  const stable = { before: summary.times.after, after: summary.times.after }
  const { stage, show } = mount(t, false, {
    ...summary, times: stable, scores: stable,
    lines: [{ label: 'Shifts', points: 0 }, { label: 'Bodywork', points: 280 }],
    bonuses: [{ label: 'Clean run', factor: 2 }], total: 560,
  })
  show.advance(2.7)
  assert.equal(find(stage, 'row-label').textContent, 'Bodywork')
  show.advance(1.2)
  assert.equal(find(stage, 'row-value').textContent, '\u00d72')
  assert.equal(find(stage, 'total-value').textContent, '280')
  show.advance(15)
  assert.equal(find(stage, 'total-value').textContent, '560')
  assert.deepEqual(findAll(stage, 'earned-amount').map(el => el.textContent), ['+280', '×2'])
  assert.equal(findAll(stage, 'board').length, 0)
})

test('only changed ranks appear, starting with the previous position and moving in pairs', t => {
  const { show, stage } = mount(t)
  show.advance(9.9)
  assert.equal(stage.dataset.phase, 'boards')
  const boards = findAll(stage, 'board')
  assert.equal(boards.length, 1)
  const rows = () => findAll(boards[0], 'board-row')
  assert.equal(playerAt(rows()), 11)
  const player = rows().at(-1)
  assert.equal(find(player, 'board-value').textContent, '1:05.200')
  show.advance(1.55)
  assert.equal(playerAt(rows()), 3)
  assert.equal(player, rows()[2])
  assert.equal(find(player, 'board-value').textContent, '1:05.200')
  assert.equal(player.dataset.moving, 'true')
})

test('each changed leaderboard gets a turn even with more than two improvements', t => {
  const pages = [{title: 'Extra', tables: ['A', 'B', 'C'].map(title => ({ title, board: summary.times, format: String }))}]
  const { show, stage } = mount(t, false, { ...summary, pages })
  show.advance(9.9)
  assert.deepEqual(findAll(stage, 'board-title').map(x => x.textContent), ['A', 'B'])
  show.advance(3.65)
  assert.deepEqual(findAll(stage, 'board-title').map(x => x.textContent), ['C'])
  assert.equal(show.complete, false)
  assert.equal(show.advance(6), 'done')
  assert.equal(show.complete, true)
})

test('reduced motion presents settled standings and keeps player text literal', t => {
  const { show, report, stage } = mount(t, true)
  const player = findAll(stage, 'board-row')[2]
  assert.equal(player.dataset.player, 'true')
  assert.equal(find(player, 'nickname').textContent, '<img src=x>')
  assert.equal(find(player, 'plate').textContent, 'R&D')
  assert.equal(player.dataset.moving, undefined)
  show.dispose()
  assert.equal(report.children.length, 0)
  assert.equal(report.classes.has('srb-score-report'), false)
})

test('a late frame shows final standings without waiting for intermediate cues', t => {
  const { show, stage } = mount(t)
  assert.equal(show.advance(30), 'done')
  assert.equal(playerAt(findAll(stage, 'board-row')), 3)
  assert.equal(show.advance(1), undefined)
})
