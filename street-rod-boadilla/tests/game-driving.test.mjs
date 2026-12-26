import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { carPhysics } from '../src/game/car-physics.ts'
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

test('the Torino gets a 320 km/h scale while the hatch keeps its original maximum', t => {
  const { host } = mockDocument(t)
  for (const [model, maximum] of [['hatch', 240], ['torino', 320]]) {
    host.children = []
    const show = drivingInstruments(host, model)
    const [speed] = host.children
    assert.equal(speed.attributes['aria-valuemax'], String(maximum))
    assert.equal(speed.children.filter(child => child.className === 'srb-game-dial-number').at(-1).textContent, String(maximum))
    show(maximum * .75, 900, { gear: 5, time: 0, damage: 0, limiter: false, failed: false })
    assert.equal(speed.attributes['aria-valuenow'], String(maximum * .75))
    const needle = speed.children.find(child => child.className === 'srb-game-dial-needle')
    assert.equal(needle.style.rotate, '66deg')
  }
})

test('the redline, shift light and over-rev warning use the selected engine’s limits', t => {
  const { host } = mockDocument(t)
  for (const model of ['hatch', 'torino']) {
    host.children = []
    const show = drivingInstruments(host, model)
    const [, tach, status] = host.children
    const lamp = tach.children.find(child => child.className === 'srb-game-shift-light')
    const { maxRpm, mechanicalRpm, shiftLampRpm } = carPhysics[model]
    assert.equal(tach.style['--redline'], `${dialAngle(maxRpm, 10000)}deg`)
    const state = { gear: 2, time: 0, damage: 0, limiter: false, failed: false }
    show(60, shiftLampRpm - 1, state)
    assert.equal(lamp.classList.has('is-lit'), false)
    show(60, shiftLampRpm, { ...state, time: 1 })
    assert.equal(lamp.classList.has('is-lit'), true)
    show(60, mechanicalRpm, { ...state, time: 2 })
    assert.equal(status.textContent, '')
    show(60, mechanicalRpm + 1, { ...state, time: 3 })
    assert.equal(status.textContent, 'Engine over-rev')
    show(60, maxRpm - 50, { ...state, time: 4, limiter: true })
    assert.equal(status.textContent, 'Engine over-rev')
  }
})

function shifter(t, mechanicalRpm) {
  const { host, canvas, lifecycle } = mockDocument(t)
  const state = { gear: 0, rpm: 7000, enabled: true, blocked: undefined, events: [] }
  const indicator = shiftIndicator(host, lifecycle.signal, {
    canvas, gear: () => state.gear, forecastRpm: () => state.rpm, acceptsShift: () => state.enabled,
    mechanicalRpm,
    canEngage: gear => gear !== state.blocked,
    shift: gear => { state.gear = gear; state.events.push(gear) },
    clutch: held => state.events.push(held),
  })
  const frame = host.children[0]
  const lever = frame.children.at(-1)
  const candidate = () => frame.children.find(child => child.classList.has('is-candidate'))?.textContent
  return { lifecycle, state, indicator, frame, lever, canvas, candidate }
}

// Reference mouse positions in CSS pixels. The board keeps its own percentage layout.
const positions = {
  1: [168, 176], 3: [200, 176], 5: [232, 176],
  0: [200, 200],
  2: [168, 224], 4: [200, 224], [-1]: [232, 224],
}
const gearLabel = gear => gear === -1 ? 'R' : String(gear || 'N')

test('second to third catches short diagonals, curved strokes and both edges of the centre magnet', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  const diagonal = Array.from({ length: 22 }, (_, i) => [i + 1, -2 * (i + 1)])
  for (const path of [
    [[22, -44]], diagonal,
    [[0, -16], [14, -23], [23, -35], [26, -42]],
    [[1, -23], [11, -25], [11, -41]],
    [[0, -24], [54, -24], [53, -41]],
  ]) {
    state.gear = 2
    state.events = []
    send(canvas, 'pointerdown', 200, 200)
    for (const [x, y] of path) send(canvas, 'pointermove', 200 + x, 200 + y)
    assert.equal(candidate(), '3', JSON.stringify(path))
    assert.deepEqual(lever.style, { left: '55%', top: '32%' })
    assert.deepEqual(state.events, [true])
    const [x, y] = path.at(-1)
    send(canvas, 'pointerup', 200 + x, 200 + y)
    assert.deepEqual(state.events, [true, 3, false])
  }
})

test('short gestures distinguish a straight downshift, the outer slots and neutral jitter', t => {
  const { state, canvas, candidate } = shifter(t)
  for (const [from, to, path] of [
    [2, 1, [[3, -22], [4, -43]]],
    [4, 5, [[0, -16], [18, -23], [35, -35], [37, -45]]],
    [1, 5, [[0, 24], [60, 24], [62, 1]]],
    [5, 2, [[0, 24], [-61, 24], [-62, 44]]],
    [0, -1, [[32, 1], [32, 18]]],
    [0, 0, [[2, -2], [4, -3], [3, 0]]],
  ]) {
    state.gear = from
    state.events = []
    send(canvas, 'pointerdown', 200, 200)
    for (const [x, y] of path) send(canvas, 'pointermove', 200 + x, 200 + y)
    assert.equal(candidate(), from === to ? undefined : gearLabel(to), `${from} to ${to}`)
    const [x, y] = path.at(-1)
    send(canvas, 'pointerup', 200 + x, 200 + y)
    assert.deepEqual(state.events, from === to ? [true, false] : [true, to, false])
  }
})

test('a left hold grabs the lever at the current gear from anywhere on the road', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  send(canvas, 'pointerdown', 130, 170)
  assert.equal(frame.hidden, false)
  assert.ok(frame.classList.has('is-grabbed'))
  assert.deepEqual(state.events, [true])
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 720, 384, { pointerId: 2 })
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 10, 170)
  assert.deepEqual(lever.style, { left: '25%', top: '58%' })
  send(canvas, 'pointermove', 10, 118)
  assert.equal(candidate(), '1')
  send(canvas, 'pointerup', 10, 118)
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.hidden, true)
})

test('the H gate keeps the lever in its branch until it reaches the crossbar', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  state.gear = 1
  send(canvas, 'pointerdown', 200, 200)
  send(canvas, 'pointermove', 360, 200)
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  send(canvas, 'pointermove', 378, 203)
  send(canvas, 'pointermove', 378, 200)
  assert.deepEqual(lever.style, { left: '25%', top: '32%' })
  send(canvas, 'pointermove', 382, 212)
  assert.deepEqual(lever.style, { left: '25%', top: '45%' })
  assert.equal(candidate(), 'N')
  send(canvas, 'pointermove', 382, 224)
  send(canvas, 'pointermove', 408, 224)
  assert.deepEqual(lever.style, { left: '55%', top: '58%' })
  send(canvas, 'pointermove', 411, 236)
  assert.deepEqual(lever.style, { left: '55%', top: '71%' })
  assert.equal(candidate(), 'N')
  send(canvas, 'pointerup', 411, 240)
  assert.deepEqual(state.events, [true, 4, false])
  assert.equal(frame.classList.has('is-grabbed'), false)
})

test('a sideways stroke from either side snaps to the middle without precise alignment', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  for (const [from, direction] of [[1, 1], [5, -1]]) {
    for (const distance of [10, 57]) {
      state.gear = from
      send(canvas, 'pointerdown', 250, 200)
      send(canvas, 'pointermove', 250, 220)
      const x = 250 + direction * distance
      send(canvas, 'pointermove', x, 224)
      assert.deepEqual(lever.style, { left: '55%', top: '58%' })
      send(canvas, 'pointermove', x, 242)
      assert.equal(candidate(), '4')
      send(canvas, 'pointerup', x, 242)
      assert.equal(state.gear, 4)
    }
  }
})

test('release selects neutral up to 14 pixels from the crossbar and engages a gear past it', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  for (const direction of [-1, 1]) {
    const gear = direction < 0 ? 3 : 4
    for (const distance of [13, 14, 15]) {
      state.gear = 0
      state.events = []
      send(canvas, 'pointerdown', 200, 200)
      send(canvas, 'pointermove', 200, 200 + direction * distance)
      const visibleTravel = distance > 14 ? 26 : 26 * (distance / 24)
      assert.deepEqual(lever.style, { left: '55%', top: 58 + direction * visibleTravel + '%' })
      assert.equal(candidate(), distance > 14 ? String(gear) : undefined)
      assert.equal(state.gear, 0)
      send(canvas, 'pointerup', 200, 200 + direction * distance)
      assert.deepEqual(state.events, distance > 14 ? [true, gear, false] : [true, false])
    }
  }
})

test('both axes reverse immediately after overshooting their stops', t => {
  const { state, canvas, lever, candidate } = shifter(t)
  send(canvas, 'pointerdown', 200, 200)
  send(canvas, 'pointermove', 900, 200)
  assert.deepEqual(lever.style, { left: '85%', top: '58%' })
  send(canvas, 'pointermove', 892, 200)
  assert.deepEqual(lever.style, { left: '77.5%', top: '58%' })
  send(canvas, 'pointermove', 892, 80)
  assert.deepEqual(lever.style, { left: '85%', top: '32%' })
  send(canvas, 'pointermove', 892, 88)
  assert.deepEqual(lever.style, { left: '85%', top: '32%' })
  assert.equal(candidate(), '5')
  send(canvas, 'pointermove', 892, 92)
  assert.deepEqual(lever.style, { left: '85%', top: '45%' })
  send(canvas, 'pointermove', 892, 200)
  assert.deepEqual(lever.style, { left: '85%', top: '84%' })
  send(canvas, 'pointerup', 892, 200)
  assert.deepEqual(state.events, [true, -1, false])
})

test('releasing without moving preserves each gear and a new gesture can reach every gear', t => {
  const { state, frame, lever, canvas, candidate } = shifter(t)
  const gears = Object.keys(positions).map(Number)
  for (const from of gears) {
    for (const to of gears) {
      const [fromX, fromY] = positions[from]
      const [toX, toY] = positions[to]
      state.gear = from
      state.events = []
      assert.equal(send(canvas, 'pointerdown', 250, 250), false)
      assert.equal(canvas.captured, 1)
      assert.equal(frame.hidden, false)
      assert.equal(frame.children.find(child => child.classList.has('is-engaged')).textContent, gearLabel(from))
      const x = 250 + (toX - fromX)
      const neutral = 250 + (positions[0][1] - fromY)
      const y = 250 + (toY - fromY)
      if (from !== to) {
        send(canvas, 'pointermove', 250, neutral)
        send(canvas, 'pointermove', x, neutral)
        send(canvas, 'pointermove', x, y)
      }
      assert.equal(candidate(), from === to ? undefined : gearLabel(to))
      assert.deepEqual(state.events, [true])
      send(canvas, 'pointerup', x, y)
      send(window, 'mouseup', x, y)
      assert.deepEqual(lever.style, { left: 55 + (toX - 200) / 32 * 30 + '%', top: 58 + (toY - 200) / 24 * 26 + '%' })
      assert.deepEqual(state.events, from === to ? [true, false] : [true, to, false])
      assert.equal(canvas.captured, undefined)
      assert.equal(frame.hidden, true)
    }
  }
})

test('a locked reverse slot cannot engage and refreshes as the car slows down', t => {
  const { state, indicator, canvas, frame } = shifter(t)
  state.gear = 2
  state.blocked = -1
  for (const stop of [false, true]) {
    send(canvas, 'pointerdown', ...positions[2])
    send(canvas, 'pointermove', positions[2][0], positions[0][1])
    send(canvas, 'pointermove', positions[-1][0], positions[0][1])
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

test('a dangerous downshift warns without blocking release', t => {
  const { state, indicator, canvas, frame } = shifter(t)
  state.gear = 5
  send(canvas, 'pointerdown', ...positions[5])
  send(canvas, 'pointermove', positions[5][0], positions[0][1])
  send(canvas, 'pointermove', positions[2][0], positions[0][1])
  send(canvas, 'pointermove', ...positions[2])
  assert.equal(frame.classList.has('is-hazardous'), false)
  state.rpm = 11285
  indicator.refresh()
  assert.equal(frame.classList.has('is-hazardous'), true)
  send(window, 'mouseup', ...positions[2])
  assert.deepEqual(state.events, [true, 2, false])
  assert.equal(frame.hidden, true)
})

test('the shifter uses the selected car’s mechanical limit and refreshes it during a grab', t => {
  let threshold = 6500
  const { state, indicator, canvas, frame } = shifter(t, () => threshold)
  state.rpm = 6700
  send(canvas, 'pointerdown', ...positions[0])
  send(canvas, 'pointermove', ...positions[3])
  assert.equal(frame.classList.has('is-hazardous'), true)
  threshold = 6700
  indicator.refresh()
  assert.equal(frame.classList.has('is-hazardous'), false)
})

test('only a left mouse press while driving opens the clutch and every cancellation releases it once', t => {
  const { state, indicator, frame, canvas, lifecycle } = shifter(t)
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
    send(canvas, 'pointerdown', ...positions[0])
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
  const { state, frame, canvas } = shifter(t)
  send(canvas, 'pointerdown', ...positions[0])
  send(canvas, 'pointermove', positions[1][0], positions[0][1])
  send(canvas, 'pointermove', ...positions[1], { buttons: 3 })
  send(canvas, 'pointermove', ...positions[1], { button: 0, buttons: 2 })
  assert.deepEqual(state.events, [true, 1, false])
  assert.equal(frame.hidden, true)
})
