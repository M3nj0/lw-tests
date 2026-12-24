import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, footprint } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createWallEffects } from '../src/game/wall-effects.ts'
import { createWallMarks } from '../src/game/wall-marks.ts'

const dt = 1 / 120, degrees = 180 / Math.PI
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }

// Drive into a wall along the x axis from negative z, with or without the effects watching. A low wall stands in pieces.
function rub(angle, kmh, { seconds = 2, input = coast, watch = true, pieces = 1, skins = new Map() } = {}) {
  const obstacles = createObstacles(), heading = angle / degrees, speed = kmh / 3.6, group = obstacles.run(), ids = []
  for (let i = 0; i < pieces; i++) ids.push(obstacles.add({ kind: 'wall', at: [-200 + 800 * i / pieces, 0], to: [-200 + 800 * (i + 1) / pieces, 0], radius: .15, base: 0, bottom: 0, top: 9, run: group }))
  const away = footprint.length * Math.sin(heading) + footprint.width * Math.cos(heading) + .2 + speed * Math.sin(heading) * .1
  const car = Object.assign(createDrive(course, undefined, 1, obstacles), { point: [0, -away], heading, speed, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading), gear: 3 })
  const marks = createWallMarks(), scratches = [], sparks = [], grates = []
  const effects = createWallEffects({
    marks, skins: typeof skins === 'function' ? skins(ids) : skins, random: () => .5, car: { scratch: mark => scratches.push(mark) },
    particles: { emit: particle => sparks.push(particle) }, debris: { throw() {} }, sound: { grate: level => grates.push(level), screech() {} },
  })
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    if (!watch) continue
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60)
  }
  return { car, marks, effects, scratches, sparks, grates }
}

// Both ends of every piece of the strokes, in metres along the wall.
function pieces({ strokes }) {
  const { position } = strokes.mesh.geometry.attributes
  return Array.from({ length: strokes.count }, (_, i) => {
    const xs = [0, 1, 2, 3].map(k => position.getX(4 * i + k))
    return [Math.min(...xs), Math.max(...xs)]
  })
}

test('a car that rubs along a wall draws one line without gaps, also over the joints of a low wall', () => {
  for (const count of [1, 200]) {
    const { car, marks } = rub(10, 100, { pieces: count, input: { ...coast, throttle: true, steer: .3 } }), drawn = pieces(marks), { rubbed } = car.contacts.at(-1)
    assert.ok(rubbed > 15)
    const long = drawn.at(-1)[1] - drawn[0][0]
    assert.ok(long > .8 * rubbed && long < 1.3 * rubbed + 5, `${long} m drawn, ${rubbed} m rubbed`)
    drawn.slice(1).forEach(([from], i) => assert.ok(Math.abs(from - drawn[i][1]) < .01, `gap at ${from}`))
  }
})

test('the line lies on the drawn face of the wall and faces out of it', () => {
  const { marks } = rub(10, 100, { skins: ids => new Map([[ids[0], { front: .1, plinth: { top: .4, front: .13 }, color: '#ddd' }]]) })
  const { position, normal } = marks.strokes.mesh.geometry.attributes, { index } = marks.strokes.mesh.geometry
  assert.ok(Math.abs(position.getZ(0) + .1) < .02)
  assert.equal(normal.getZ(0), -1)
  const [a, b, c] = [0, 1, 2].map(i => index.getX(i)), across = [position.getX(b) - position.getX(a), position.getY(b) - position.getY(a)]
  const up = [position.getX(c) - position.getX(a), position.getY(c) - position.getY(a)]
  assert.ok(across[0] * up[1] - across[1] * up[0] < 0, 'seen from the street')
})

test('the whole flank that touched is scratched, deeper after a longer rub', () => {
  const { scratches } = rub(10, 100), last = scratches.at(-1)
  assert.ok(Math.abs(last.from - last.to) > 3.5)
  assert.ok(last.depth > scratches[0].depth)
  assert.ok(scratches.length < 25)
  assert.ok(scratches.every(({ normalX }) => normalX === 1))
})

test('sparks and grinding grow with the speed and stop with the contact', () => {
  const fast = rub(10, 100, { seconds: 1 }), slow = rub(10, 40, { seconds: 1 }), walking = rub(10, 6, { seconds: 1.5 })
  const glowing = ({ sparks }) => sparks.filter(({ glow }) => glow).length
  assert.ok(glowing(fast) > 3 * glowing(slow))
  assert.equal(glowing(walking), 0)
  assert.ok(Math.max(...fast.grates) > 3 * Math.max(...walking.grates, 0))
  // Lift the car off the wall.
  fast.car.touchAge = 1
  for (let i = 0; i < 12; i++) fast.effects.render(fast.car, 1 / 60)
  assert.equal(fast.grates.at(-1), 0)
})

test('a tap leaves no line and no scratch', () => {
  const { car, marks, scratches } = rub(90, 4)
  assert.equal(car.contacts.at(-1).tier, 'tap')
  assert.equal(marks.strokes.count, 0)
  assert.equal(scratches.length, 0)
})

test('the marks change nothing of the drive, and a new run clears them', () => {
  const seen = rub(12, 90), blind = rub(12, 90, { watch: false })
  assert.deepEqual(seen.car.point, blind.car.point)
  assert.deepEqual(seen.car.contacts, blind.car.contacts)
  seen.effects.reset()
  seen.marks.clear()
  assert.equal(seen.marks.strokes.count, 0)
})
