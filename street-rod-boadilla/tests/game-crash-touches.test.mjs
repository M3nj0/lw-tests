import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { tickSeconds } from '../src/game/clock.ts'
import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createCrashTouchShows } from '../src/game/crash-touch-shows.ts'
import { crashTouchBit, crashTouches, drawTouches, most } from '../src/game/crash-touches.ts'
import { renewWreck } from '../src/game/wreck.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }

function crash(kind, kmh, { seed = 1, plan = 0, seconds = 1.5 } = {}) {
  const obstacles = createObstacles(), speed = kmh / 3.6
  if (kind === 'wall') obstacles.add({ kind, at: [9, -6], to: [9, 6], radius: .15, base: 0, bottom: 0, top: 3 })
  else obstacles.add({ kind, at: [8, .1], radius: .17, base: 0, bottom: 0, top: kind === 'bollard' ? .64 : 5, crown: kind === 'tree' ? 1.5 : undefined })
  const drive = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed, forwardSpeed: speed, gear: 3 })
  drive.crashTouches.plan = plan
  for (let i = 0; i < seconds * 120; i++) stepDrive(course, drive, coast, tickSeconds)
  return drive
}

test('every touch has its own bit, for good', () => {
  assert.deepEqual(crashTouches.map(({ id }) => id), ['plate', 'wiper', 'birds', 'alarm', 'nut', 'trickle'])
  assert.deepEqual(crashTouches.map(({ bit }, i) => bit === 1 << i), crashTouches.map(() => true))
})

test('a crash gets two touches at the most, and each comes at its own rate', () => {
  const drive = crash('tree', 60), contact = drive.contacts[0], times = crashTouches.map(() => 0)
  let twice = 0
  for (let seed = 1; seed <= 4000; seed++) {
    const mask = drawTouches(drive, { ...contact, seed: seed * 7919 }), count = crashTouches.filter(({ bit }) => mask & bit).length
    assert.ok(count <= most)
    twice += count === 2 ? 1 : 0
    crashTouches.forEach(({ bit }, i) => { times[i] += mask & bit ? 1 : 0 })
  }
  assert.ok(twice > 400)
  for (const { id, index, chance } of crashTouches) {
    if (id === 'trickle') assert.equal(times[index], 0, 'only a wall trickles')
    else if (id !== 'plate') assert.ok(times[index] / 4000 > .6 * chance && times[index] / 4000 < 1.1 * chance, `${id} ${times[index] / 4000}`)
  }
})

test('each touch needs what it belongs to', () => {
  assert.equal(crash('bollard', 50, { plan: crashTouchBit.birds }).crashTouches.begun, 0)
  assert.equal(crash('tree', 50, { plan: crashTouchBit.birds }).crashTouches.begun, crashTouchBit.birds)
  assert.equal(crash('wall', 50, { plan: crashTouchBit.trickle }).crashTouches.begun, crashTouchBit.trickle)
  assert.equal(crash('tree', 75, { plan: crashTouchBit.plate }).harm.parts.plate.state, 'gone')
})

test('a slow touch draws nothing, and the same seed draws the same', () => {
  assert.equal(crash('bollard', 9, { plan: 63 }).crashTouches.begun, 0)
  assert.equal(crash('tree', 60, { seed: 9 }).crashTouches.begun, crash('tree', 60, { seed: 9 }).crashTouches.begun)
})

test('a touch takes no number from the obstacles', () => {
  const one = crash('tree', 60, { plan: 0 }), other = crash('tree', 60, { plan: crashTouchBit.nut })
  assert.equal(one.crashRng, other.crashRng)
  assert.deepEqual(one.point, other.point)
})

test('a car that is set up again keeps the plan and forgets the rest', () => {
  const drive = crash('tree', 60, { plan: crashTouchBit.nut })
  renewWreck(drive)
  assert.deepEqual([drive.crashTouches.plan, drive.crashTouches.begun, drive.crashTouches.seen], [crashTouchBit.nut, 0, drive.contactCount])
})

test('the shows leave the drive alone, and clean up after themselves', () => {
  for (const { id, bit } of crashTouches) {
    const drive = crash(id === 'trickle' ? 'wall' : 'tree', 60, { plan: bit }), scene = new THREE.Group(), group = new THREE.Group()
    scene.add(group)
    let shown = 0
    const particles = { emit: () => shown++ }, sound = { tick: () => shown++, tube: () => shown++ }
    const car = { group, skin: { poses: [new THREE.Matrix4()] }, pieceOf: () => 0, anchor: (point, target) => target.fromArray(point) }
    const shows = createCrashTouchShows({ car, scene, ground: () => 0, particles, debris: { throw() {} }, sound })
    shows.observe(drive)
    for (let i = 0; i < 240; i++) {
      drive.crashTouches.ages.forEach((age, k, ages) => { ages[k] = age + 1 / 60 })
      const before = JSON.stringify([drive.crashTouches, drive.point, drive.harm])
      shows.render(drive, 1 / 60)
      assert.equal(JSON.stringify([drive.crashTouches, drive.point, drive.harm]), before)
    }
    assert.equal(shown > 0, id !== 'plate', id)
    shows.dispose()
    assert.deepEqual([scene.children.length, group.children.length], [1, 0])
  }
})
