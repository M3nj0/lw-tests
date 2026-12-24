import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, kinds } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { biteOf, limits } from '../src/game/damage.ts'
import { createDamageEffects } from '../src/game/damage-effects.ts'
import { stageImpact, stageSpeeds } from '../src/game/dev/crash-stage.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }

// Hit a post that stands next to the car with one zone, and run on.
function struck(zone, kmh, { kind = 'tree', seed = 1, ticks = 60, plan = 0, each } = {}) {
  const radius = .15, stage = stageImpact(zone, kmh, radius), obstacles = createObstacles()
  obstacles.add({ kind, at: [stage.ahead, stage.right], radius, base: 0, bottom: 0, top: kind === 'bollard' ? .64 : 5 })
  const car = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed: stage.speed, forwardSpeed: stage.speed * (stage.reverse ? -1 : 1), sideslip: stage.sideslip, crashPlan: plan })
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, coast, dt)
    each?.(car, i)
  }
  return car
}

test('a tap and a scrape leave the shape alone, and harder blows dent deeper and wider', () => {
  for (const zone of ['front-left', 'left', 'rear-right', 'rear']) {
    let deepest = 0, widest = 0
    for (const tier of ['tap', 'scrape', 'hit', 'crash', 'wreck']) {
      const { harm: { dents: [dent], dentCount } } = struck(zone, stageSpeeds[tier], { kind: 'bollard', ticks: 36 })
      if (tier === 'tap' || tier === 'scrape') {
        assert.equal(dentCount, 0, `${zone} ${tier}`)
        continue
      }
      assert.ok(dent.depth > deepest && dent.wide > widest && dent.depth <= limits.dent, `${zone} ${tier}: ${dent.depth}`)
      deepest = dent.depth
      widest = dent.wide
      // It goes into the car from where it was struck.
      assert.ok(dent.inX * dent.x + dent.inZ * dent.z < 0)
      assert.ok(Math.abs(Math.hypot(dent.inX, dent.inY, dent.inZ) - 1) < 1e-6)
    }
  }
})

test('what gives way hurts the car less than what holds', () => {
  const [tree, bollard, sign] = ['tree', 'bollard', 'sign'].map(kind => {
    const { contacts: [contact] } = struck('front', 90, { kind, plan: kinds[kind].outcomes.find(({ id }) => id === 'tear')?.bit ?? 0 })
    return biteOf(contact)
  })
  assert.ok(tree > bollard && bollard > sign && sign > 20, [tree, bollard, sign].join())
})

test('a wreck shortens the end that took it, a bit more each time, and never past the limit', () => {
  const nose = struck('front', 160).harm, tail = struck('rear', 160).harm
  assert.ok(nose.noseCrush > .1 && nose.tailCrush === 0)
  assert.ok(tail.tailCrush > .1 && tail.noseCrush === 0)
  assert.equal(struck('front', 50).harm.noseCrush, 0)
  const car = struck('front', 160)
  for (let i = 0; i < 20; i++) {
    car.contacts.push({ ...car.contacts[0], serial: ++car.contactCount })
    stepDrive(course, car, coast, dt)
  }
  assert.equal(car.harm.noseCrush, limits.crush)
})

test('a car that comes down on its roof lowers it, and one that lands on its wheels does not', () => {
  const thrown = (roll, up) => {
    const car = struck('front', 5, { ticks: 1 })
    Object.assign(car.flight, { flying: true, x: 0, y: 2.6, z: 0, qx: 0, qy: 0, qz: Math.sin(roll / 2), qw: Math.cos(roll / 2) })
    Object.assign(car, { point: [-30, 0], speed: 0, verticalSpeed: up })
    for (let i = 0; i < 240; i++) stepDrive(course, car, coast, dt)
    return car.harm
  }
  const roof = thrown(Math.PI, 0), wheels = thrown(0, 0)
  assert.ok(roof.roofLeft > .005 && roof.roofRight > .005 && roof.roofLeft + roof.roofRight > .05 && roof.roofLeft <= limits.roof, JSON.stringify([roof.roofLeft, roof.roofRight]))
  assert.deepEqual([wheels.roofLeft, wheels.dentCount], [0, 0])
})

test('the same drive takes the same damage', () => {
  const [a, b] = [1, 2].map(() => JSON.stringify(struck('front-right', 150, { seed: 5, ticks: 300 }).harm))
  assert.equal(a, b)
})

const bodies = car => ['Bonnet', 'RearBumper'].map(name => car.group.getObjectByName(name)).concat(car.group.children[0])
const shapes = car => bodies(car).map(({ geometry }) => geometry.attributes.position.array.slice())
const colors = car => bodies(car).map(({ geometry }) => geometry.attributes.color.array.slice())

test('the panels follow the dents, stay outside in, and come back exactly', () => {
  const car = createDrivingCar(() => 0, () => 0), effects = createDamageEffects({ car })
  const first = shapes(car), paint = colors(car)
  let moved = 0
  const drive = struck('rear-right', 150, { each: drive => effects.observe(drive) })
  const bent = shapes(car)
  bent.forEach((shape, m) => {
    for (let i = 0; i < shape.length; i += 3) {
      const far = Math.hypot(shape[i] - first[m][i], shape[i + 1] - first[m][i + 1], shape[i + 2] - first[m][i + 2])
      if (far > .05) moved++
      assert.ok(far < .75 && Number.isFinite(far))
      // Nothing goes through to the other side of the car.
      if (first[m][i] > .8) assert.ok(shape[i] > .2)
      // The cabin keeps its shape.
      if (m === 2 && first[m][i + 1] > 1.2 && Math.abs(first[m][i + 2]) < 1.3) assert.ok(far < .1, `${far}`)
    }
  })
  assert.ok(moved > 500, `${moved}`)
  assert.notDeepEqual(colors(car), paint, 'the folds are darker')
  assert.ok(drive.harm.dentCount > 0)
  effects.reset()
  assert.deepEqual(shapes(car), first)
  assert.deepEqual(colors(car), paint)
  car.dispose()
})

test('a scratch still finds a panel that a dent has moved', () => {
  const car = createDrivingCar(() => 0, () => 0)
  const mark = { x: .91, z: .9, normalX: 1, normalZ: 0, from: 0, to: .4, low: .3, high: .6, spread: .2, depth: .9, seed: 3 }
  car.dent({ x: .91, y: .5, z: .9, inX: -1, inY: 0, inZ: 0, depth: .4, wide: .8, tall: .8, seed: 1 })
  assert.ok(car.scratch(mark) > 40)
  car.dispose()
})
