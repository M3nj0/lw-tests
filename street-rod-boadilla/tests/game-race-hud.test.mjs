import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createTrack } from '../src/track.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createCourse, createDrive } from '../src/game/course.ts'
import { createRaceHud, trackPreview, trackDistance } from '../src/game/race-hud.ts'
import { createTrackLimits } from '../src/game/track-limits.ts'

const track = createTrack({
  version: 2, name: 'Test track', start: 'start', finish: 'finish',
  nodes: { start: [0, 0], entry: [60, 0], exit: [100, 0], finish: [180, 0] },
  legs: [
    { from: 'start', to: 'entry', points: [] },
    { from: 'entry', to: 'exit', points: [[80, -15]] },
    { from: 'entry', to: 'exit', points: [[80, 15]] },
    { from: 'exit', to: 'finish', points: [] },
  ],
  checkpoints: ['exit'],
})

const linear = createTrack(JSON.parse(readFileSync(new URL('../public/tracks/track-2.json', import.meta.url), 'utf8')))

class Element {
  attributes = new Map()
  children = []
  dataset = {}
  style = {}
  text = ''

  constructor(name) { this.name = name }
  setAttribute(name, value) { this.attributes.set(name, value) }
  getAttribute(name) { return this.attributes.get(name) }
  append(...children) { this.children.push(...children) }
  replaceChildren(...children) { this.children = children }
  get textContent() { return this.text + this.children.map(child => child.textContent).join('') }
  set textContent(value) { this.text = value; this.children = [] }
}

function mount(t) {
  const previous = globalThis.document
  globalThis.document = {
    createElement: name => new Element(name),
    createElementNS: (_, name) => new Element(name),
  }
  t.after(() => { globalThis.document = previous })
  const root = new Element('section')
  const hud = createRaceHud(root, track)
  const update = (changes = {}) => hud.update({
    point: [0, 0], heading: 0, elapsed: 0, remaining: 20, budget: 20, checkpoint: 0,
    ...changes,
  })
  return { hud, view: root.children[0], update }
}

function find(node, name) {
  if ((node.className ?? node.getAttribute('class') ?? '').split(' ').includes(`srb-race-${name}`)) return node
  return node.children.map(child => find(child, name)).find(Boolean)
}

function findAll(node, name) {
  const classes = (node.className ?? node.getAttribute('class') ?? '').split(' ')
  return [...(classes.includes(`srb-race-${name}`) ? [node] : []), ...node.children.flatMap(child => findAll(child, name))]
}

test('the preview fits the whole course and paints both sides of the roundabout with the same trace', t => {
  mount(t)
  const preview = trackPreview(track)
  assert.equal(preview.name, 'svg')
  assert.equal(preview.getAttribute('viewBox'), '0 0 480 340')
  const route = find(preview, 'route').getAttribute('d')
  assert.equal(route.match(/M/g).length, 4)
  const heights = [...route.matchAll(/,(\d+(?:\.\d+)?)/g)].map(([, y]) => Number(y))
  assert.ok(Math.max(...heights) > 185 && Math.min(...heights) < 155)
  for (const mark of ['start', 'finish', 'checkpoint']) assert.ok(find(preview, mark))
  assert.equal(preview.textContent, '')
  assert.equal(find(preview, 'track-backdrop'), undefined)
  const first = trackPreview({ ...track, name: 'track 1' })
  assert.equal(first.children[0], find(first, 'track-backdrop'))
  assert.ok(find(first, 'map-streets'))
  assert.ok(find(first, 'map-buildings'))
  assert.equal(first.children[1], find(first, 'map-course'))
})

test('the live map keeps the car up while translating and rotating the course', t => {
  const { view, update } = mount(t)
  assert.equal(view.dataset.state, 'hidden')
  update()
  assert.equal(view.dataset.state, 'driving')
  assert.equal(find(view, 'radar'), undefined)
  assert.equal(find(view, 'track-backdrop'), undefined)
  assert.equal(find(view, 'live-map').name, 'svg')
  assert.equal(find(view, 'timers').textContent, 'Time20sLAP0:00.000')
  const course = find(view, 'map-course'), marker = find(view, 'car')
  const initial = course.getAttribute('transform')
  assert.match(initial, /scale\(/)
  assert.match(initial, /rotate\(-90\)/)
  update({ point: [24, 16], heading: Math.PI / 2 })
  assert.notEqual(course.getAttribute('transform'), initial)
  assert.match(course.getAttribute('transform'), /rotate\(-180\)/)
  assert.equal(find(course, 'car'), undefined)
  assert.equal(find(view, 'car'), marker)
})

test('the second card shows one continuous track, four checkpoints and an aligned finish line', t => {
  mount(t)
  const preview = trackPreview(linear)
  const route = find(preview, 'route').getAttribute('d')
  assert.equal(route.match(/M/g).length, 1)
  assert.equal(findAll(preview, 'checkpoint').length, 4)
  assert.ok(find(preview, 'start'))
  const finish = find(preview, 'finish')
  const end = route.split('L').at(-1).split(',').map(Number)
  const [x, y] = finish.getAttribute('transform').match(/translate\(([^ ]+) ([^)]+)\)/).slice(1).map(Number)
  assert.ok(Math.hypot(x - end[0], y - end[1]) < .01)
  const line = find(finish, 'finish-line')
  const bearing = Number(line.getAttribute('transform').match(/rotate\(([^)]+)\)/)[1])
  assert.ok(Math.abs(bearing - Math.atan2(linear.finish.direction[1], linear.finish.direction[0]) * 180 / Math.PI) < .001)
  assert.ok(find(preview, 'map-streets'))
  assert.ok(find(preview, 'map-buildings'))
  assert.notEqual(find(preview, 'map-streets').getAttribute('d'), find(trackPreview({ ...track, name: 'track 1' }), 'map-streets').getAttribute('d'))
})

test('changing tracks resets the live course, timing notices and checkpoint state in the same HUD', t => {
  const { hud, view, update } = mount(t)
  update({ elapsed: 6, point: linear.start.point, checkpoint: 1, turn: 'left' })
  const timers = find(view, 'timers')
  const oldMap = find(view, 'live-map')
  hud.setTrack(linear)
  assert.equal(view.dataset.state, 'hidden')
  assert.equal(find(view, 'notice').textContent, '')
  assert.equal(find(view, 'turn').dataset.visible, 'false')
  update({ point: linear.start.point })
  const map = find(view, 'live-map')
  assert.notEqual(map, oldMap)
  assert.equal(find(view, 'timers'), timers)
  assert.equal(findAll(view, 'live-map').length, 1)
  assert.equal(find(map, 'route').getAttribute('d').match(/M/g).length, 1)
  assert.ok(find(map, 'finish-line'))
  assert.ok(find(map, 'map-course').getAttribute('transform'))
  const marks = () => findAll(map, 'checkpoint').map(mark => mark.getAttribute('data-state'))
  assert.deepEqual(marks(), ['next', 'pending', 'pending', 'pending'])
  update({ elapsed: 12, checkpoint: 3 })
  assert.deepEqual(marks(), ['passed', 'passed', 'passed', 'next'])
  update({ elapsed: 15, checkpoint: 4 })
  assert.deepEqual(marks(), ['passed', 'passed', 'passed', 'passed'])
  hud.setTrack(track)
  assert.equal(find(view, 'route').getAttribute('d'), find(oldMap, 'route').getAttribute('d'))
  assert.equal(find(view, 'finish-line'), undefined)
})

test('the first left and the following right on the Track 2 course show their real turn arrows', t => {
  const { hud, view, update } = mount(t)
  hud.setTrack(linear)
  const route = createRoute(linear), limits = createTrackLimits(route, linear)
  const drive = createDrive(createCourse(linear)), arrow = find(view, 'turn')
  drive.forwardSpeed = 12
  const cues = []
  let visible = false
  for (let tick = 0; tick <= 3800; tick++) {
    const distance = tick / 10
    drive.point = route.pointAt(0, distance)
    drive.heading = route.headingAt(0, distance)
    limits.step(drive, 1 / 120)
    update({ point: drive.point, heading: drive.heading, elapsed: tick / 120, turn: limits.turn })
    const active = arrow.dataset.visible === 'true'
    if (active && !visible) cues.push({ distance, direction: arrow.dataset.direction })
    if (distance === 94) assert.equal(active, false, 'the first left into Paseo de Madrid has already passed')
    visible = active
  }
  assert.deepEqual(cues.map(cue => cue.direction), ['left', 'left', 'right'])
  assert.ok(cues[0].distance > 25 && cues[0].distance < 55)
  assert.ok(cues[2].distance > 345 && cues[2].distance < 375)
})

test('an unlimited lap shows infinity with a running lap clock and restores seconds afterwards', t => {
  const { view, update } = mount(t)
  update({ elapsed: 125, remaining: Infinity, budget: Infinity })
  assert.equal(find(view, 'remaining-time').textContent, '\u221e')
  assert.equal(find(view, 'seconds').hidden, true)
  assert.equal(find(view, 'total-time').textContent, '2:05.000')
  assert.equal(find(view, 'drain-fill').style.transform, 'scaleX(1)')
  update()
  assert.equal(find(view, 'seconds').hidden, false)
  assert.equal(find(view, 'remaining-time').textContent, '20')
})

test('Time rounds positive fractions up to whole seconds and stops at zero', t => {
  const { view, update } = mount(t)
  for (const [remaining, text] of [[5.001, '6'], [5, '5'], [.001, '1'], [0, '0']]) {
    update({ remaining })
    assert.equal(find(view, 'remaining-time').textContent, text)
  }
})

test('the countdown leads into the clocks, checkpoint and turn', t => {
  const { view, update } = mount(t)
  const notice = find(view, 'notice'), turn = find(view, 'turn')
  update({ countdown: 3 })
  assert.equal(notice.textContent, '3')
  update({ countdown: 2 })
  assert.equal(notice.textContent, '2')
  update({ countdown: 1 })
  assert.equal(notice.textContent, '1')
  update({ countdown: 0 })
  assert.equal(notice.textContent, 'GO')
  update({ elapsed: 15.1, remaining: 4.99 })
  assert.equal(notice.textContent, '')
  assert.equal(find(view, 'total-time').textContent, '0:15.100')
  assert.equal(find(view, 'remaining-time').textContent, '5')
  assert.equal(find(view, 'remaining').dataset.critical, 'true')
  update({ elapsed: 17, checkpoint: 1, turn: 'left' })
  assert.equal(notice.textContent, 'CHECKPOINT')
  assert.equal(find(view, 'remaining').dataset.critical, 'false')
  assert.equal(turn.dataset.direction, 'left')
  assert.equal(turn.dataset.visible, 'false', 'checkpoint gets the shared space first')
  update({ elapsed: 18.06, checkpoint: 1, turn: 'left' })
  assert.equal(notice.textContent, '')
  assert.equal(turn.dataset.visible, 'true')
  assert.equal(turn.textContent, '')
  update({ elapsed: 18.51, checkpoint: 1, turn: 'left' })
  assert.equal(turn.dataset.visible, 'true')
  update({ elapsed: 19.56, checkpoint: 1, turn: 'left' })
  assert.equal(turn.dataset.visible, 'false')
  assert.equal(turn.dataset.direction, 'left', 'the arrow cannot flip right while fading out')
  assert.equal(notice.textContent, '')
  update({ elapsed: 20, checkpoint: 1, turn: 'right' })
  assert.equal(turn.dataset.direction, 'right')
  assert.equal(turn.dataset.visible, 'true')
  update({ elapsed: 20.1, checkpoint: 1 })
  assert.equal(turn.dataset.visible, 'false')
  assert.equal(turn.dataset.direction, 'right')
})

test('a checkpoint interrupts an arrow and a turn already passed never returns', t => {
  const { view, update } = mount(t)
  const turn = find(view, 'turn')
  update({ elapsed: 10, turn: 'right' })
  update({ elapsed: 10.1, checkpoint: 1, turn: 'right' })
  assert.equal(turn.dataset.visible, 'false')
  update({ elapsed: 11.2, checkpoint: 1 })
  assert.equal(turn.dataset.visible, 'false')
})

test('leaving the road shows an immediate warning and clears as soon as the car returns', t => {
  const { view, update } = mount(t)
  const notice = find(view, 'notice')
  update({ elapsed: 9, offTrack: true })
  assert.equal(notice.textContent, 'OFF TRACK')
  update({ elapsed: 18, offTrack: true, turn: 'left' })
  assert.equal(notice.textContent, 'OFF TRACK')
  assert.equal(find(view, 'turn').dataset.visible, 'false')
  update({ elapsed: 19 })
  assert.equal(notice.textContent, '')
})

test('a brief off-track warning cannot restart the same turn animation', t => {
  const { view, update } = mount(t)
  const turn = find(view, 'turn')
  update({ elapsed: 10, turn: 'left' })
  assert.equal(turn.dataset.visible, 'true')
  update({ elapsed: 10.1, turn: 'left', offTrack: true })
  update({ elapsed: 10.2, turn: 'left' })
  assert.equal(turn.dataset.visible, 'false')
})

test('each shift grade shows a fresh stamp and the last shift sets its expiry', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hud, view, update } = mount(t)
  const feedback = find(view, 'shift-feedback')
  update({ elapsed: 3 })
  for (const grade of ['excellent', 'great', 'good', 'okay', 'poor', 'horrible', 'perfect']) {
    hud.shift(grade)
    assert.equal(feedback.textContent, grade === 'okay' ? 'GOOD ENOUGH!' : `${grade.toUpperCase()} SHIFT!`)
    assert.equal(feedback.children[0].dataset.grade, grade)
  }
  const firstStamp = feedback.children[0]
  t.mock.timers.tick(850)
  hud.shift('perfect')
  assert.notEqual(feedback.children[0], firstStamp)
  t.mock.timers.tick(300)
  assert.equal(feedback.textContent, 'PERFECT SHIFT!')
  t.mock.timers.tick(850)
  assert.equal(feedback.textContent, '')
})

test('only a broken shift shows the piston while the rest of the live HUD is gone', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hud, view, update } = mount(t)
  const feedback = find(view, 'shift-feedback')
  update({ elapsed: 3 })
  hud.shift('horrible')
  assert.equal(find(feedback, 'broken-piston'), undefined)
  hud.hide()
  hud.brokenShift()
  assert.equal(find(view, 'live').getAttribute('aria-hidden'), 'true')
  assert.equal(feedback.textContent, '')
  assert.equal(find(feedback, 'shift-stamp'), undefined)
  assert.deepEqual(feedback.children, [find(feedback, 'broken-piston')])
  assert.equal(find(find(view, 'live'), 'broken-piston'), undefined)
  assert.match(find(feedback, 'broken-piston').src, /angry-broken-piston\.png$/)
  assert.equal(find(feedback, 'broken-piston').style.animationDuration, undefined)
  t.mock.timers.tick(800)
  assert.ok(find(feedback, 'broken-piston'))
  t.mock.timers.tick(350)
  assert.equal(feedback.children.length, 0)
  hud.brokenShift()
  hud.hide()
  assert.equal(feedback.children.length, 0)
  hud.brokenShift()
  hud.results({ outcome: 'engine', elapsed: 7, splits: [], topSpeed: 30, distance: 2160 })
  assert.equal(feedback.children.length, 0)
  assert.equal(find(view, 'result-title').textContent, 'ENGINE BLOWN')
})

test('shift feedback clears on reset or results and appears only while driving', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { hud, view, update } = mount(t)
  const feedback = find(view, 'shift-feedback')
  hud.shift('good')
  assert.equal(feedback.textContent, '')
  update({ elapsed: 3 })
  hud.shift('good')
  assert.equal(feedback.textContent, 'GOOD SHIFT!')
  hud.clearShift()
  assert.equal(feedback.textContent, '')
  hud.shift('excellent')
  hud.hide()
  assert.equal(feedback.textContent, '')
  update({ elapsed: 6 })
  hud.shift('poor')
  hud.results({ outcome: 'finish', elapsed: 7, splits: [], topSpeed: 30, distance: 2160 })
  assert.equal(feedback.textContent, '')
  hud.shift('perfect')
  assert.equal(feedback.textContent, '')
})

test('results show the outcome, cumulative splits and driving statistics until reset', t => {
  const { hud, view, update } = mount(t)
  const result = { elapsed: 63.18, splits: [19.25, 42.375], topSpeed: 30, distance: 2160 }
  const title = find(view, 'result-title'), body = find(view, 'results')
  for (const [outcome, label] of [['finish', 'FINISH'], ['wreck', 'WRECKED'], ['timeout', 'TIME UP'],
    ['falseStart', 'FALSE START'], ['engine', 'ENGINE BLOWN']]) {
    hud.results({ ...result, outcome })
    assert.equal(view.dataset.state, 'results')
    assert.equal(title.textContent, label)
    assert.equal(find(view, 'result-time').textContent, '0:00.000')
    const sounds = []
    for (let i = 0; i < 80; i++) {
      const sound = hud.advanceResults(.05)
      if (sound) sounds.push(sound)
      if (i === 12) assert.match(find(view, 'result-time').textContent, /^0:[1-5]/)
    }
    assert.ok(sounds.filter(sound => sound === 'count').length > 8)
    assert.equal(sounds.at(-1), 'done')
    assert.equal(hud.advanceResults(1), undefined)
    assert.match(body.textContent, /1:03\.180/)
    assert.match(body.textContent, /0:19\.250/)
    assert.match(body.textContent, /0:42\.375/)
    assert.match(body.textContent, /108 km\/h/)
    assert.match(body.textContent, /2\.16 km/)
    update({ elapsed: 70 })
    assert.equal(view.dataset.state, 'results')
    hud.hide()
    assert.equal(view.dataset.state, 'hidden')
    update()
    assert.equal(view.dataset.state, 'driving')
  }
})

test('track cards show a single distance even with two ways around the roundabout', () => {
  const first = createTrack(JSON.parse(readFileSync(new URL('../public/tracks/track-1-v1-draft.json', import.meta.url), 'utf8')))
  assert.equal(trackDistance(createRoute(first)), '2.29 km')
  assert.equal(trackDistance(createRoute(linear)), '1.48 km')
})
