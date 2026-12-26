import assert from 'node:assert/strict'
import test from 'node:test'
import { scoreMenu } from '../src/game/score-menu.ts'

class Element extends EventTarget {
  attributes = new Map()
  children = []
  dataset = {}
  style = { setProperty(name, value) { this[name] = value } }
  hidden = false
  textContent = ''

  constructor(document, tag) {
    super()
    this.ownerDocument = document
    this.tag = tag
  }
  setAttribute(name, value) { this.attributes.set(name, value) }
  append(...children) { this.children.push(...children) }
  replaceChildren(...children) { this.children = children }
}

function clock(reduced) {
  let now = 0, serial = 0, onVisibility
  const frames = new Map(), timers = new Map()
  const motion = Object.assign(new EventTarget(), { matches: reduced })
  const view = {
    performance: { now: () => now },
    matchMedia: () => motion,
    requestAnimationFrame: listener => (frames.set(++serial, listener), serial),
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: (listener, delay) => (timers.set(++serial, { listener, due: now + delay }), serial),
    clearTimeout: id => timers.delete(id),
    MutationObserver: class {
      constructor(listener) { onVisibility = listener }
      observe() {}
      disconnect() { onVisibility = undefined }
    },
  }
  return {
    view, motion,
    hide: () => onVisibility?.(),
    advance(milliseconds) {
      now += milliseconds
      for (const [id, timer] of [...timers]) {
        if (timer.due <= now) {
          timers.delete(id)
          timer.listener()
        }
      }
      for (const [id, frame] of [...frames]) {
        if (frames.delete(id)) frame(now)
      }
    },
  }
}

function mount(t, reduced = false) {
  const time = clock(reduced)
  const life = new AbortController()
  const document = Object.assign(new EventTarget(), {
    defaultView: time.view,
    dialog: false,
    createElement: tag => new Element(document, tag),
    querySelector: () => document.dialog ? {} : null,
  })
  const previous = globalThis.document
  globalThis.document = document
  t.after(() => { life.abort(); globalThis.document = previous })
  const modes = new Element(document, 'div')
  const showing = scoreMenu(modes, life.signal)
  const section = modes.children[0]
  return {
    showing, section, modes, time, document,
    key(key) {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { key })
      document.dispatchEvent(event)
      return event.defaultPrevented
    },
  }
}

function find(node, name) {
  if (node.className === `srb-score-${name}`) return node
  return node.children.map(child => find(child, name)).find(Boolean)
}

function table(title, before, after, prior = 300, next = 450) {
  const rivals = Array.from({ length: 10 }, (_, index) => ({ nickname: `Rival ${index}`, plate: `R-${index}`, value: 1000 - index * 35, player: false }))
  const rank = (index, value) => {
    const row = { nickname: '<Player>', plate: 'B & R', value, player: true }
    return [...rivals.slice(0, index), row, ...rivals.slice(index)]
  }
  return { title, board: { before: rank(before, prior), after: rank(after, next) }, format: String }
}

const pages = [
  { title: 'Overall', tables: [table('Best Time Ever', 5, 5), table('Top Players', 3, 3)] },
  { title: 'Sectors', tables: [table('Sector 1', 10, 4), table('Sector 2', 7, 7)] },
  { title: 'Sectors', tables: [table('Sector 3', 7, 7), table('Sector 4', 9, 9)] },
  { title: 'Top speeds', tables: [table('Top Speeds', 7, 2)] },
]

const dots = section => find(section, 'page-nav').children
const current = section => dots(section).findIndex(dot => dot.attributes.get('aria-current') === 'true') + 1
const tables = section => find(section, 'boards').children
const driver = table => table.children.find(child => child.tag === 'tbody').children.find(row => row.dataset.player === 'true')
const position = table => find(driver(table), 'rank').textContent

test('normal visits start at the first page and dots reach a centred single table', t => {
  const { showing, section, key } = mount(t)
  showing(pages.slice(0, 1).concat(pages[3]).map(page => ({
    ...page, tables: page.tables.map(table => ({ ...table, board: { before: table.board.after, after: table.board.after } })),
  })))
  assert.equal(current(section), 1)
  assert.equal(find(tables(section)[0], 'board-title').textContent, 'Best Time Ever')
  assert.equal(tables(section).length, 2)
  assert.equal(key('ArrowRight'), true)
  assert.equal(current(section), 2)
  assert.equal(find(section, 'boards').dataset.single, 'true')
  assert.equal(tables(section).length, 1)
  assert.equal(position(tables(section)[0]), '3')
  dots(section)[0].dispatchEvent(new Event('click'))
  assert.equal(current(section), 1)
})

test('the automatic pass animates only improved boards and skips unimproved pages', t => {
  const { showing, section, time } = mount(t)
  showing(pages)
  assert.equal(current(section), 2)
  assert.equal(position(tables(section)[0]), '11')
  assert.equal(find(driver(tables(section)[1]), 'board-value').textContent, '450')
  time.advance(700)
  assert.equal(position(tables(section)[0]), '11')
  assert.notEqual(find(driver(tables(section)[0]), 'board-value').textContent, '300')
  time.advance(760)
  assert.equal(position(tables(section)[0]), '5')
  assert.equal(driver(tables(section)[0]).dataset.moving, 'true')
  assert.equal(driver(tables(section)[1]).dataset.moving, undefined)
  time.advance(900)
  assert.equal(current(section), 2)
  time.advance(7639)
  assert.equal(current(section), 2)
  time.advance(1)
  assert.equal(current(section), 4)
  assert.equal(position(tables(section)[0]), '8')
  time.advance(2400)
  assert.equal(position(tables(section)[0]), '3')
  time.advance(5000)
  assert.equal(current(section), 4)
})

test('standings rotate every ten seconds with wraparound and a fresh interval after choosing a dot', t => {
  const { showing, section, time, key } = mount(t)
  showing(pages.map(page => ({
    ...page, tables: page.tables.map(table => ({ ...table, board: { before: table.board.after, after: table.board.after } })),
  })))
  assert.equal(dots(section).length, 4)
  assert.ok(dots(section).every(dot => dot.tag === 'button' && dot.attributes.get('aria-label') && !dot.textContent))
  time.advance(9999)
  assert.equal(current(section), 1)
  time.advance(1)
  assert.equal(current(section), 2)
  time.advance(9000)
  dots(section)[3].dispatchEvent(new Event('click'))
  assert.equal(current(section), 4)
  time.advance(9999)
  assert.equal(current(section), 4)
  time.advance(1)
  assert.equal(current(section), 1)
  key('ArrowLeft')
  assert.equal(current(section), 4)
})

test('manual navigation cancels the queued switch and subsequent visits show final values', t => {
  const { showing, time, section, key } = mount(t)
  showing(pages)
  time.advance(1000)
  assert.equal(key('ArrowRight'), true)
  assert.equal(current(section), 3)
  time.advance(6000)
  assert.equal(current(section), 3)
  assert.equal(key('ArrowLeft'), true)
  assert.equal(position(tables(section)[0]), '5')
  assert.equal(driver(tables(section)[0]).dataset.moving, undefined)
})

test('reduced motion presents the first improvement without taking over navigation', t => {
  const { showing, time, section } = mount(t, true)
  showing(pages)
  assert.equal(current(section), 2)
  assert.equal(position(tables(section)[0]), '5')
  assert.equal(driver(tables(section)[0]).dataset.moving, undefined)
  time.advance(6000)
  assert.equal(current(section), 2)
})

test('the hidden menu and open license leave the arrow keys alone', t => {
  const { showing, document, modes, section, time, key } = mount(t)
  showing(pages)
  document.dialog = true
  assert.equal(key('ArrowRight'), false)
  assert.equal(current(section), 2)
  document.dialog = false
  modes.hidden = true
  time.hide()
  assert.equal(key('ArrowRight'), false)
  time.advance(6000)
  assert.equal(current(section), 2)
})
