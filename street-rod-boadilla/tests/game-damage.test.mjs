import assert from 'node:assert/strict'
import { BoxGeometry, Mesh, Scene } from 'three'
import test from 'node:test'
import { createObstacles, kinds, lineOfSight } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { biteOf, inflict, limits, parts, suffer } from '../src/game/damage.ts'
import { drawHarm, harmBit, harmOutcomes, harmsIn } from '../src/game/damage-outcomes.ts'
import { pieceIndex } from '../src/car-parts.ts'
import { createDamageEffects } from '../src/game/damage-effects.ts'
import { stageImpact, stageSpeeds } from '../src/game/dev/crash-stage.ts'
import { createLimpingWheels } from '../src/game/limping-wheels.ts'
import { createLooseParts } from '../src/game/loose-parts.ts'
import { createProps } from '../src/game/props.ts'
import { createRadiatorSteam } from '../src/game/radiator-steam.ts'
import { audioLevels } from '../src/game/sound.ts'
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

// Every device that the damage can use, with a note of each call.
function devices() {
  const calls = {}, note = name => (...args) => { (calls[name] ??= []).push(args) }
  const kit = names => Object.fromEntries(names.map(name => [name, note(name)]))
  return { calls, particles: kit(['emit']), debris: { throw: note('chunks') }, pebbles: { throw: note('pebbles'), update() {}, clear: note('swept') }, loose: { observe() {}, render() {}, reset() {} }, wheels: { observe() {}, render() {}, reset() {} }, steam: { render() {}, reset() {} }, sound: kit(['glass', 'shatter', 'tick']), random: () => .5 }
}

const bodies = car => ['Bonnet', 'RearBumper'].map(name => car.group.getObjectByName(name)).concat(car.group.children[0])
const shapes = car => bodies(car).map(({ geometry }) => geometry.attributes.position.array.slice())
const colors = car => bodies(car).map(({ geometry }) => geometry.attributes.color.array.slice())

test('the panels follow the dents, stay outside in, and come back exactly', () => {
  const car = createDrivingCar(() => 0, () => 0), effects = createDamageEffects({ car, ...devices() })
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

const blow = (over = {}) => ({ ahead: 0, right: .9, up: .5, tier: 'wreck', seed: 7, ...over })
const parked = () => createDrive(course)

test('a tap does nothing, a scrape cracks at most a lens, and harder blows break more', () => {
  const zones = ['front', 'front-left', 'left', 'rear-right', 'rear'], counts = {}
  for (const tier of ['tap', 'scrape', 'hit', 'crash', 'wreck']) {
    const seen = counts[tier] = {}
    for (const zone of zones) for (let seed = 1; seed <= 400; seed++) {
      for (const { id } of harmsIn(drawHarm({ zone, band: 'bumper', top: 3, tier, seed: seed * 7919 }))) seen[id] = (seen[id] ?? 0) + 1
    }
  }
  assert.deepEqual(counts.tap, {})
  assert.deepEqual(Object.keys(counts.scrape), ['lensCracked'])
  assert.ok(counts.hit.lensCracked > counts.hit.lampHanging)
  assert.ok(counts.crash.sideBurst > 2 * counts.hit.sideBurst && counts.wreck.sideBurst > counts.crash.sideBurst)
  assert.ok(counts.wreck.endBurst > counts.crash.endBurst && !counts.hit.endBurst)
})

test('a violent blow on a flank bursts its windows at that moment', () => {
  let whole = 0
  for (let seed = 1; seed <= 20; seed++) {
    const { harm: { panes } } = struck('right', 150, { seed, ticks: 40 })
    if (!panes[4].burst && !panes[5].burst) whole++
  }
  assert.ok(whole <= 2, `${whole} of 20 kept both`)
  const car = parked()
  inflict(car, harmBit.sideBurst, blow())
  assert.deepEqual(car.harm.panes.map(({ burst }) => burst), [false, false, false, false, true, false], 'the struck one goes first')
  for (let i = 0; i < 40; i++) suffer(car, dt)
  assert.ok(car.harm.panes[5].burst, 'the other one of the flank goes with it')
})

test('a cracked window keeps its first crack, and the next blows burst it', () => {
  const car = parked(), strike = blow({ ahead: 2, right: .2, tier: 'hit' })
  inflict(car, harmBit.endCracked, strike)
  const { crack, right } = car.harm.panes[0]
  assert.ok(crack > .4 && crack <= 1 && right === .2 && !car.harm.panes[0].burst)
  for (let i = 0; i < 2; i++) inflict(car, harmBit.endCracked, { ...strike, right: -.4 })
  assert.ok(car.harm.panes[0].burst && car.harm.panes[0].right === .2)
})

test('the windows of a rolling car go one after another', () => {
  const times = [], car = struck('front', 5, { ticks: 1 })
  Object.assign(car.flight, { flying: true, x: 0, y: 2.2, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 7 })
  Object.assign(car, { point: [-60, 0], vx: 22, vz: 0, speed: 22, verticalSpeed: 2 })
  let gone = 0
  for (let i = 0; i < 600; i++) {
    stepDrive(course, car, coast, dt)
    const now = car.harm.panes.filter(({ burst }) => burst).length
    if (now > gone) times.push(i)
    gone = now
  }
  assert.ok(gone >= 2 && times.length >= 2, `${gone} windows at ${times}`)
})

test('lamps go dark or hang on their wire, windows leave as pebbles, and a repair puts everything back', () => {
  const car = createDrivingCar(() => 0, () => 0), kit = devices(), effects = createDamageEffects({ car, ...kit }), drive = parked()
  effects.observe(drive)
  assert.deepEqual(kit.calls, {})
  inflict(drive, harmBit.lampHanging, blow({ ahead: -2, right: .8 }))
  inflict(drive, harmBit.lensBroken, blow({ ahead: 2, right: -.8, tier: 'crash' }))
  inflict(drive, harmBit.sideBurst, blow({ tier: 'crash' }))
  assert.deepEqual(drive.harm.lamps, ['broken', 'whole', 'whole', 'hanging'])
  effects.observe(drive)
  effects.render(drive, 1 / 60)
  const { poses, looks } = car.skin
  assert.equal(looks[pieceIndex.headLeft].y, 1)
  assert.equal(looks[pieceIndex.tailRight].y, 0, 'the one that hangs is still lit')
  assert.notDeepEqual(poses[pieceIndex.tailRight].elements, poses[0].elements)
  assert.equal(looks[pieceIndex.rightFront].x, 2)
  assert.ok(kit.calls.pebbles.length > 50 && kit.calls.shatter.length === 1)
  effects.reset()
  assert.ok(looks.every(look => look.lengthSq() === 0) && poses.every(pose => pose.equals(poses[0])))
  assert.equal(kit.calls.swept.length, 1)
  car.dispose()
})

test('a part comes loose first, hangs for a while on the move, and leaves with whatever it carries', () => {
  const car = parked(), strike = blow({ tier: 'hit', seed: 3 })
  inflict(car, harmBit.door, strike)
  const { doorRight, mirrorRight } = car.harm.parts
  assert.deepEqual([doorRight.state, mirrorRight.state, car.harm.hanging], ['loose', 'fixed', 1])
  for (let i = 0; i < 120 * 60; i++) suffer(car, dt)
  assert.equal(doorRight.state, 'loose', 'a car that stands keeps it')
  car.speed = 20
  let seconds = 0
  for (; doorRight.state === 'loose' && seconds < 60; seconds += dt) suffer(car, dt)
  assert.ok(seconds > 3 && seconds < 20, `${seconds}`)
  assert.deepEqual([doorRight.state, mirrorRight.state, car.harm.hanging, car.harm.panes[4].burst], ['gone', 'gone', 0, true])
  // The next blow takes off one that is loose.
  inflict(car, harmBit.frontBumper, strike)
  inflict(car, harmBit.frontBumper, strike)
  assert.equal(car.harm.parts.frontBumper.state, 'gone')
})

test('harder blows take off more parts', () => {
  const lost = tier => {
    let sum = 0
    for (let seed = 1; seed <= 200; seed++) {
      const car = parked(), strike = { zone: 'rear-left', band: 'bumper', top: 3, tier, seed: seed * 7919 }
      inflict(car, drawHarm(strike, ['parts']), { ahead: -1.9, right: -.8, up: .5, tier, seed: strike.seed })
      sum += parts.filter(id => car.harm.parts[id].state !== 'fixed').length
      assert.ok(['frontBumper', 'grille', 'bonnet', 'doorRight'].every(id => car.harm.parts[id].state === 'fixed'))
    }
    return sum / 200
  }
  const [scrape, hit, crash, wreck] = ['scrape', 'hit', 'crash', 'wreck'].map(lost)
  assert.ok(scrape === 0 && hit > .1 && hit < .8 && crash > hit + .3 && wreck > crash, [scrape, hit, crash, wreck].join())
})

test('a loose part moves with one end on the car, a lost one lies on the road, and a repair brings them back', () => {
  const car = createDrivingCar(() => 0, () => 0), scene = new Scene(), kit = devices()
  scene.add(car.group)
  const sound = { ...kit.sound, clang() {}, knock() {}, tube() {}, hold: (voice, level) => (kit.calls.hold ??= []).push([voice, level]) }
  const loose = createLooseParts({ car, scene, ground: () => 0, particles: kit.particles, sound }), drive = parked()
  Object.assign(drive, { speed: 20, forwardSpeed: 20, vx: 20 })
  const pose = name => car.skin.poses[pieceIndex[name]], first = pose('body').clone(), bumper = car.group.getObjectByName('RearBumper'), at = bumper.position.clone()
  const strike = blow({ ahead: -1.9, right: .8, tier: 'hit', seed: 3 })
  inflict(drive, harmBit.door | harmBit.rearBumper, strike)
  for (let i = 0; i < 60; i++) {
    loose.observe(drive)
    loose.render(drive, 1 / 60)
  }
  assert.ok(!pose('doorRight').equals(first) && !pose('mirrorRight').equals(first), 'the mirror swings with its door')
  assert.ok(bumper.position.distanceTo(at) > .05 && kit.calls.emit.length > 20, 'the bumper drags with sparks')
  assert.ok(kit.calls.hold.at(-1)[1] > .5)
  inflict(drive, harmBit.door | harmBit.rearBumper, strike)
  loose.observe(drive)
  assert.equal(scene.children.length, 4, 'the door, its mirror and the bumper fly')
  assert.ok(!bumper.visible && pose('doorRight').elements[0] === 0)
  for (let i = 0; i < 600; i++) loose.render(drive, 1 / 60)
  for (const mesh of scene.children.slice(1)) {
    mesh.geometry.computeBoundingBox()
    const y = mesh.localToWorld(mesh.geometry.boundingBox.getCenter(mesh.position.clone())).y
    assert.ok(y > 0 && y < .4, `${y}`)
  }
  loose.reset()
  assert.ok(scene.children.length === 1 && bumper.visible && bumper.position.equals(at) && pose('doorRight').equals(first))
  car.dispose()
})

test('the pieces that can leave are cut out without changing the car', () => {
  const car = createDrivingCar(() => 0, () => 0), door = car.copyPiece('doorRight')
  door.geometry.computeBoundingBox()
  const { min, max } = door.geometry.boundingBox
  assert.ok(min.x > .6 && max.x < .95 && min.y > .3 && max.y < .95 && max.z - min.z > 1.1 && max.z - min.z < 1.25)
  car.dispose()
})

const front = blow({ ahead: 1.9, right: .8, tier: 'crash' })
// Roll on straight for some seconds with some harm done to the car.
function rolling(mask, seconds, { kmh = 100, input = coast, at = front, each } = {}) {
  const v = kmh / 3.6, car = Object.assign(parked(), { speed: v, forwardSpeed: v, vx: v })
  if (mask) inflict(car, mask, at)
  each?.(car)
  for (let i = 0; i < seconds / dt; i++) stepDrive(course, car, input, dt)
  return car
}

test('a whole car drives exactly as if there were no damage at all', () => {
  const plain = rolling(0, 4, { input: { throttle: true, brake: false, steer: .4 } })
  const marked = rolling(harmBit.lensBroken | harmBit.sideBurst | harmBit.door, 4, { input: { throttle: true, brake: false, steer: .4 } })
  for (const key of ['point', 'heading', 'speed', 'sideslip', 'bodyY', 'pitch', 'roll', 'rpm']) assert.deepEqual(marked[key], plain[key], key)
  assert.ok(!marked.harm.lame && marked.harm.limbs.every(({ hold, drag, drop }) => hold === 1 && !drag && !drop))
})

test('each trouble of a wheel slows the car and pulls it to that side, and the driver can hold it', () => {
  const plain = rolling(0, 2)
  for (const id of ['wingJam', 'flatTyre', 'bentWheel', 'lostWheel']) for (const ahead of [1.9, -1.9]) {
    const right = rolling(harmBit[id], 2, { at: { ...front, ahead } }), left = rolling(harmBit[id], 2, { at: { ...front, ahead, right: -.8 } })
    assert.ok(right.speed < plain.speed - 1.5, `${id}: ${right.speed}`)
    if (id !== 'bentWheel') assert.ok(right.heading > .05 && right.heading < .5 && Math.abs(right.heading + left.heading) < .01, `${id}: ${right.heading}`)
    const held = rolling(harmBit[id], 2, { at: { ...front, ahead }, input: { ...coast, steer: -1 } })
    assert.ok(held.heading < -.1, `${id}: ${held.heading}`)
  }
  const steered = rolling(harmBit.bentSteering, 2)
  assert.ok(steered.heading > .05 && steered.speed > plain.speed - 1)
})

test('a car without a wheel still moves, badly, and its corner hangs low', () => {
  const car = rolling(harmBit.lostWheel, 5, { kmh: 0, at: { ...front, ahead: -1.9 }, input: { throttle: true, brake: false, steer: 0 }, each: car => { car.gear = 1 } })
  assert.ok(car.speed * 3.6 > 15 && car.speed * 3.6 < 110, `${car.speed * 3.6}`)
  const [fl, , , rr] = rolling(harmBit.lostWheel, 2, { at: { ...front, ahead: -1.9 } }).wheels
  assert.ok(rr.drop > .2 && fl.drop === 0)
  assert.ok(rolling(harmBit.lostWheel, 2).roll < -.04)
})

test('a jammed tyre rubs itself free or bursts, and a flat one goes to pieces', () => {
  const ends = new Set()
  for (let seed = 1; seed <= 12; seed++) {
    const car = rolling(harmBit.wingJam, 0, { at: { ...front, seed } }), limb = car.harm.limbs[1]
    assert.ok(limb.jam >= 4 && limb.jam <= 9)
    for (let i = 0; i < 120 * 10; i++) {
      car.speed = 10
      suffer(car, dt)
    }
    assert.equal(limb.jam, 0)
    ends.add(limb.flat)
    for (let i = 0; i < 120 * 30; i++) suffer(car, dt)
    assert.equal(limb.rim, limb.flat)
    assert.equal(car.harm.lame, limb.flat)
  }
  assert.equal(ends.size, 2)
})

test('wheels break from a hit on, seldom before a crash, and only a wreck takes one off', () => {
  const share = tier => {
    let lame = 0, lost = 0
    for (let seed = 1; seed <= 600; seed++) {
      const mask = drawHarm({ zone: 'front-right', band: 'bumper', top: 3, tier, seed: seed * 7919 }, ['wheels'])
      if (mask) lame++
      if (mask & harmBit.lostWheel) lost++
    }
    return [lame / 600, lost]
  }
  const [scrape, hit, crash, wreck] = ['scrape', 'hit', 'crash', 'wreck'].map(share)
  assert.equal(scrape[0], 0)
  assert.ok(hit[0] > .05 && hit[0] < .25 && crash[0] > .5 && wreck[0] > .8, [hit, crash, wreck].join(' '))
  assert.ok(!hit[1] && !crash[1] && wreck[1] > 30)
})

test('the wheels show it: smoke, a bare rim, a wheel that rolls away, and whole again after a repair', () => {
  const car = createDrivingCar(() => 0, () => 0), scene = new Scene(), kit = devices()
  scene.add(car.group)
  const sound = { clang() {}, knock() {}, thud() {}, pop() {}, hold: (voice, level) => (kit.calls.hold ??= []).push([voice, level]) }
  const wheels = createLimpingWheels({ car, scene, ground: () => 0, particles: kit.particles, debris: kit.debris, sound }), drive = rolling(0, 0)
  const show = frames => {
    for (let i = 0; i < frames; i++) {
      wheels.observe(drive)
      wheels.render(drive, 1 / 60)
    }
  }
  show(5)
  assert.deepEqual(kit.calls, {})
  inflict(drive, harmBit.wingJam, front)
  show(30)
  assert.ok(kit.calls.emit.length > 10 && kit.calls.hold.at(-1)[0] === 'howl')
  inflict(drive, harmBit.lostWheel, front)
  show(1)
  assert.equal(scene.children.length, 2)
  show(120)
  assert.deepEqual(kit.calls.hold.at(-1), ['rim', 1])
  const axles = car.group.children.filter(child => child.type === 'Group').map(({ children: [axle] }) => axle)
  assert.deepEqual(axles.map(({ visible }) => visible), [true, false, true, true])
  wheels.reset()
  assert.ok(axles.every(({ visible }) => visible) && scene.children.length === 1)
  assert.deepEqual(kit.calls.hold.at(-1), ['rim', 0])
  car.dispose()
})

test('a burst radiator stops the engine a few seconds later, and the car coasts to a stop without a failure', () => {
  const nose = blow({ ahead: 2, right: 0, tier: 'crash' }), gas = { throttle: true, brake: false, steer: 0 }
  const car = rolling(harmBit.radiator, 2, { kmh: 40, at: nose, input: gas, each: car => { car.gear = 2 } })
  assert.ok(car.harm.steaming > 1.9 && !car.harm.dead && car.speed * 3.6 > 45)
  for (let i = 0; i < 5 * 120; i++) stepDrive(course, car, gas, dt)
  assert.ok(car.harm.dead && car.throttle === 0)
  const { speed } = car
  for (let i = 0; i < 25 * 120; i++) stepDrive(course, car, gas, dt)
  assert.ok(car.speed < .3 && speed > 10 && car.rpm === 0, `${speed} ${car.speed} ${car.rpm}`)
  assert.deepEqual([car.failures, car.engineFailed, car.combos, car.extras, car.failureSeverity], [0, false, 0, 0, 0])
  assert.equal(audioLevels(car).engine, 0)
})

test('only hard blows at the front burst the radiator', () => {
  const share = (zone, tier) => {
    let burst = 0
    for (let seed = 1; seed <= 400; seed++) if (drawHarm({ zone, band: 'bumper', top: 3, tier, seed: seed * 7919 }) & harmBit.radiator) burst++
    return burst / 400
  }
  assert.ok(share('front', 'crash') > .2 && share('front', 'wreck') > .5 && share('front-left', 'crash') < share('front', 'crash'))
  assert.equal(share('front', 'hit') + share('rear', 'wreck') + share('left', 'wreck'), 0)
})

test('the steam blows hard until the engine stops, dies away, and ends with a repair', () => {
  const car = createDrivingCar(() => 0, () => 0), calls = [], levels = []
  const steam = createRadiatorSteam({ car, particles: { emit: puff => calls.push(puff) }, sound: { hold: (_, level) => levels.push(level), pop() {}, knock() {}, clang() {} } })
  const drive = parked(), second = () => { calls.length = 0; for (let i = 0; i < 60; i++) steam.render(drive, 1 / 60); return calls.length }
  assert.equal(second(), 0)
  Object.assign(drive.harm, { steaming: 1, life: 4 })
  const hard = second()
  Object.assign(drive.harm, { steaming: 20, dead: true })
  const soft = second()
  Object.assign(drive.harm, { steaming: 60 })
  assert.ok(hard > 60 && soft > 5 && soft < hard / 2 && second() === 0)
  steam.reset()
  assert.equal(levels.at(-1), 0)
  car.dispose()
})

test('every obstacle draws from the catalogue, and nothing small does more than its blow allows', () => {
  assert.equal(new Set(harmOutcomes.map(({ index }) => index)).size, harmOutcomes.length)
  const seen = {}
  for (const kind of Object.keys(kinds)) {
    let mask = 0
    for (let seed = 1; seed <= 60; seed++) {
      const car = parked(), radius = .15
      car.contacts.push({ serial: ++car.contactCount, kind, zone: 'front', band: 'bumper', ahead: 2, right: 0, up: .5, bottom: 0, top: 1.2, closing: 40, normalAhead: 1, normalRight: 0, normalUp: 0, aloft: false, tier: 'wreck', outcome: kinds[kind].outcomes[0].bit, seed: seed * 7919, radius })
      suffer(car, dt)
      mask |= car.harm.outcomes
    }
    seen[kind] = harmsIn(mask).length
  }
  assert.ok(Object.values(seen).every(count => count > 0), JSON.stringify(seen))
  assert.ok(seen.wall > seen.plate, JSON.stringify(seen))
})

test('a part that flies off bounces back from a wall', () => {
  const walls = createObstacles()
  walls.add({ kind: 'wall', at: [6, -8], to: [6, 8], radius: .15, base: 0, bottom: 0, top: 4 })
  for (const [sight, passes] of [[undefined, true], [lineOfSight(walls, .1), false]]) {
    const scene = new Scene(), props = createProps(() => 0, 1, sight), mesh = new Mesh(new BoxGeometry(.4, .1, .4))
    mesh.position.set(0, 1, 0)
    props.launch(mesh, scene, { vx: 14, vy: 3, vz: 1, spin: [3, 0, 0], radius: .15 })
    for (let i = 0; i < 240; i++) props.update(1 / 60)
    assert.equal(mesh.position.x > 6, passes, `${mesh.position.x}`)
    assert.ok(Math.abs(mesh.position.y) < .3)
  }
})
