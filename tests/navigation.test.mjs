import test from 'node:test'
import assert from 'node:assert/strict'
import { setMaxListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { PerspectiveCamera, Vector3 } from 'three'
import { Island } from '../src/map.ts'
import { Flight, stops } from '../src/navigation.ts'

const ring = JSON.parse(readFileSync('public/geo/boundary.json', 'utf8'))
const hills = new Island(new Int16Array(readFileSync('public/terrain/heights.bin').buffer), ring)
const plain = new Island(new Int16Array(1121 ** 2).fill(6600), ring)
const WIDTH = 1200, HEIGHT = 800
const middle = [WIDTH / 2, HEIGHT / 2]
globalThis.window = new EventTarget()
setMaxListeners(0, window)

function fly(view = {}, field = plain) {
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: WIDTH, clientHeight: HEIGHT, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }),
  })
  const camera = new PerspectiveCamera(60, WIDTH / HEIGHT, .25, 46000)
  const flight = new Flight(canvas, field, camera)
  flight.jump({ x: 825, z: -295, heading: 0, pitch: -40, height: 100, ...view })
  const send = (type, x, y, more) => canvas.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), {
    pointerId: 1, clientX: x, clientY: y, button: 0, ctrlKey: false, shiftKey: false, deltaMode: 0, ...more,
  }))
  const run = seconds => { for (let t = 0; t < seconds * 50 - .01; t++) flight.update(.02) }
  return {
    flight, send, run, view: flight.view,
    drag(from, to, more) {
      send('pointerdown', ...from, more)
      for (let i = 1; i <= 10; i++) send('pointermove', from[0] + (to[0] - from[0]) * i / 10, from[1] + (to[1] - from[1]) * i / 10, more)
      send('lostpointercapture', ...to, more)
      flight.update(0)
    },
    wheel(deltaY, [x, y] = middle, more) {
      send('wheel', x, y, { deltaY, ...more })
      run(1)
    },
    tap(code, shift = false) {
      flight.fast = shift
      flight.press(code)
      flight.release(code)
      flight.fast = false
      run(.5)
    },
    // Where a point of the ground appears on the screen.
    screen(point) {
      camera.updateMatrixWorld()
      const p = point.clone().project(camera)
      return [(p.x + 1) * WIDTH / 2, (1 - p.y) * HEIGHT / 2]
    },
    // The ground drawn at a pixel, found from the camera alone.
    under([x, y]) {
      camera.updateMatrixWorld()
      const ray = new Vector3(x / WIDTH * 2 - 1, 1 - y / HEIGHT * 2, .5).unproject(camera).sub(camera.position).normalize()
      const p = camera.position.clone()
      while (p.y > field.ground(p.x, p.z)) p.addScaledVector(ray, .02)
      return p
    },
  }
}

const near = (actual, expected, margin, text) =>
  assert.ok(Math.abs(actual - expected) <= margin, `${text ?? 'value'}: ${actual} is not within ${margin} of ${expected}`)

test('the arrow keys move like W, A, S and D without turning the view', () => {
  for (const [letter, arrow, x, z] of [['KeyW','ArrowUp',0,-1], ['KeyS','ArrowDown',0,1], ['KeyA','ArrowLeft',-1,0], ['KeyD','ArrowRight',1,0]]) {
    const ends = [letter, arrow].map(code => {
      const f = fly()
      f.tap(code)
      assert.equal(Math.sign(Math.round(f.view.x - 825)), x, code)
      assert.equal(Math.sign(Math.round(f.view.z + 295)), z, code)
      assert.deepEqual([f.view.heading, f.view.pitch, f.view.height], [0, -40, 100])
      return [f.view.x, f.view.z]
    })
    assert.deepEqual(ends[0], ends[1])
  }
})

test('every short press is the same step and a held key keeps moving', () => {
  const step = hold => {
    const f = fly()
    f.flight.press('KeyW')
    f.run(hold)
    f.flight.release('KeyW')
    f.run(1)
    return -295 - f.view.z
  }
  near(step(0), 13, .01)
  near(step(.1), step(0), .01)
  near(step(2), step(0) * 10, .01)
  const f = fly()
  for (let i = 0; i < 3; i++) { f.flight.press('KeyW'); f.flight.release('KeyW') }
  f.run(1)
  near(-295 - f.view.z, step(0) * 3, .01, 'three quick taps')
})

test('Shift speeds up movement and turns or tilts with the arrow keys', () => {
  const slow = fly(), quick = fly()
  slow.tap('KeyW')
  quick.tap('KeyW', true)
  near((quick.view.z + 295) / (slow.view.z + 295), 4.5, .01)
  const f = fly()
  f.tap('ArrowRight', true)
  near(f.view.heading, 15, .01)
  f.tap('ArrowLeft', true)
  near(f.view.heading, 0, .01)
  f.tap('ArrowUp', true)
  near(f.view.pitch, -30, .01)
  f.tap('ArrowDown', true)
  near(f.view.pitch, -40, .01)
  assert.deepEqual([f.view.x, f.view.z, f.view.height], [825, -295, 100])
})

test('turning with Shift does not speed up a step still being taken', () => {
  const f = fly()
  f.flight.press('KeyW')
  f.flight.release('KeyW')
  f.tap('ArrowUp', true)
  near(-295 - f.view.z, 13, .01)
})

test('a first frame stamped before the start leaves the opening view as it is', () => {
  const f = fly()
  f.flight.update(-.1)
  assert.deepEqual(f.view, { x: 825, z: -295, heading: 0, pitch: -40, height: 100 })
})

test('E and Q change the altitude alone', () => {
  const f = fly()
  f.tap('KeyE')
  assert.ok(f.view.height > 105)
  f.tap('KeyQ')
  near(f.view.height, 100, 1)
  assert.deepEqual([f.view.x, f.view.z, f.view.pitch], [825, -295, -40])
})

test('dragging keeps the ground under the pointer at every height', () => {
  for (const height of [10, 100, 1500, 12000]) for (const pitch of [-35, -60, -90]) {
    const f = fly({ height, pitch })
    const from = [500, 500], to = [700, 380]
    const point = f.under(from)
    f.drag(from, to)
    const [x, y] = f.screen(point)
    near(x, to[0], 3, `x at ${height} m`)
    near(y, to[1], 3, `y at ${height} m`)
    assert.deepEqual([f.view.heading, f.view.pitch], [0, pitch])
  }
  const f = fly({ ...stops[0], pitch: -45 }, hills)
  const point = f.under([400, 500])
  f.drag([400, 500], [650, 420])
  const [x, y] = f.screen(point)
  near(x, 650, 4, 'x over hills')
  near(y, 420, 4, 'y over hills')
})

test('dragging on foot or from the sky turns the view with the scene following the pointer', () => {
  for (const [view, from] of [[{ height: 1.75, pitch: 0 }, [600, 500]], [{ pitch: -10 }, [600, 100]]]) {
    const f = fly(view)
    f.drag(from, [from[0] + 100, from[1] + 50])
    near(f.view.heading, 352.5, .01)
    near(f.view.pitch, view.pitch + 3.75, .01)
    assert.deepEqual([f.view.x, f.view.z], [825, -295])
  }
})

test('dragging with the right button or a modifier orbits the center of the view', () => {
  for (const more of [{ button: 2 }, { button: 1 }, { ctrlKey: true }, { shiftKey: true }]) {
    const f = fly()
    const point = f.under(middle)
    f.drag([500, 400], [620, 460], more)
    assert.ok(f.view.heading > 15 && f.view.heading < 30, 'right turns clockwise')
    assert.ok(f.view.pitch < -45, 'down looks further down')
    const [x, y] = f.screen(point)
    near(x, middle[0], 2, 'x')
    near(y, middle[1], 2, 'y')
  }
})

test('the view tilts from above the horizon to straight down by mouse and by keys', () => {
  const mouse = fly({ pitch: -16 })
  mouse.drag([600, 100], [600, 700], { button: 2 })
  assert.equal(mouse.view.pitch, -90)
  mouse.drag([600, 700], [600, 60], { button: 2 })
  assert.ok(mouse.view.pitch > 0)
  assert.ok(mouse.view.height > 2, 'a tilt never lands')
  const keys = fly({ pitch: 0 })
  for (let i = 0; i < 9; i++) keys.tap('ArrowDown', true)
  assert.equal(keys.view.pitch, -90)
  for (let i = 0; i < 9; i++) keys.tap('ArrowUp', true)
  near(keys.view.pitch, 0, .01)
})

test('the wheel zooms toward the point under the pointer and back', () => {
  for (const height of [30, 400, 9000]) {
    const f = fly({ height })
    const spot = [800, 550]
    const point = f.under(spot)
    f.wheel(-300, spot)
    assert.ok(f.view.height < height * .75)
    const [x, y] = f.screen(point)
    near(x, spot[0], 4, 'x')
    near(y, spot[1], 4, 'y')
    f.wheel(300, spot)
    near(f.view.height, height, height * .02)
    near(f.view.x, 825, height * .02)
    assert.deepEqual([f.view.heading, f.view.pitch], [0, -40])
  }
})

test('zooming with the pointer in the sky goes ahead and never turns back', () => {
  const f = fly({ pitch: 0 })
  f.wheel(-100, [600, 50])
  assert.ok(f.view.z < -295)
  assert.ok(f.view.height < 100)
  near(f.view.x, 825, .01)
})

test('zooming out to the limit keeps the point under the pointer on the screen', () => {
  const f = fly({ ...stops[0] }, hills)
  const point = f.under(middle)
  for (let i = 0; i < 40; i++) f.wheel(300)
  assert.ok(f.view.height > 20000)
  const [x, y] = f.screen(point)
  assert.ok(x > 0 && x < WIDTH && y > 0 && y < HEIGHT, `${x}, ${y}`)
})

test('zooming in ends on foot and zooming out takes off again', () => {
  const f = fly()
  for (let i = 0; i < 30; i++) f.wheel(-300)
  assert.equal(f.view.height, 1.75)
  for (let i = 0; i < 5; i++) f.wheel(300)
  assert.ok(f.view.height > 5)
})

test('two fingers pinch to zoom, twist to turn and slide to tilt', () => {
  function fingers(...steps) {
    const f = fly()
    const move = (type, [a, b]) => { f.send(type, ...a, { pointerId: 1 }); f.send(type, ...b, { pointerId: 2 }) }
    move('pointerdown', steps[0])
    const [from, to] = steps
    for (let i = 1; i <= 20; i++) move('pointermove', from.map((p, k) => p.map((n, j) => n + (to[k][j] - n) * i / 20)))
    f.run(1)
    return f.view
  }
  const spread = fingers([[550, 400], [650, 400]], [[450, 400], [750, 400]])
  assert.ok(spread.height < 50)
  near(spread.heading, 0, .01)
  assert.equal(spread.pitch, -40)
  const twisted = fingers([[500, 400], [700, 400]], [[530, 330], [670, 470]])
  assert.ok(twisted.heading > 300 && twisted.heading < 345, `clockwise fingers turn the map clockwise: ${twisted.heading}`)
  const slid = fingers([[500, 400], [700, 400]], [[500, 300], [700, 300]])
  assert.ok(slid.pitch > -30, 'sliding up looks to the horizon')
  near(slid.heading, 0, .01)
})

test('a finger left on the screen after a pinch drags the map from where it is', () => {
  const f = fly()
  f.send('pointerdown', 500, 500, { pointerId: 1 })
  f.send('pointerdown', 700, 500, { pointerId: 2 })
  f.send('lostpointercapture', 700, 500, { pointerId: 2 })
  const point = f.under([500, 500])
  f.send('pointermove', 600, 550, { pointerId: 1 })
  f.flight.update(0)
  const [x, y] = f.screen(point)
  near(x, 600, 2)
  near(y, 550, 2)
})
