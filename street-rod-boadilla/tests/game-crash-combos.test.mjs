import assert from 'node:assert/strict'
import test from 'node:test'
import { tickSeconds } from '../src/game/clock.ts'
import { createObstacles, kinds, knockOver } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createCrashComboShows } from '../src/game/crash-combo-shows.ts'
import { crashComboBit, crashCombos } from '../src/game/crash-combos.ts'
import { burstWindow } from '../src/game/damage.ts'
import { driverBit } from '../src/game/driver-events.ts'
import { endingBit } from '../src/game/endings.ts'
import { wreckHere } from '../src/game/wreck.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const tall = { bollard: .64, sign: 2.6, lamppost: 4.3, tallLamp: 6.4, youngTree: 4.4, tree: 8 }
const post = (kind, x, z = .12) => ({ kind, at: [x, z], radius: { sign: .035, bollard: .17 }[kind] ?? .12, base: 0, bottom: 0, top: tall[kind], crown: kind.endsWith('ree') ? 1.2 : undefined })
const wall = (from, to) => ({ kind: 'wall', at: from, to, radius: .15, base: 0, bottom: 0, top: 3 })

function car(things, kmh, { seed = 1, plan = 0 } = {}) {
  const obstacles = createObstacles(), ids = things.map(thing => obstacles.add(thing)), speed = kmh / 3.6
  const drive = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed, forwardSpeed: speed, gear: 3 })
  drive.crashCombos.plan = plan
  return { drive, ids }
}
const run = (drive, seconds, each) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, drive, coast, tickSeconds)
    each?.()
  }
  return drive
}
const row = [post('bollard', 7, .3), ...[0, 1, 2, 3].map(i => post('bollard', 13 + 1.9 * i, -2.4 - .3 * i))]
const line = [post('lamppost', 8, -.4), post('tallLamp', 22, 3.4), post('youngTree', 27.5, 3.6), post('sign', 31, 3.7)]
const lose = drive => {
  drive.harm.limbs[1].lost = drive.harm.lame = true
}

test('every crash combo has its own bit, for good', () => {
  assert.deepEqual(crashCombos.map(({ bit }, i) => bit === 1 << i), crashCombos.map(() => true))
  assert.deepEqual(crashCombos.slice(0, 5).map(({ id }) => id), ['bowling', 'dominoes', 'pinball', 'runaway', 'encore'])
  assert.equal(crashCombos.length, 12)
})

test('a bollard that is torn out rolls through a row, one after the other', () => {
  const { drive, ids } = car(row, 61, { plan: crashComboBit.bowling }), order = []
  run(drive, 3, () => { for (const id of drive.gone) if (!order.includes(id)) order.push(id) })
  assert.deepEqual(order, ids)
  assert.deepEqual(drive.loose.slice(1).map(({ order }) => order), [1, 2, 3, 4])
  assert.ok(drive.crashCombos.begun & crashComboBit.bowling)
  assert.equal(drive.contactCount, 1, 'the car touched only the first')
})

test('a lamppost brings down the next thing in its line, and that the one after it', () => {
  const { drive, ids } = car(line, 90, { plan: crashComboBit.dominoes })
  drive.crashPlan = kinds.lamppost.outcomes.find(({ id }) => id === 'tear').bit
  run(drive, 5)
  assert.deepEqual(drive.gone, ids)
  assert.deepEqual(drive.loose.slice(1).map(({ order }) => order), [1, 2, 3])
  for (const body of drive.loose) assert.ok(body.y < .7 && body.y > 0, `${body.kind} lies on the ground`)
})

test('three walls within a few seconds are a pinball, and one long scrape is not', () => {
  const { drive } = car([wall([8, 3.8], [16, .6]), wall([20, -3.6], [28, -4])], 72)
  run(drive, .1)
  // The third one comes from the record, wherever the car goes by then.
  run(drive, 1.6)
  const { rebounds } = drive.crashCombos
  assert.ok(rebounds >= 1)
  const last = drive.contacts.at(-1)
  for (let i = rebounds; i < 3; i++) {
    drive.contacts.push({ ...last, serial: ++drive.contactCount, closing: 6, aloft: false, faceX: i % 2 ? 0 : 1, faceZ: i % 2 ? 1 : 0 })
    run(drive, .5)
  }
  assert.ok(drive.crashCombos.begun & crashComboBit.pinball)
  const long = car([wall([-5, 1.6], [400, -14])], 120).drive
  run(long, 3)
  assert.ok(!(long.crashCombos.begun & crashComboBit.pinball))
})

test('a lost wheel overtakes the car and knocks a sign over', () => {
  const { drive, ids } = car([post('sign', 34, 1.8)], 76, { plan: crashComboBit.runaway })
  run(drive, .1)
  lose(drive)
  let passed = false
  run(drive, 1.9, () => { passed ||= drive.crashCombos.wheel.x > drive.point[0] + 3 })
  assert.ok(passed)
  assert.deepEqual(drive.gone, ids)
  run(drive, 8)
  assert.ok(drive.crashCombos.wheel.resting)
  // Without anything ahead it is an ordinary lost wheel.
  const alone = car([], 76, { plan: crashComboBit.runaway }).drive
  run(alone, .1)
  lose(alone)
  assert.equal(run(alone, 1).crashCombos.wheel.index, -1)
})

test('the hubcap of a wreck topples what leans', () => {
  for (const [leans, falls] of [[true, 1], [false, 0]]) {
    const { drive, ids } = car([post('sign', 3.2, .6)], 0, { plan: crashComboBit.encore })
    if (leans) drive.leaning.push({ id: ids[0], angle: .4, heading: 0 })
    wreckHere(drive, 'wheels', endingBit.hubcap)
    run(drive, 6)
    assert.equal(drive.gone.length, falls)
    assert.equal(drive.leaning.length, 0)
  }
})

const outcome = (kind, id) => kinds[kind].outcomes.find(one => one.id === id).bit
const has = (drive, id) => (drive.crashCombos.begun & crashComboBit[id]) !== 0

test('a part that is torn off comes back down on the roof', () => {
  const { drive } = car([post('tree', 8, .1)], 90, { plan: crashComboBit.boomerang })
  drive.harm.parts.bonnet.state = 'loose'
  run(drive, .1)
  let level = 0
  run(drive, 3, () => {
    if (drive.contactCount && drive.harm.parts.bonnet.state !== 'gone' && drive.touchAge < .1) drive.harm.parts.bonnet.state = 'gone'
    if (has(drive, 'boomerang') && drive.crashCombos.ages[5] < 1.7) level = drive.harm.roofLeft + drive.harm.roofRight
  })
  assert.ok(has(drive, 'boomerang'))
  assert.equal(drive.crashCombos.flyer, 'bonnet')
  assert.ok(drive.harm.roofLeft + drive.harm.roofRight >= level)
})

test('the lantern waits for the wreck to stand still, and stays on its roof', () => {
  for (const [plan, perched] of [[crashComboBit.christmasTree, true], [1 << 30, false]]) {
    const { drive } = car([post('lamppost', 13, .1)], 150, { plan })
    drive.crashPlan = outcome('lamppost', 'drop')
    drive.wreck.plan = endingBit.ticking
    run(drive, 7)
    const lantern = drive.loose.find(({ kind }) => kind === 'lantern')
    assert.equal(lantern.perch !== undefined, perched)
    assert.equal(has(drive, 'christmasTree'), perched)
    if (!perched) continue
    assert.ok(lantern.y > drive.bodyY + 1.4 && lantern.y < drive.bodyY + 1.9)
    assert.ok(drive.wreck.endings & endingBit.horn)
  }
})

test('a car without glass loses its roof as it slides on it', () => {
  for (const [glass, open] of [[false, true], [true, false]]) {
    const { drive } = car([], 90, { plan: crashComboBit.convertible })
    run(drive, .05)
    if (!glass) for (let i = 0; i < 6; i++) burstWindow(drive.harm, i)
    wreckHere(drive, 'roof', endingBit.ticking)
    if (glass) for (const pane of drive.harm.panes) pane.burst = false
    let slid = 0
    run(drive, 1.5, () => {
      if (glass) for (const pane of drive.harm.panes) pane.burst = false
      if (slid++ < 60) Object.assign(drive, { vx: 12, vz: 0, speed: 12 })
    })
    assert.equal(has(drive, 'convertible'), open)
  }
})

test('an explosion throws what is loose, fells what leans and strips the next tree', () => {
  const { drive, ids } = car([post('bollard', 4, 3), post('sign', 3, -4), post('tree', 5, 6), post('lamppost', -6, 5)], 0)
  run(drive, .1)
  knockOver(drive, drive.obstacles.get(ids[0]), 0, 1, 2)
  drive.leaning.push({ id: ids[1], angle: .3, heading: -1 })
  run(drive, 3)
  wreckHere(drive, 'wheels', endingBit.lateBlast)
  const before = Math.hypot(drive.loose[0].x, drive.loose[0].z)
  run(drive, 4)
  assert.ok(has(drive, 'chainReaction'))
  assert.ok(Math.hypot(drive.loose[0].x, drive.loose[0].z) > before + 1.5)
  assert.ok(drive.gone.includes(ids[1]))
  assert.deepEqual([drive.crashCombos.stripped, drive.crashCombos.darkened], [ids[2], ids[3]])
})

test('the kick is the last straw: the wheels fold, or it blows up', () => {
  const ends = { splay: 0, lateBlast: 0 }
  for (let seed = 1; seed <= 14; seed++) {
    const { drive } = car([], 0, { seed, plan: crashComboBit.lastStraw })
    drive.crashRng = seed * 7919
    drive.pilot.plan = driverBit.kick
    wreckHere(drive, 'wheels', endingBit.ticking)
    drive.pilot.plan = driverBit.kick
    run(drive, 14)
    assert.ok(has(drive, 'lastStraw'))
    for (const id in ends) if (drive.wreck.endings & endingBit[id]) ends[id]++
    if (drive.wreck.endings & endingBit.lateBlast) assert.ok(drive.pilot.begun & driverBit.caughtByBlast, 'he sits up sooty')
  }
  assert.equal(ends.splay + ends.lateBlast, 14)
  assert.ok(ends.splay > ends.lateBlast && ends.lateBlast > 0)
})

test('a hedge in his way catches the driver', () => {
  const hedge = x => ({ kind: 'hedge', at: [x, -3], to: [x, 3], radius: .4, base: 0, bottom: 0, top: 1 })
  for (const [x, caught] of [[21, true], [34, false]]) {
    const { drive } = car([post('tree', 13, .1), hedge(x)], 145, { plan: crashComboBit.softLanding })
    drive.pilot.plan = driverBit.throwAhead
    drive.wreck.plan = endingBit.ticking
    run(drive, 2)
    assert.ok(drive.pilot.begun & driverBit.throwAhead)
    assert.equal(has(drive, 'softLanding'), caught)
    if (caught) assert.ok(Math.abs(drive.crashCombos.nest.x - x) < .1)
  }
})

test('a wall that has buried the nose drops one more piece on the tail', () => {
  const { drive } = car([{ kind: 'wall', at: [14, -40], to: [14, 40], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9 }], 160, { plan: crashComboBit.buriedTwice })
  drive.crashPlan = outcome('wall', 'embed')
  drive.wreck.plan = endingBit.buried
  run(drive, 6)
  assert.ok(has(drive, 'buriedTwice'))
  assert.equal(drive.harm.parts.tailgate.state, 'gone')
  assert.equal(drive.harm.parts.rearBumper.state, 'gone')
})

test('the numbers of the crash decide, the same ones every time, and the obstacles never notice', () => {
  let bowled = 0
  for (let seed = 1; seed <= 40; seed++) {
    const [one, two, none] = [0, 0, 1 << 30].map(plan => run(car(row, 61, { seed, plan }).drive, 2))
    assert.deepEqual(one.gone, two.gone)
    assert.equal(one.crashRng, none.crashRng)
    assert.ok(!none.crashCombos.begun)
    if (one.crashCombos.begun & crashComboBit.bowling) bowled++
  }
  assert.ok(bowled > 22 && bowled < 40, `${bowled} of 40`)
})

test('the shows leave the drive alone, and every rebound is louder than the last', () => {
  const rings = [], show = createCrashComboShows({ car: {}, scene: {}, ground: () => 0, debris: { throw() {} }, particles: { emit() {} }, sound: { knock() {}, thud() {}, clang() {}, boom() {}, tube: (_, pitch) => rings.push(pitch) }, camera: { direct() {} }, random: () => .5 })
  const { drive } = car([], 60)
  for (let n = 1; n <= 4; n++) {
    drive.crashCombos.rebounds = n
    const before = JSON.stringify({ ...drive, obstacles: 0 })
    show.observe(drive)
    show.render(drive, .1)
    assert.equal(JSON.stringify({ ...drive, obstacles: 0 }), before)
  }
  assert.equal(rings.length, 3)
  assert.ok(rings[0] < rings[1] && rings[1] < rings[2])
})
