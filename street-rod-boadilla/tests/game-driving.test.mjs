import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createCourse, createDrive, requestShift, sampleCar, stepDrive } from '../src/game/course.ts'
import { drivingControls } from '../src/game/controls.ts'
import { shiftIndicator } from '../src/game/shift-indicator.ts'
import { dialAngle, drivingInstruments } from '../src/game/instruments.ts'
import { createTrack } from '../src/track.ts'

const track = createTrack(JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')))
const course = createCourse(track)
const dt = 1 / 120

test('both instruments use a centered 264 degree sweep, clamping only the displayed angle', () => {
  for (const [maximum, samples] of [
    [240, [[0, -132], [120, 0], [220, 110], [240, 132]]],
    [10000, [[900, -108.24], [5000, 0], [7700, 71.28], [10000, 132], [11285, 132], [0, -132]]],
  ]) {
    for (const [value, expected] of samples) assert.ok(Math.abs(dialAngle(value, maximum) - expected) < .001)
  }
})

test('steering changes the heading and leaves the route freely', () => {
  const straight = createDrive(course)
  const left = createDrive(course)
  const right = createDrive(course)
  for (const drive of [straight, left, right]) requestShift(drive, 1)
  for (let i = 0; i < 360; i++) {
    stepDrive(course, straight, { throttle: true, brake: false, steer: 0 }, dt)
    stepDrive(course, left, { throttle: true, brake: false, steer: -1 }, dt)
    stepDrive(course, right, { throttle: true, brake: false, steer: 1 }, dt)
  }
  const center = sampleCar(straight)
  for (const [drive, side] of [[left, -1], [right, 1]]) {
    const { point, forward } = sampleCar(drive)
    const lateral = (point[1] - center.point[1]) * center.forward[0] - (point[0] - center.point[0]) * center.forward[1]
    assert.ok(lateral * side > 6, 'The car can steer beyond the road edge')
    assert.notDeepEqual(forward, center.forward)
    const heading = drive.heading
    for (let i = 0; i < 240; i++) stepDrive(course, drive, { throttle: true, brake: false, steer: 0 }, dt)
    assert.ok(Math.abs(drive.heading - heading) < .3, 'Releasing steering does not snap back to the route')
  }
})

test('the driving view suppresses the context menu and keeps driving keys independent', () => {
  const lifecycle = new AbortController()
  const original = [globalThis.window, globalThis.document]
  Object.assign(globalThis, { window: new EventTarget(), document: new EventTarget() })
  const inputs = []
  const canvas = new EventTarget()
  try {
    const controls = drivingControls(canvas, lifecycle.signal, {
      acceptsKeys: () => true, escape: () => {}, inputChanged: input => inputs.push(input),
    })
    assert.equal(send(canvas, 'contextmenu'), false)
    const key = type => window.dispatchEvent(Object.assign(new Event(type), { code: 'KeyW' }))
    key('keydown')
    key('keydown')
    key('keyup')
    key('keydown')
    controls.clear()
    assert.deepEqual(inputs.map(i => i.throttle), [true, false, true, false])
  } finally {
    lifecycle.abort()
    Object.assign(globalThis, { window: original[0], document: original[1] })
  }
})

function send(target, type, clientX = 0, clientY = 0, fields = {}) {
  return target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }),
    { button: type === 'pointermove' ? -1 : 0, buttons: type.endsWith('up') ? 0 : 1,
      pointerId: 1, pointerType: 'mouse', clientX, clientY, ...fields }))
}

function mockDocument(t) {
  class Element extends EventTarget {
    children = []
    style = Object.defineProperty({}, 'setProperty', { value(name, value) { this[name] = value } })
    attributes = {}
    classList = new Set()
    constructor() {
      super()
      this.classList.toggle = (name, value) => value ? this.classList.add(name) : this.classList.delete(name)
      this.classList.remove = name => this.classList.delete(name)
    }
    append(...children) { this.children.push(...children) }
    insertBefore(child, target) { this.children.splice(this.children.indexOf(target), 0, child) }
    setAttribute(name, value) { this.attributes[name] = value }
    querySelector(selector) {
      assert.equal(selector, 'svg')
      return { getBoundingClientRect: () => ({ left: 500, top: 300, width: 400, height: 200 }) }
    }
    setPointerCapture(id) { this.captured = id }
    hasPointerCapture(id) { return this.captured === id }
    releasePointerCapture(id) { this.captured = undefined }
  }
  const original = [globalThis.window, globalThis.document]
  const lifecycle = new AbortController()
  t.after(() => {
    lifecycle.abort()
    Object.assign(globalThis, { window: original[0], document: original[1] })
  })
  Object.assign(globalThis, { window: new EventTarget(), document: Object.assign(new EventTarget(), {
    createElement: () => new Element(),
  }) })
  return { host: new Element(), canvas: new Element(), lifecycle }
}

test('the cluster exposes independent speed and RPM meters, shift light and failure warning', t => {
  const { host } = mockDocument(t)
  const show = drivingInstruments(host)
  const [speed, tach, status] = host.children
  const lamp = tach.children.find(child => child.className === 'srb-game-shift-light')
  const needle = tach.children.find(child => child.className === 'srb-game-dial-needle')
  assert.ok(tach.children.indexOf(lamp) < tach.children.indexOf(needle))
  const state = { gear: -1, time: 0, damage: 0, limiter: false, failed: false }
  show(39, 7000, state)
  assert.equal(speed.attributes.role, 'meter')
  assert.equal(tach.attributes.role, 'meter')
  assert.equal(speed.attributes['aria-valuetext'], '39 km/h')
  assert.equal(tach.attributes['aria-valuetext'], '7000 RPM')
  assert.equal(tach.children.filter(child => child.className === 'srb-game-dial-number').length, 11)
  assert.equal(lamp.classList.has('is-lit'), false)
  show(60, 7000, { ...state, gear: 1, time: 1 })
  assert.equal(lamp.classList.has('is-lit'), true)
  show(40, 0, { ...state, time: 2, failed: true, damage: 1 })
  assert.equal(status.textContent, 'Engine failure')
  show(0, 900, state)
  assert.equal(status.textContent, '')
  assert.equal(tach.attributes['aria-valuenow'], '900')
})

function shifter(t) {
  const { host, canvas, lifecycle } = mockDocument(t)
  const state = { gear: 0, rpm: 7000, enabled: true, blocked: undefined, events: [] }
  const indicator = shiftIndicator(host, lifecycle.signal, {
    canvas, gear: () => state.gear, forecastRpm: () => state.rpm, acceptsShift: () => state.enabled,
    canEngage: gear => gear !== state.blocked,
    shift: gear => { state.gear = gear; state.events.push(gear) },
    clutch: held => state.events.push(held),
  })
  const frame = host.children[0]
  const lever = frame.children.at(-1)
  // The round knob sits 16% of the gate height above the shaft's pivot.
  lever.children[0].getBoundingClientRect = () => ({
    left: 500 + 4 * parseFloat(lever.style.left) - 24,
    top: 300 + 2 * parseFloat(lever.style.top) - 56,
    width: 48, height: 48,
  })
  const pickup = () => {
    const [x, y] = positions[state.gear]
    send(canvas, 'pointermove', x, y - 32)
    assert.ok(frame.classList.has('is-grabbed'))
  }
  const candidate = () => frame.children.find(child => child.classList.has('is-candidate'))?.textContent
  return { lifecycle, state, indicator, frame, lever, canvas, candidate, pickup }
}

// A 400 by 200 gate positioned at (500, 300). The press can start anywhere on the road.
const positions = {
  1: [600, 364], 3: [720, 364], 5: [840, 364],
  0: [720, 416],
  2: [600, 468], 4: [720, 468], [-1]: [840, 468],
}
const gearLabel = gear => gear === -1 ? 'R' : String(gear || 'N')

test('a left hold opens the clutch but crossing gears before touching the knob cannot shift', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  send(canvas, 'pointerdown', ...positions[1])
  assert.equal(frame.hidden, false)
  assert.deepEqual(state.events, [true])
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  // Another pointer, the shaft and a corner outside the circular grip all miss.
  send(canvas, 'pointermove', 720, 384, { pointerId: 2 })
  for (const point of [positions[0], [740, 364], positions[2], positions[5]]) {
    send(canvas, 'pointermove', ...point)
    assert.equal(frame.classList.has('is-grabbed'), false)
    assert.equal(candidate(), undefined)
    assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  }
  send(canvas, 'pointerup', ...positions[5])
  assert.deepEqual(state.events, [true, false])
  assert.equal(frame.hidden, true)
})

test('a rim grip tracks the crossbar and the shaft stays in its slot through small deviations', t => {
  const { state, frame, lever, canvas, indicator, candidate } = shifter(t)
  send(canvas, 'pointerdown')
  send(canvas, 'pointermove', 730, 378)
  assert.ok(frame.classList.has('is-grabbed'))
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 682, 358)
  indicator.refresh()
  assert.deepEqual(lever.style, { left: '43%', top: '58%' })
  for (const [x, y, top] of [[612, 360, 49], [603, 350, 44], [620, 340, 39], [610, 332, 35]]) {
    send(canvas, 'pointermove', x, y)
    assert.deepEqual(lever.style, { left: '25%', top: top + '%' })
  }
  send(canvas, 'pointermove', 610, 326)
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  assert.equal(candidate(), '1')
  send(canvas, 'pointerup', 610, 326)
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.classList.has('is-grabbed'), false)
  send(canvas, 'pointerdown')
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  send(canvas, 'pointerup', ...positions[4])
  assert.equal(state.gear, 1)
})

test('the neutral bar tracks continuously between fifth and reverse', t => {
  const { state, canvas, lever, pickup, candidate } = shifter(t)
  state.gear = 3
  send(canvas, 'pointerdown')
  pickup()
  for (const x of [600, 621, 710, 720, 734, 805, 840]) {
    send(canvas, 'pointermove', x, 384)
    assert.deepEqual(lever.style, { left: (x - 500) / 4 + '%', top: '58%' })
    assert.equal(candidate(), 'N')
  }
  send(canvas, 'pointermove', 840, 395)
  assert.deepEqual(lever.style, { left: '85%', top: '63.5%' })
  send(canvas, 'pointerup', 840, 395)
  assert.deepEqual(state.events, [true, 0, false])
})

test('grabbing the upper rim does not change gears or mask a direct drop on a different slot', t => {
  const { state, canvas, frame, candidate } = shifter(t)
  for (const [from, to] of [[2, 2], [2, 3], [3, 0]]) {
    state.gear = from
    send(canvas, 'pointerdown')
    const [x, y] = positions[from]
    send(canvas, 'pointermove', x, y - 52)
    assert.ok(frame.classList.has('is-grabbed'))
    const target = from === to ? [x, y - 52] : positions[to]
    send(canvas, 'pointermove', ...target)
    assert.equal(candidate(), from === to ? undefined : String(to || 'N'))
    send(canvas, 'pointerup', ...target)
    assert.equal(state.gear, to)
  }
})

test('after pickup a single move and release selects any gear from any other', t => {
  const { state, indicator, frame, lever, canvas, candidate, pickup } = shifter(t)
  const gears = Object.keys(positions).map(Number)
  for (const from of gears) {
    for (const to of gears) {
      const [x, y] = positions[to]
      state.gear = from
      state.events = []
      indicator.refresh()
      assert.equal(frame.hidden, true)
      assert.equal(send(canvas, 'pointerdown', 130, 170), false)
      assert.equal(canvas.captured, 1)
      assert.equal(frame.hidden, false)
      assert.equal(frame.children.find(child => child.classList.has('is-engaged')).textContent, gearLabel(from))
      pickup()
      send(canvas, 'pointermove', x, y)
      assert.deepEqual(state.events, [true])
      assert.equal(state.gear, from)
      assert.equal(candidate(), from === to ? undefined : gearLabel(to))
      // The grip follows the cursor right until release. Only then should it seat.
      const seated = { left: (x - 500) / 4 + '%', top: (y - 300) / 2 + '%' }
      assert.deepEqual(lever.style, { ...seated, top: Math.min(84, (y - 300) / 2 + 16) + '%' })
      send(canvas, 'pointerup', x, y)
      send(window, 'mouseup', x, y)
      assert.deepEqual(lever.style, seated)
      assert.deepEqual(state.events, from === to ? [true, false] : [true, to, false])
      assert.equal(state.gear, to)
      assert.equal(canvas.captured, undefined)
      assert.equal(frame.hidden, true)
    }
  }
})

test('the release position wins, including labels, wide slots and the full neutral bar', t => {
  const { state, frame, canvas, pickup, lever } = shifter(t)
  for (const label of frame.children.slice(0, -1)) {
    const x = 500 + 4 * parseFloat(label.style.left)
    const y = 300 + 2 * parseFloat(label.style.top)
    send(canvas, 'pointerdown')
    pickup()
    send(canvas, 'pointermove', ...positions[4])
    send(canvas, 'pointerup', x, y)
    assert.equal(gearLabel(state.gear), label.textContent)
    const seated = { ...lever.style }
    send(canvas, 'pointerdown')
    pickup()
    send(canvas, 'pointermove', x, y)
    // The N label sits at the left end of the bar. The detent is in the middle.
    assert.deepEqual(lever.style, label.textContent === 'N' ? { left: '25%', top: '58%' } : seated)
    send(canvas, 'pointerup', x, y)
  }
  for (const [x, y, gear] of [[830, 416, 0], [634, 320, 1], [755, 485, 4], [570, 416, 0]]) {
    send(canvas, 'pointerdown', x, y)
    pickup()
    send(canvas, 'pointerup', x, y)
    assert.equal(state.gear, gear)
  }
})

test('empty and off-plate drops keep the previously engaged gear', t => {
  const { state, canvas, candidate, frame, pickup, lever } = shifter(t)
  state.gear = 4
  for (const [x, y] of [[780, 468], [50, 50], [950, 416], [600, 510], [504, 320], [896, 330], [504, 416]]) {
    send(canvas, 'pointerdown')
    pickup()
    send(canvas, 'pointermove', ...positions[1])
    const lastPosition = { ...lever.style }
    send(canvas, 'pointermove', x, y)
    assert.equal(candidate(), undefined)
    assert.deepEqual(lever.style, lastPosition)
    send(canvas, 'pointerup', x, y)
    assert.equal(state.gear, 4)
    assert.deepEqual(lever.style, { left: '55%', top: '84%' })
    assert.equal(frame.hidden, true)
  }
})

test('a locked reverse slot cannot engage and refreshes as the car slows down', t => {
  const { state, indicator, canvas, frame, pickup } = shifter(t)
  state.gear = 2
  state.blocked = -1
  for (const stop of [false, true]) {
    send(canvas, 'pointerdown')
    pickup()
    send(canvas, 'pointermove', ...positions[-1])
    assert.ok(frame.classList.has('is-blocked'))
    if (stop) {
      state.blocked = undefined
      indicator.refresh()
      assert.ok(!frame.classList.has('is-blocked'))
    }
    send(canvas, 'pointerup', ...positions[-1])
    assert.equal(state.gear, stop ? -1 : 2)
  }
})

test('a dangerous direct downshift warns without blocking release', t => {
  const { state, indicator, canvas, frame, pickup } = shifter(t)
  state.gear = 5
  send(canvas, 'pointerdown')
  pickup()
  send(canvas, 'pointermove', ...positions[2])
  assert.equal(frame.classList.has('is-hazardous'), false)
  state.rpm = 11285
  indicator.refresh()
  assert.equal(frame.classList.has('is-hazardous'), true)
  send(window, 'mouseup', ...positions[2])
  assert.deepEqual(state.events, [true, 2, false])
  assert.equal(frame.hidden, true)
})

test('only a left mouse press while driving opens the clutch and every cancellation releases it once', t => {
  const { state, indicator, frame, canvas, lifecycle, pickup } = shifter(t)
  send(canvas, 'pointerdown', 0, 0, { button: 2, buttons: 2 })
  send(canvas, 'pointerdown', 0, 0, { pointerType: 'touch' })
  state.enabled = false
  send(canvas, 'pointerdown')
  assert.deepEqual(state.events, [])
  assert.equal(frame.hidden, true)
  for (const cancel of [
    () => send(window, 'blur'), () => send(document, 'visibilitychange'),
    () => send(canvas, 'pointercancel'), () => send(canvas, 'lostpointercapture'),
    () => send(window, 'keydown', 0, 0, { code: 'Escape' }),
    () => send(canvas, 'pointermove', ...positions[3], { buttons: 0, button: -1 }),
    () => { state.enabled = false }, indicator.clear, () => lifecycle.abort(),
  ]) {
    state.enabled = true
    state.events = []
    send(canvas, 'pointerdown')
    pickup()
    send(canvas, 'pointermove', ...positions[3])
    cancel()
    send(canvas, 'pointerup', ...positions[3])
    send(window, 'mouseup', ...positions[3])
    assert.deepEqual(state.events, [true, false])
    assert.equal(canvas.captured, undefined)
    assert.equal(frame.hidden, true)
    assert.equal(state.gear, 0)
  }
})

test('releasing the left button engages the gear even with the right button still held', t => {
  const { state, frame, canvas, pickup } = shifter(t)
  send(canvas, 'pointerdown')
  pickup()
  send(canvas, 'pointermove', ...positions[1], { buttons: 3 })
  send(canvas, 'pointermove', ...positions[1], { button: 0, buttons: 2 })
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.hidden, true)
})
