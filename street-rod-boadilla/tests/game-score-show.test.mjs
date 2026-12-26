import assert from 'node:assert/strict'
import test from 'node:test'
import { scoreShow } from '../src/game/score-show.ts'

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

function mount(t, reduced = false, result = summary) {
  const previous = globalThis.document
  globalThis.document = { createElement: name => new Element(name), createElementNS: (_, name) => new Element(name) }
  t.after(() => { globalThis.document = previous })
  const report = new Element('section')
  const show = scoreShow(report, result, reduced)
  return { show, report, stage: report.children[0] }
}

function findAll(node, label) {
  return [node, ...node.children.flatMap(child => findAll(child, label))].filter(child => child.className === `srb-score-${label}`)
}

const find = (node, label) => findAll(node, label)[0]
const playerAt = rows => rows.findIndex(row => row.dataset.player === 'true') + 1

test('points count in by line and lock the total when the last row settles', t => {
  const { show, stage } = mount(t)
  assert.equal(show.advance(.9), undefined)
  assert.equal(stage.dataset.phase, 'waiting')
  assert.equal(show.advance(.3), undefined)
  assert.equal(stage.dataset.phase, 'tally')
  const rows = findAll(stage, 'point-row')
  assert.deepEqual(rows.map(row => row.dataset.stage), ['title', 'waiting', 'waiting', 'waiting'])
  assert.equal(find(rows[0], 'row-value').textContent, '')
  assert.equal(find(stage, 'total-value').textContent, '0')
  assert.equal(show.advance(.3), 'count')
  assert.equal(rows[0].dataset.stage, 'rolling')
  assert.equal(show.advance(.55), 'lock')
  assert.deepEqual(rows.map(row => row.dataset.stage), ['locked', 'title', 'waiting', 'waiting'])
  assert.equal(find(stage, 'total-value').textContent, '500')
  assert.equal(show.advance(2.6), 'lock')
  assert.equal(find(stage, 'total-value').textContent, '860')
  assert.equal(findAll(stage, 'row-value')[3].textContent, '−40')
  assert.equal(show.advance(1.1), undefined)
  assert.equal(find(stage, 'bonus-value'), undefined)
  assert.equal(find(stage, 'total-value').textContent, '860')
})

test('a drift finish adds a fourth line before Clean run doubles the total', t => {
  const { show, stage } = mount(t, false, {
    ...summary,
    lines: [...summary.lines.slice(0, 3), { label: 'Drift finish', points: 350 }],
    bonuses: [{ label: 'Clean run', factor: 2 }],
    total: 2500,
  })
  show.advance(4.72)
  assert.equal(findAll(stage, 'row-value')[3].textContent, '+350')
  assert.equal(find(stage, 'total-value').textContent, '1,250')
  assert.equal(show.advance(.85), 'lock')
  assert.equal(find(stage, 'bonus-value').textContent, '×2')
  assert.equal(find(stage, 'total-value').textContent, '2,500')
})

test('all five lines settle with no multiplier after a drifting finish with time off track', t => {
  const { show, stage } = mount(t, false, {
    ...summary,
    lines: [...summary.lines, { label: 'Drift finish', points: 350 }],
    total: 1210,
  })
  assert.equal(show.advance(5.5), 'lock')
  assert.equal(findAll(stage, 'point-row').length, 5)
  assert.equal(findAll(stage, 'row-value')[4].textContent, '+350')
  assert.equal(find(stage, 'bonus-value'), undefined)
  assert.equal(find(stage, 'total-value').textContent, '1,210')
})

test('boards start with eleven previous places and only an improved rank moves', t => {
  const { show, stage } = mount(t, false, {
    ...summary,
    scores: { ...summary.scores, before: summary.scores.before.map(entry => entry.player ? { ...entry, value: 0 } : entry) },
  })
  show.advance(6.3)
  assert.equal(stage.dataset.phase, 'boards')
  const [times, scores] = findAll(stage, 'board')
  const timeRows = () => findAll(times, 'board-row')
  const scoreRows = () => findAll(scores, 'board-row')
  assert.equal(timeRows().length, 11)
  assert.equal(scoreRows().length, 11)
  assert.equal(playerAt(timeRows()), 11)
  assert.equal(playerAt(scoreRows()), 11)
  const playerTime = timeRows().at(-1)
  const playerScore = scoreRows().at(-1)
  assert.equal(find(playerTime, 'board-value').textContent, '—')
  assert.equal(find(playerScore, 'board-value').textContent, '0')
  show.advance(.7)
  assert.notEqual(find(playerTime, 'board-value').textContent, '—')
  assert.equal(playerAt(timeRows()), 11)
  assert.equal(show.advance(.7), 'lock')
  assert.equal(playerAt(timeRows()), 3)
  assert.equal(playerAt(scoreRows()), 11)
  assert.equal(timeRows()[2], playerTime)
  assert.equal(find(playerTime, 'board-value').textContent, '1:05.200')
  assert.equal(find(playerScore, 'board-value').textContent, '860')
  assert.equal(playerTime.dataset.moving, 'true')
  assert.equal(timeRows()[3].dataset.moving, 'true')
  assert.equal(playerScore.dataset.moving, undefined)
  assert.equal(show.advance(2), 'done')
  assert.equal(show.advance(1), undefined)
  assert.equal(stage.dataset.phase, 'boards')
})

test('reduced motion presents the final boards immediately and keeps player text literal', t => {
  const { show, report, stage } = mount(t, true)
  assert.equal(stage.dataset.phase, 'boards')
  const [times] = findAll(stage, 'board')
  const player = findAll(times, 'board-row')[2]
  assert.equal(player.dataset.player, 'true')
  assert.equal(find(player, 'nickname').textContent, '<img src=x>')
  assert.equal(find(player, 'plate').textContent, 'R&D')
  assert.equal(player.dataset.moving, undefined)
  assert.equal(show.advance(10), undefined)
  show.dispose()
  assert.equal(report.children.length, 0)
  assert.equal(report.classes.has('srb-score-report'), false)
})

test('a late frame shows final standings without waiting for intermediate cues', t => {
  const result = { ...summary, lines: [{ label: 'Off track', points: -50 }], bonuses: [], total: 0 }
  const { show, stage } = mount(t, false, result)
  assert.equal(show.advance(9), 'done')
  assert.equal(playerAt(findAll(findAll(stage, 'board')[0], 'board-row')), 3)
  assert.equal(show.advance(1), undefined)
})
