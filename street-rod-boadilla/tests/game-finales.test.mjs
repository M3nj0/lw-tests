import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { chaseCamera } from '../src/game/chase.ts'
import { centre as centreHeight, toWay, toWorld } from '../src/game/chassis.ts'
import { drivingClock, tickSeconds } from '../src/game/clock.ts'
import { createObstacles, kinds, lineOfSight } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createCrashDirector, slowest } from '../src/game/crash-director.ts'
import { angleIds, clearView } from '../src/game/crash-shots.ts'
import { stageImpact, stuntStages } from '../src/game/dev/crash-stage.ts'
import { endingBit, endings, endingsIn } from '../src/game/endings.ts'
import { requestShift } from '../src/game/dynamics.ts'
import { slowLevels } from '../src/game/sound.ts'
import { createSetPieces } from '../src/game/set-pieces.ts'
import { createSootMarks } from '../src/game/soot-marks.ts'
import { createWreckEffects } from '../src/game/wreck-effects.ts'
import { createWreckFire } from '../src/game/wreck-fire.ts'
import { wreckHere } from '../src/game/wreck.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const wallAt = (x, more = {}) => ({ kind: 'wall', at: [x, -40], to: [x, 40], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9, ...more })
const post = (kind, x, z = .12) => ({ kind, at: [x, z], radius: kind === 'tree' ? .2 : .13, base: 0, bottom: 0, top: kind === 'bollard' ? .64 : 6, crown: kind === 'tree' ? 2 : undefined })

function car(things, kmh, { seed = 1, sideslip = 0, gear = 4, plan } = {}) {
  const obstacles = createObstacles()
  for (const thing of things) obstacles.add(thing)
  const speed = kmh / 3.6
  const drive = Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed, forwardSpeed: speed * Math.cos(sideslip), sideslip, gear })
  drive.flight.plan = plan
  return drive
}
function stunt(plan, seed) {
  const { zone, kmh } = stuntStages[plan], stage = stageImpact(zone, kmh, .15)
  return car([{ ...post('bollard', stage.ahead, stage.right), radius: .15 }], kmh, { seed, plan })
}
const run = (drive, seconds, each, input = coast) => {
  for (let i = 0; i < seconds * 120; i++) {
    stepDrive(course, drive, input, tickSeconds)
    if (each?.(i) === false) break
  }
  return drive
}
const outcome = (kind, id) => kinds[kind].outcomes.find(one => one.id === id).bit

test('a crash that ends the race is judged on the tick of the blow', () => {
  for (const [name, drive] of [
    ['square', car([wallAt(8)], 160)], ['square', car([post('tree', 8)], 150)], ['square', car([post('lamppost', 8)], 150)],
    ['embed', Object.assign(car([wallAt(8)], 160), { crashPlan: outcome('wall', 'embed') })],
    ...['side', 'roof', 'flip', 'teeter'].map(id => ['stunt', stunt(id, 2)]),
  ]) {
    let first
    run(drive, 2, i => { if (drive.contactCount && first === undefined) first = drive.wreck.crashes })
    assert.equal(first, 1, name)
    assert.equal(drive.wreck.cause, name)
    assert.equal(drive.wreck.crashes, 1, 'one crash is one event')
  }
})

test('a wheel lost at speed and a radiator burst by a wreck count, and the slow ones do not', () => {
  for (const [kmh, crashes] of [[120, 1], [30, 0]]) {
    const drive = car([], kmh)
    run(drive, .1)
    Object.assign(drive.harm.limbs[1], { lost: true })
    drive.harm.lame = true
    run(drive, .1)
    assert.equal(drive.wreck.crashes, crashes)
    if (crashes) assert.equal(drive.wreck.cause, 'lostWheel')
  }
  let burst = 0
  for (let seed = 1; seed <= 40; seed++) {
    const drive = run(car([post('bollard', 8)], 150, { seed }), 1.5)
    assert.equal(drive.wreck.cause, drive.harm.steaming ? 'radiator' : undefined, 'a bollard flies and the car drives on')
    burst += drive.wreck.crashes
  }
  assert.ok(burst > 5 && burst < 35)
})

test('the director leaves every other contact alone', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const quiet = [
      ...[4, 14, 32, 90].flatMap(kmh => [car([wallAt(6)], kmh, { seed }), car([post('tree', 6)], kmh, { seed }), car([post('bollard', 6)], kmh, { seed }), car([post('sign', 6)], kmh, { seed })]),
      car([post('sign', 8)], 110, { seed }), car([post('youngTree', 8, .3)], 100, { seed }),
      Object.assign(car([{ ...wallAt(0), at: [-5, 1.6], to: [400, -14] }], 160, { seed })), stunt('hero', seed),
    ]
    for (const drive of quiet) {
      const director = createCrashDirector()
      run(drive, 3, () => assert.equal(director.pace(drive, tickSeconds, false), 1))
      assert.equal(drive.wreck.crashes, 0)
    }
  }
})

// Everything of a drive that is no function.
const picture = drive => JSON.stringify(drive, (key, value) => key === 'obstacles' || key === 'terrain' ? undefined : value)

test('a crash takes the same ticks with the director and without it', () => {
  for (const make of [() => car([wallAt(8)], 160, { seed: 3 }), () => stunt('flip', 5), () => car([post('lamppost', 8)], 150, { seed: 2 })]) {
    const results = [false, true].map(on => {
      const drive = make(), clock = drivingClock(), director = createCrashDirector()
      director.enabled = on
      let ticks = 0, now = 0, frames = 0
      const seen = [], real = performance.now
      performance.now = () => now
      try {
        clock.start(0)
        for (; ticks < 480; frames++) {
          now += 1000 / 60
          clock.setRate(now, director.pace(drive, 1 / 60, false))
          clock.pump(now, () => {
            if (ticks++ >= 480) return
            stepDrive(course, drive, { throttle: ticks < 200, brake: ticks > 300, steer: ticks % 90 < 40 ? 1 : 0 }, tickSeconds)
            if (ticks % 40 === 0) seen.push(picture(drive))
          })
          assert.ok(clock.fraction >= 0 && clock.fraction <= 1)
        }
      } finally { performance.now = real }
      return { seen, frames, time: drive.activeTime }
    })
    assert.deepEqual(results[1].seen, results[0].seen)
    assert.equal(results[1].time, results[0].time)
    assert.ok(results[1].frames > results[0].frames + 25, 'it only takes longer to watch')
  }
})

test('the slow motion eases in, holds by the force of the blow, and gives the full speed back', () => {
  const length = kmh => {
    const drive = car([wallAt(kmh / 3.6 * .2 + 2.2)], kmh), director = createCrashDirector()
    let rate = 1, least = 1, slow = 0, left = 0, last = 1
    for (let frame = 0; frame < 420; frame++) {
      for (left += rate * 2; left >= 1; left--) stepDrive(course, drive, coast, tickSeconds)
      rate = director.pace(drive, 1 / 60, false)
      assert.ok(Math.abs(rate - last) < .5, 'no jump')
      last = rate
      least = Math.min(least, rate)
      if (rate < slowest + .02) slow += 1 / 60
    }
    assert.ok(least >= slowest - 1e-9 && least < slowest + .01)
    assert.equal(rate, 1)
    return slow
  }
  const mild = length(125), hard = length(210)
  assert.ok(mild > .45 && hard > mild + .2 && hard < 1.35, `${mild} ${hard}`)
  // Reduced motion keeps the normal speed, and so does the switch of the lab.
  for (const off of ['reduced', 'switch']) {
    const drive = car([wallAt(8)], 160), director = createCrashDirector()
    director.enabled = off !== 'switch'
    run(drive, 2, () => assert.equal(director.pace(drive, tickSeconds, off === 'reduced'), 1))
    assert.equal(drive.wreck.crashes, 1)
  }
})

test('the clock carries the started part of a tick over a change of speed', () => {
  const clock = drivingClock(), real = performance.now
  let now = 0, ticks = 0
  performance.now = () => now
  try {
    clock.start(0)
    clock.pump(now = 12, () => ticks++)
    const before = clock.fraction
    clock.setRate(now, .2)
    clock.pump(now, () => ticks++)
    assert.ok(Math.abs(clock.fraction - before) < 1e-4)
    clock.pump(now += 1000 / 120 * 5, () => ticks++)
    assert.equal(ticks, 2)
    clock.setRate(now, 1)
    for (let i = 0; i < 60; i++) clock.pump(now += 1000 / 60, () => ticks++)
    assert.equal(ticks, 122)
  } finally { performance.now = real }
})

test('slow motion pulls the sound down and closes it, and normal speed leaves it as it is', () => {
  assert.deepEqual(slowLevels(1), { cents: 0, open: Infinity })
  const slow = slowLevels(.2)
  assert.ok(slow.cents < -900 && slow.cents > -1800 && slow.open < 1200)
  assert.ok(slowLevels(.6).open > 3000)
})

// Play a crash with a camera, a frame of 1/60 s at a time.
function filmed(drive, seconds, { look, scale = 1, forced, reduced = false, on = true } = {}) {
  const camera = new PerspectiveCamera(60, 16 / 9, .1, 500), ground = () => 0
  const chase = chaseCamera(camera, ground, lineOfSight(drive.obstacles)), director = createCrashDirector(ground)
  const centre = new Vector3(), nose = new Vector3(), foot = new Vector3(), place = { x: 0, y: 0, z: 0 }, plain = new PerspectiveCamera()
  chase.start(drive.heading)
  director.enabled = on
  if (forced) director.plan = forced
  let left = 0, heading = drive.heading
  for (let frame = 0; frame < seconds * 60; frame++) {
    const rate = director.pace(drive, 1 / 60, reduced)
    for (left += rate * 2; left >= 1 - 1e-9; left--) stepDrive(course, drive, coast, tickSeconds)
    const at = toWorld(drive, 0, centreHeight, 0, place)
    centre.set(at.x, at.y, at.z)
    const way = toWay(drive, 0, 0, -1, place)
    nose.set(way.x, way.y, way.z)
    if (!drive.flight.flying) heading = drive.heading
    foot.set(drive.point[0], drive.bodyY, drive.point[1])
    chase.follow(foot, heading, drive.vx, drive.vz, rate / 60, reduced, 1 / 60, { flying: drive.flight.flying, x: centre.x - foot.x, y: centre.y - foot.y - centreHeight, z: centre.z - foot.z, altitude: drive.flight.altitude })
    plain.copy(camera)
    director.film(camera, drive, { centre, nose }, chase.jolt, 1 / 60, reduced)
    camera.updateMatrixWorld()
    look?.({ frame, camera, director, centre, plain, rate })
  }
}
const street = [
  // A house on each side of the way, with trees and a low wall in front of one.
  { ...wallAt(0), at: [-40, -7], to: [60, -7] }, { ...wallAt(0), at: [-40, 9], to: [60, 9] },
  ...[4, 14, 24].map(x => ({ ...post('tree', x, 5.5), top: 7 })), { ...wallAt(0), kind: 'parapet', at: [-10, 7.5], to: [40, 7.5], top: .9 },
]

test('every angle sees the car, near walls and trees, and stands free', () => {
  const used = new Set()
  for (const [name, make] of [
    ['wall', seed => car([wallAt(8), ...street], 160, { seed })], ['tree', seed => car([post('tree', 8), ...street], 150, { seed })],
    ['lamppost', seed => car([post('lamppost', 8), ...street], 150, { seed })], ['trees', seed => car([post('tree', 8), post('tree', 3, 4), post('tree', 3, -4), post('tree', 13, 0)], 150, { seed })],
    ...['barrel', 'roof', 'flip', 'side'].map(plan => [plan, seed => { const drive = stunt(plan, seed); for (const thing of street) drive.obstacles.add(thing); return drive }]),
  ]) for (let seed = 1; seed <= 8; seed++) {
    const drive = make(seed)
    let hiddenFor = 0, longest = 0
    filmed(drive, 7, { look({ camera, director, centre }) {
      if (!director.angle) return
      used.add(director.angle)
      const { x, y, z } = camera.position, run = drive.obstacles.get(drive.wreck.obstacle)?.run ?? 0
      hiddenFor = clearView({ obstacles: drive.obstacles, gone: drive.gone, ground: () => 0 }, camera.position, centre.x, centre.y + .2, centre.z, run) ? 0 : hiddenFor + 1
      longest = Math.max(longest, hiddenFor)
      // The middle of the car stays well inside the picture.
      const shown = centre.clone().project(camera)
      assert.ok(Math.abs(shown.x) < .8 && Math.abs(shown.y) < .8 && shown.z < 1, `${name} ${seed}: ${director.angle} ${shown.x} ${shown.y}`)
      assert.ok(camera.position.distanceTo(centre) > 1.5, `${name} ${seed}: ${director.angle} too close`)
      assert.ok(y > .2 && Number.isFinite(x + z))
    } })
    assert.ok(longest <= 10, `${name} ${seed}: hidden for ${longest} frames`)
  }
  assert.deepEqual([...used].sort(), [...angleIds].sort(), 'each angle has its use')
})

test('a wall, a trunk, the leaves of a tree and a hill close the view, and a low wall does not', () => {
  const view = (thing, eye, ground = () => 0) => {
    const obstacles = createObstacles()
    if (thing) obstacles.add(thing)
    return clearView({ obstacles, gone: [], ground }, eye, 0, .8, 0)
  }
  const eye = { x: -8, y: 1.2, z: 0 }
  assert.equal(view(undefined, eye), true)
  assert.equal(view(wallAt(-4), eye), false)
  assert.equal(view(wallAt(4), eye), true)
  assert.equal(view({ ...wallAt(-4), kind: 'parapet', top: .7 }, eye), true)
  assert.equal(view({ ...wallAt(-4), kind: 'hedge', top: 1.4 }, eye), false)
  assert.equal(view({ ...post('tree', -5, 0), radius: .25 }, eye), false)
  assert.equal(view(post('tree', -5, 3), eye), true)
  assert.equal(view({ ...post('tree', -8, 1.2), top: 8 }, { ...eye, y: 6 }), false, 'inside the leaves')
  assert.equal(view(undefined, eye, x => x < -3 && x > -6 ? 3 : 0), false)
  assert.equal(view(wallAt(-8.3), eye), false, 'the eye against the wall')
})

test('the camera goes back to the chase without a jump, and reduced motion never leaves it', () => {
  for (const make of [() => car([wallAt(8)], 160, { seed: 3 }), () => stunt('roof', 3), () => car([post('tree', 8)], 150, { seed: 4 }), () => car([post('lamppost', 8)], 150, { seed: 4 })]) {
    let shots = 0, was, before, home = 0
    // Long enough for an explosion that comes after the crash.
    filmed(make(), 26, { look({ camera, director, plain }) {
      if (director.angle && director.angle !== was) shots++
      if (!director.angle && !director.returning && shots) {
        home++
        assert.ok(camera.position.distanceTo(plain.position) < 1e-9 && camera.fov === plain.fov && camera.quaternion.angleTo(plain.quaternion) < 1e-6)
      }
      if (before && (director.returning || home === 1)) assert.ok(camera.position.distanceTo(before) < 1.6, `${camera.position.distanceTo(before)}`)
      was = director.angle
      before = camera.position.clone()
    } })
    assert.ok(shots >= 1 && shots <= 9, `${shots} shots`)
    assert.ok(home > 60, 'back at the chase')
  }
  for (const options of [{ reduced: true }, { on: false }]) filmed(car([wallAt(8)], 160), 3, { ...options, look({ camera, plain, director, rate }) {
    assert.ok(!director.angle && rate === 1 && camera.position.equals(plain.position))
  } })
})

test('the angles of a crash follow from its seed, and the lab can ask for one', () => {
  const sequence = (seed, options) => {
    const list = []
    filmed(car([post('tree', 8)], 150, { seed }), 5, { ...options, look({ director }) { if (director.angle && director.angle !== list.at(-1)) list.push(director.angle) } })
    return list.join()
  }
  assert.equal(sequence(5), sequence(5))
  assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(seed => sequence(seed))).size > 2)
  for (const id of angleIds) assert.equal(sequence(2, { forced: id }).split(',')[0], id)
})

// A car that lies there as a wreck, on open ground.
const lying = (rest, { seed = 1, plan = 0 } = {}) => {
  const drive = car(rest === 'embedded' ? [wallAt(2.2)] : [], 0, { seed })
  wreckHere(drive, rest, plan)
  return drive
}

test('every wreck at rest draws an ending that suits it, and the same seed draws the same ones', () => {
  const seen = new Set()
  for (const rest of ['roof', 'side', 'wheels', 'embedded']) for (let seed = 1; seed <= 40; seed++) {
    const [one, two] = [0, 0].map(() => run(lying(rest, { seed }), 14))
    // An explosion may lay it down another way.
    if (one.wreck.blasts) seen.add('blast')
    else assert.equal(one.wreck.rest, rest)
    assert.ok(one.wreck.endings, 'something happens')
    assert.deepEqual(one.wreck, two.wreck)
    for (const ending of endingsIn(one.wreck.endings)) {
      assert.ok(ending.rests.includes(rest), `${ending.id} on ${rest}`)
      seen.add(ending.id)
    }
  }
  assert.ok(seen.has('blast'))
  assert.ok(endings.filter(({ rare, begins }) => !rare && !begins).every(({ id }) => seen.has(id)), [...seen].join())
  // A car that drives on has none, and neither does one without a crash.
  for (const drive of [car([wallAt(6)], 32), car([], 60)]) assert.equal(run(drive, 4).wreck.endings, 0)
})

test('the bits of the catalogue are fixed and every ending can happen', () => {
  assert.equal(new Set(endings.map(({ bit }) => bit)).size, endings.length)
  endings.forEach(({ bit, index, rests, weight, only, after, begins, chance }, i) => {
    assert.deepEqual([index, bit], [i, 1 << i])
    assert.ok(rests.length && (begins ? chance > 0 : weight > 0) && (!only || after.length))
  })
})

test('a wheel in the air slows to a stop, and what falls or opens comes from the car', () => {
  const roof = lying('roof', { plan: endingBit.wheelSpin }), rates = []
  let before = 0
  run(roof, 14, i => {
    const { spin } = roof.wheels[roof.wreck.wheel]
    if (roof.wreck.rest && i % 60 === 0) rates.push(Math.abs(spin - before))
    if (i % 60 === 59) before = spin
  })
  assert.ok(rates[1] > .1 && rates.at(-1) === 0, rates.join(' '))
  const open = run(lying('wheels', { plan: endingBit.dropOpen }), 4), last = run(lying('wheels', { plan: endingBit.lastPart }), 5)
  assert.equal(open.harm.parts[open.wreck.opened].state, 'loose')
  assert.equal(Object.values(last.harm.parts).filter(({ state }) => state === 'gone').length > 0, true)
  assert.ok(last.wreck.fling < .5, 'it only drops')
})

test('each quiet ending can be seen or heard, ends by itself and leaves nothing behind after a reset', () => {
  for (const ending of endings.filter(({ group }) => group === 'quiet')) {
    const drive = lying(ending.rests[0], { plan: ending.bit, seed: 3 }), heard = {}, stains = []
    const sound = new Proxy({}, { get: (_, name) => (...levels) => (heard[name] ??= []).push(levels) }), looks = Array.from({ length: 22 }, () => ({ x: 0, y: 0 }))
    let puffs = 0
    const group = new Group(), scene = new Group()
    group.position.set(drive.point[0], 0, drive.point[1])
    group.updateMatrixWorld(true)
    const show = createWreckEffects({
      car: { group, skin: { looks }, anchor: (point, target) => group.localToWorld(target.fromArray(point)) }, scene, view: new Vector3(-6, 3, 0), ground: () => 0,
      particles: { emit: () => puffs++ }, fire: { observe() {}, render() {}, reset() {}, dispose() {} }, pieces: { render() {}, reset() {}, dispose() {} }, decals: { stamp: (...stamp) => stains.push(stamp), advance() {}, clear() { stains.length = 0 } }, sound,
    })
    let moved = 0, dark = 0
    const hubcap = scene.children[0], start = new Vector3()
    run(drive, 24, i => {
      show.observe(drive)
      if (i % 2) return
      if (!hubcap.visible) start.copy(hubcap.position)
      show.render(drive, 1 / 60)
      if (hubcap.visible) moved = Math.max(moved, hubcap.position.distanceTo(start))
      dark = Math.max(dark, looks[1].y)
    })
    const evidence = {
      wheelSpin: () => drive.wheels[drive.wreck.wheel].spin !== 0, hubcap: () => moved > 1.5 && hubcap.position.y < .1 && heard.tube.length > 4,
      ticking: () => heard.tick.length > 8 && puffs > 40, horn: () => heard.horn[0][0] === 1 && heard.horn.at(-1)[0] === 0, flicker: () => dark === 1 && looks[1].y === 1,
      dropOpen: () => heard.knock.length === 1, lastPart: () => true, puddle: () => stains.length === 1 && stains[0][0] === 'pool',
    }
    assert.ok(evidence[ending.id](), ending.id)
    show.reset()
    assert.ok(!hubcap.visible && looks.every(({ y }) => y === 0) && !stains.length)
  }
})

// Everything that the fire shows, noted down.
function burning(drive, view = new Vector3(-6, 3, 4)) {
  const group = new Group(), scene = new Group(), noted = { stamps: [], lights: [], booms: [], beats: [], balls: 0, puffs: 0, thrown: [], char: [0, 0], fire: 0 }, soot = createSootMarks()
  const show = createWreckFire({
    car: { group, char: (...levels) => { noted.char = levels }, anchor: (point, target) => group.localToWorld(target.fromArray(point)) },
    scene, view, ground: () => 0, particles: { emit: () => noted.puffs++ }, decals: { stamp: (...mark) => noted.stamps.push(mark) }, lights: { stamp: (...mark) => noted.lights.push(mark) },
    fireballs: { ignite: () => noted.balls++, advance() {}, clear() {} }, flash: { flash: strength => { noted.flash = strength } }, debris: { throw: ({ part }) => noted.thrown.push(part) }, soot,
    sound: { boom: level => noted.booms.push(level), bang() {}, tick() {}, fire: level => { noted.fire = level } }, camera: { direct: beat => noted.beats.push(beat) },
  })
  return { noted, soot, show, step(i) {
    group.position.set(drive.point[0], 0, drive.point[1])
    group.updateMatrixWorld(true)
    show.observe(drive)
    if (i % 2) show.render(drive, 1 / 60)
  } }
}

test('a burnt or exploded car cannot drive', () => {
  for (const id of ['bonnetFire', 'fuelFire', 'blowUp', 'lateBlast', 'burntShell']) for (const rest of ['wheels', 'embedded']) {
    const drive = run(lying(rest, { plan: endingBit[id], seed: 4 }), 20)
    assert.ok(drive.harm.dead, id)
    // Even if somebody set it on its wheels again, in the open and in first gear.
    Object.assign(drive, { pinned: 0, point: [-60, 0], speed: 0, forwardSpeed: 0, vx: 0, vz: 0 })
    requestShift(drive, 1)
    const [x, z] = drive.point
    run(drive, 5, undefined, { ...coast, throttle: true })
    assert.ok(Math.hypot(drive.point[0] - x, drive.point[1] - z) < .5 && drive.speed < .2 && drive.rpm === 0, `${id} ${rest}`)
  }
})

test('the tank goes after the fuel has run out and burnt back, and the car jumps, sheds its parts and lies still again', () => {
  for (const rest of ['wheels', 'roof', 'side', 'embedded']) {
    const drive = lying(rest, { plan: endingBit.fuelFire, seed: 6 }), { noted, step, show } = burning(drive)
    let blast, high = 0, fuse = 0, was = 0
    run(drive, 24, i => {
      step(i)
      if (drive.wreck.blasts && blast === undefined) [blast, fuse] = [drive.wreck.ages[9], was]
      if (blast) high = Math.max(high, drive.bodyY)
      was = drive.wreck.fuse
    })
    assert.ok(blast >= 4.6 && blast < 5.7 && fuse > 0 && fuse < .02, `${rest} ${blast} ${fuse}`)
    assert.ok(rest === 'embedded' || high > .8, `${rest} ${high}`)
    assert.ok(drive.wreck.rest, 'it comes to rest again')
    for (const part of ['bonnet', 'tailgate', 'doorLeft', 'doorRight']) assert.equal(drive.harm.parts[part].state, 'gone')
    assert.ok(drive.harm.panes.every(({ burst }) => burst) && drive.harm.limbs.some(({ lost }) => lost) && drive.harm.limbs.every(({ lost, rim }) => lost || rim))
    // Every explosion is loud and shakes the picture by more than 30 cm.
    assert.deepEqual([noted.booms, noted.flash], [[2], 1])
    assert.ok(.5 * noted.beats[0].shake ** 1.5 > .3 && noted.balls === 3)
    assert.ok(noted.thrown.includes('seat') && noted.thrown.includes('steeringWheel'))
    assert.ok(noted.stamps.filter(([kind]) => kind === 'pool').length > 4 && noted.stamps.some(([kind]) => kind === 'scorch'))
    assert.deepEqual(noted.char, [1, 1])
    // It still smokes, and the noise is over.
    const { puffs } = noted
    run(drive, 10, step)
    assert.ok(noted.puffs > puffs + 40 && noted.fire === 0)
    show.reset()
    assert.deepEqual(noted.char, [0, 0])
  }
})

test('a crash can blow the car up at once, a dead one can burn as it rolls, and what burns ends as a shell', () => {
  let blown = 0
  for (let seed = 1; seed <= 150; seed++) {
    const drive = run(car([wallAt(8)], 160, { seed }), 1)
    if (drive.wreck.endings & endingBit.blowUp) blown++
    assert.equal(drive.wreck.blasts, drive.wreck.endings & endingBit.blowUp ? 1 : 0)
  }
  assert.ok(blown > 2 && blown < 25, `rare, but not never: ${blown}`)
  const rolling = lying('wheels', { plan: endingBit.rollingFire })
  let burns = 0
  run(rolling, 14, () => { if (rolling.wreck.endings & endingBit.rollingFire && rolling.speed > 1) burns++ })
  assert.ok(burns > 240 && rolling.wreck.rest === 'wheels', `${burns}`)
  let shells = 0, late = 0
  for (let seed = 1; seed <= 200; seed++) {
    const drive = run(lying('wheels', { seed }), 48)
    if (!(drive.wreck.endings & (endingBit.bonnetFire | endingBit.fuelFire))) continue
    assert.ok(drive.wreck.endings & endingBit.burntShell, 'it burns out')
    shells++
    if (drive.wreck.endings & endingBit.lateBlast) late++
  }
  assert.ok(shells > 15 && late > 1 && late < shells / 2, `${shells} ${late}`)
})

test('a fire or an explosion on the way burns out like any other, once the car lies still', () => {
  const rolling = run(lying('wheels', { plan: 0 }), 0)
  assert.equal(rolling.wreck.owes, undefined)
  let burnt = 0, fires = 0
  for (let seed = 1; seed <= 60; seed++) {
    const drive = run(car([wallAt(8)], 160, { seed }), 48)
    if (!(drive.wreck.endings & (endingBit.blowUp | endingBit.rollingFire))) continue
    fires++
    if (drive.wreck.endings & endingBit.burntShell) burnt++
  }
  assert.ok(fires > 2, `${fires}`)
  assert.equal(burnt, fires)
})

test('the soot goes on what stands beside the fire', () => {
  for (const [thing, mark] of [[wallAt(3.4), 0], [post('tree', 3.2), 1], [post('bollard', 3.2), undefined], [wallAt(12), undefined]]) {
    const drive = car([thing], 0)
    wreckHere(drive, 'wheels', endingBit.burntShell)
    const { soot, step, show } = burning(drive)
    run(drive, 6, step)
    assert.deepEqual(soot.group.children.map(({ visible }) => visible), [0, 1].map(i => i === mark), thing.kind)
    show.reset()
    assert.ok(soot.group.children.every(({ visible }) => !visible))
  }
})

test('the director is there before an explosion, and slows down for it', () => {
  const drive = lying('wheels', { plan: endingBit.lateBlast, seed: 3 }), director = createCrashDirector()
  // Long after the crash, with the camera at home.
  let before = 0, least = 1
  const { wreck } = drive
  run(drive, 14, i => {
    if (i === 60) wreck.ages[endings.find(({ id }) => id === 'lateBlast').index] = -9
    const rate = director.pace(drive, tickSeconds, false)
    if (!wreck.blasts) before = wreck.fuse
    else least = Math.min(least, rate)
  })
  assert.ok(before < .02 && least < .35 && director.rate === 1, `${before} ${least}`)
})

// A real crash that is asked for a set piece.
const staged = (thing, id, { seed = 2, crashPlan = 0 } = {}) => {
  const drive = Object.assign(car([thing], 150, { seed }), { crashPlan })
  drive.wreck.plan = endingBit[id]
  return drive
}

test('a tree snaps and comes down across the car that is wrapped round it, and stands again after a reset', () => {
  const drive = staged(post('tree', 8), 'wrapAround'), model = new Group(), group = new Group(), noted = [], thrown = []
  model.position.set(8, 0, .12)
  const show = createSetPieces({
    car: { group, anchor: (point, target) => group.localToWorld(target.fromArray(point)) }, scene: new Group(), models: new Map([[1, model]]), ground: () => 0,
    particles: { emit() {} }, debris: { throw: ({ part }) => thrown.push(part) }, sound: new Proxy({}, { get: (_, name) => () => noted.push(name) }), camera: { direct: beat => noted.push(beat.shake) },
  })
  const top = new Vector3()
  run(drive, 6, i => {
    group.position.set(drive.point[0], 0, drive.point[1])
    group.updateMatrixWorld(true)
    if (i % 2) show.render(drive, 1 / 60)
    if (i === 120) assert.equal(drive.wreck.felled, 0, 'it holds for a moment')
  })
  assert.equal(drive.wreck.rest, 'embedded')
  assert.ok(drive.point[0] > 5.4 && Math.cos(drive.roll) > .95, 'the car stays at the trunk')
  assert.ok(drive.harm.dead && drive.harm.roofLeft + drive.harm.roofRight > .05 && drive.harm.panes[0].burst && drive.gone.includes(1))
  top.set(0, 6, 0).applyQuaternion(model.quaternion).add(model.position)
  assert.ok(top.y < 3.4 && top.x < 6, `its top lies over the car: ${top.toArray()}`)
  assert.ok(noted.includes('thud') && noted.some(level => level > .8) && thrown.includes('splinter'))
  show.reset()
  assert.ok(model.position.equals(new Vector3(8, 0, .12)) && model.quaternion.w === 1)
  // A pole or a tree that comes out holds nobody, and no other cause has it.
  const wall = run(staged(wallAt(8), 'wrapAround'), 3)
  assert.ok(!wall.wreck.felled && !(wall.wreck.endings & endingBit.wrapAround))
})

test('the crown of a falling tree never comes down on the camera or in front of it', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const drive = staged({ ...post('tree', 8), top: 9, crown: 4 }, 'wrapAround', { seed })
    let covered = 0, longest = 0, seen = 0
    filmed(drive, 9, { look({ camera, director, centre }) {
      const { felled, fellWay, obstacle } = drive.wreck
      if (!director.angle && !director.returning || felled < .9) return
      seen++
      const { ax, az } = drive.obstacles.get(obstacle), eye = camera.position, leaf = new Vector3(), near = new Vector3()
      // The middle of the leaves, two thirds up the trunk, as it lies in this frame.
      leaf.set(ax + 6 * Math.sin(felled) * Math.cos(fellWay), 6 * Math.cos(felled), az + 6 * Math.sin(felled) * Math.sin(fellWay))
      const way = centre.clone().sub(eye), share = Math.min(1, Math.max(0, near.copy(leaf).sub(eye).dot(way) / way.lengthSq()))
      const hides = leaf.distanceTo(eye) < 3.4 || share < .9 && near.copy(eye).addScaledVector(way, share).distanceTo(leaf) < 3
      longest = Math.max(longest, covered = hides ? covered + 1 : 0)
    } })
    assert.ok(seen > 20, `${seed}: the film shows how it falls`)
    assert.ok(longest <= 10, `${seed}: the leaves hide the car for ${longest} frames`)
  }
})

test('the wall buries the nose, the car goes over from its nose, turns on its roof and folds its wheels', () => {
  const embed = outcome('wall', 'embed')
  const buried = run(staged(wallAt(8), 'buried', { crashPlan: embed }), 3)
  assert.ok(buried.wreck.rest === 'embedded' && buried.harm.dead && buried.harm.panes[0].burst && buried.harm.roofLeft + buried.harm.roofRight > 0)
  let over = 0
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const drive = staged(wallAt(8), 'teeterOver', { seed })
    let steep = 0
    run(drive, 9, () => { if (drive.pitch < -1.05) steep++ })
    assert.ok(steep > 150, `it stands on its nose: ${steep} ticks`)
    over += ['side', 'roof'].includes(drive.wreck.rest)
  }
  assert.ok(over === 6, `${over} of 6 go over`)
  const top = lying('roof', { plan: endingBit.roofSpin })
  let turned = 0, before, last = -1
  run(top, 9, () => {
    if (before !== undefined) turned += Math.abs(Math.atan2(Math.sin(top.heading - before), Math.cos(top.heading - before)))
    if (top.wreck.ages[16] > .3) last = Math.max(last, Math.cos(top.roll) * Math.cos(top.pitch))
    before = top.heading
  })
  assert.ok(turned > 4 * Math.PI, `${turned / 2 / Math.PI} turns`)
  assert.ok(last < -.7 && top.wreck.rest === 'roof' && top.yawRate === 0 && Math.hypot(...top.point) < 1.5)
  const low = lying('wheels', { plan: endingBit.splay }), height = low.bodyY
  run(low, 6)
  assert.ok(low.harm.limbs.every(({ bent }, i) => bent * (i % 2 ? -1 : 1) > 1) && low.bodyY < height - .15, 'it lies on its belly')
  assert.ok(low.harm.parts.frontBumper.state === 'gone' && low.harm.parts.rearBumper.state === 'gone')
})

test('the set pieces are rare, and a slide on the roof can only turn into a spin with the speed that it has', () => {
  const seen = {}
  for (let seed = 1; seed <= 120; seed++) for (const make of [() => car([wallAt(8)], 160, { seed }), () => car([post('tree', 8)], 150, { seed }), () => stunt('roof', seed)]) {
    const drive = make()
    let speed = 0, whirl = 0
    run(drive, 3.4, () => {
      if (!whirl && drive.wreck.whirl) whirl = drive.wreck.whirl
      else if (!whirl) ({ speed } = drive)
    })
    if (whirl) assert.ok(.86 * whirl ** 2 < speed ** 2 / 2, `${whirl} rad/s from ${speed} m/s`)
    for (const { id, group } of endingsIn(drive.wreck.endings)) if (group === 'set') seen[id] = (seen[id] ?? 0) + 1
  }
  for (const id of ['wrapAround', 'roofSpin', 'teeterOver']) assert.ok(seen[id] > 1 && seen[id] < 30, JSON.stringify(seen))
})
