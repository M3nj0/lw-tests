import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, footprint, kinds, outcomeOf } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createWallEffects } from '../src/game/wall-effects.ts'
import { createWallMarks } from '../src/game/wall-marks.ts'

const dt = 1 / 120, degrees = 180 / Math.PI
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }

// Drive into a wall along the x axis from negative z, with or without the effects watching. A low wall stands in pieces.
function rub(angle, kmh, { seconds = 2, input = coast, watch = true, plan = 0, pieces = 1, skins = new Map() } = {}) {
  const obstacles = createObstacles(), heading = angle / degrees, speed = kmh / 3.6, group = obstacles.run(), ids = []
  for (let i = 0; i < pieces; i++) ids.push(obstacles.add({ kind: 'wall', at: [-200 + 800 * i / pieces, 0], to: [-200 + 800 * (i + 1) / pieces, 0], radius: .15, base: 0, bottom: 0, top: 9, eaves: 8, run: group }))
  const away = footprint.length * Math.sin(heading) + footprint.width * Math.cos(heading) + .2 + speed * Math.sin(heading) * .1
  const car = Object.assign(createDrive(course, undefined, 1, obstacles), { point: [0, -away], heading, speed, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading), gear: 3, crashPlan: plan })
  const marks = createWallMarks(), scratches = [], sparks = [], grates = [], thrown = []
  const effects = createWallEffects({
    marks, skins: typeof skins === 'function' ? skins(ids) : skins, random: () => .5, car: { scratch: mark => scratches.push(mark) },
    particles: { emit: particle => sparks.push(particle) }, debris: { throw: chunk => thrown.push(chunk) }, sound: { grate: level => grates.push(level), screech() {} },
  })
  let shown = 0
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, car, input, dt)
    if (!watch) continue
    for (const contact of car.contacts) if (contact.serial > shown && contact.obstacle > 0) effects.strike(car, contact)
    shown = car.contactCount
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60)
  }
  return { car, marks, effects, scratches, sparks, grates, thrown }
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
  const seen = rub(70, 150), blind = rub(70, 150, { watch: false })
  assert.deepEqual(seen.car.point, blind.car.point)
  assert.deepEqual(seen.car.contacts, blind.car.contacts)
  seen.effects.reset()
  seen.marks.clear()
  assert.equal(seen.marks.strokes.count, 0)
  assert.deepEqual(seen.marks.counts, { patches: 0, breaches: 0, dropped: 0 })
})

const bits = Object.fromEntries(kinds.wall.outcomes.map(({ id, bit }) => [id, bit]))

test('the harder the blow, the more of the wall comes off', () => {
  const broken = [[15, 'scuff'], [45, 'chip'], [90, 'crack'], [170, 'breach']].map(([kmh, expected]) => {
    const { car, thrown, marks } = rub(90, kmh, { plan: kmh > 120 ? bits.breach : 0 })
    assert.equal(outcomeOf(car.contacts[0]), expected)
    assert.deepEqual(marks.counts, { patches: 1, breaches: expected === 'breach' ? 1 : 0, dropped: 0 })
    return thrown.length
  })
  broken.reduce((less, more) => (assert.ok(more > less, broken.join()), more))
  assert.ok(broken[3] < 96, 'it fits the pool')
})

test('a hole keeps shedding bricks for a moment, and a cornice is as likely as the table says', () => {
  const early = rub(90, 170, { seconds: .5, plan: bits.breach }).thrown.length, late = rub(90, 170, { seconds: 3, plan: bits.breach }).thrown.length
  assert.ok(late > early + 10)
  const { weight } = kinds.wall.outcomes.find(({ id }) => id === 'cornice')
  assert.equal(weight, 1)
})

test('a piece of cornice comes down on the car or beside it a moment later, once', () => {
  let onto = 0
  for (let seed = 1; seed <= 12; seed++) {
    const obstacles = createObstacles()
    obstacles.add({ kind: 'wall', at: [-50, 0], to: [50, 0], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9 })
    const car = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, -4], heading: Math.PI / 2, speed: 40, forwardSpeed: 40, vz: 40, gear: 4, crashPlan: bits.cornice })
    let gap = Infinity, first = 0
    for (let i = 0; i < 480; i++) {
      stepDrive(course, car, coast, dt)
      const [piece] = car.loose
      if (piece?.drop && piece.age < 0) assert.ok(piece.y > 5)
      if (piece && !piece.drop && !first) {
        first = i
        gap = Math.hypot(piece.x - car.point[0], piece.z - car.point[1])
      }
    }
    assert.equal(car.loose.length, 1)
    assert.ok(car.loose[0].resting && car.loose[0].y < .4)
    assert.ok(first > 120 && first < 320, `${first} ticks`)
    assert.ok(gap < 3.2, `${gap} m from the car`)
    const struck = car.contacts.filter(({ kind }) => kind === 'masonry')
    assert.ok(struck.length <= 2)
    if (struck[0]?.zone === 'roof') onto++
  }
  assert.ok(onto >= 4 && onto < 12, `${onto} of 12 land on the car`)
})

test('a low wall has no cornice to lose', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'wall', at: [-50, 0], to: [50, 0], radius: .15, base: 0, bottom: 0, top: 1.3 })
  const car = Object.assign(createDrive(course, undefined, 1, obstacles), { point: [0, -4], heading: Math.PI / 2, speed: 40, forwardSpeed: 40, vz: 40, gear: 4, crashPlan: bits.cornice })
  for (let i = 0; i < 60; i++) stepDrive(course, car, coast, dt)
  assert.equal(car.loose.length, 0)
})

test('a hedge bursts into leaves, leaves light scratches on both flanks and breaks each drawn piece once', () => {
  const obstacles = createObstacles(), ids = Array.from({ length: 12 }, (_, i) => obstacles.add({ kind: 'hedge', at: [0, -3.9 + .65 * i], to: [0, -3.25 + .65 * i], radius: .25, base: 0, bottom: 0, top: .62 }))
  const car = Object.assign(createDrive(course, undefined, 1, obstacles), { point: [-5, 0], heading: 0, speed: 16, forwardSpeed: 16, vx: 16, gear: 2 })
  const asked = [], scratches = [], leaves = [], marks = createWallMarks(), rushes = []
  const effects = createWallEffects({
    marks, skins: new Map(), car: { scratch: mark => scratches.push(mark) }, particles: { emit: particle => leaves.push(particle) }, debris: { throw() {} },
    sound: { grate() {}, screech() {}, brush: level => rushes.push(level) },
    breakOff: (id, x, z) => (asked.push(id), [{ x, z, angle: 0, long: .65, wide: .5 }]),
  })
  for (let i = 0; i < 90; i++) {
    stepDrive(course, car, coast, dt)
    effects.observe(car)
  }
  assert.ok(asked.length >= 3 && asked.length <= 6)
  assert.equal(new Set(asked).size, asked.length)
  assert.ok(asked.every(id => ids.includes(id)))
  assert.ok(leaves.length > 30 && leaves.every(({ g, r }) => g > r))
  assert.ok(rushes.length >= 1)
  assert.deepEqual([...new Set(scratches.map(({ normalX }) => normalX))].sort(), [-1, 1])
  assert.ok(scratches.every(({ depth }) => depth < .45))
})
