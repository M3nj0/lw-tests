import * as THREE from 'three'
import assert from 'node:assert/strict'
import test from 'node:test'
import { combos, combosIn, comboBit, cryWolf, pickCombos, returnMoment } from '../src/game/combos.ts'
import { blowEngine, createDrive, requestShift, stepDrive } from '../src/game/course.ts'
import { createDebris } from '../src/game/debris.ts'
import { extras, extrasIn, pickExtras } from '../src/game/extras.ts'
import { bit, catalogue, drawFailure, failureMoment } from '../src/game/failure.ts'
import { createFailureEffects } from '../src/game/failure-effects.ts'
import { tickSeconds } from '../src/game/clock.ts'

const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const rareMask = catalogue.reduce((mask, { rare, bit: one }) => rare ? mask | one : mask, 0)
const coast = { throttle: false, brake: false, steer: 0 }
const outcomesOf = ({ needs, spark }) => needs | (spark & -spark)
// These come from the outcomes. A false alarm has a rule of its own.
const drawn = combos.filter(({ needs }) => needs)

// Play a forced combo and note what it asks for, with the age at which it did.
function play(id, seconds, { kmh = 100, reduced = false, extra = 0, seed = 3, extras = 0, pipes = 2, each = () => {} } = {}) {
  const log = [], at = { x: 0, y: 0, z: 0 }
  let age = 0, live = 0
  const note = name => (...args) => { log.push({ name, age, args }) }
  const ribbon = name => ({ lay: note(name), lift() {}, advance() {}, clear() {} })
  const drive = createDrive(course, undefined, seed)
  Object.assign(drive, { speed: kmh / 3.6, forwardSpeed: kmh / 3.6, vx: kmh / 3.6, gear: 5, rpm: 4000 })
  const place = target => target.set(drive.point[0], .5, drive.point[1])
  const effects = createFailureEffects({
    particles: { emit: particle => log.push({ name: 'particle', age, args: [{ ...particle }] }), stats: () => ({ live }) },
    debris: { throw: note('part'), update() {}, clear() {} }, props: { launch(...args) {
      note('launch')(...args)
      return { at, velocity: at, landed: false }
    }, release: note('release'), update() {}, clear() {} },
    oil: ribbon('oil'), fire: ribbon('fire'), fireballs: { ignite: note('ball'), advance() {}, clear() {} },
    decals: { stamp() {}, advance() {}, clear() {} }, flash: { flash() {}, advance() {}, clear() {} },
    scene: new THREE.Scene(), ground: () => 0,
    sound: Object.fromEntries(['bang', 'boom', 'pop', 'clang', 'steam', 'tick', 'whistle', 'scrape', 'fire'].map(name => [name, note(name)])),
    car: {
      outlets: Array.from({ length: pipes }, () => new THREE.Vector3()),
      tailpipe(index, position, backward) {
        place(position)
        position.z += index ? .42 : -.42
        backward.set(-1, 0, 0)
      },
      anchor: ([across, up, along], target) => target.set(drive.point[0] - along, up, drive.point[1] + across),
      setExhaustHeat: note('heat'), setBonnet: note('bonnet'), setExhaustDrop: note('pipes'), carryEngine: note('carry'), setSoot() {}, detach: part => ({ name: part }), restore() {},
    },
    camera: { direct: note('camera') }, random: () => .5,
  })
  const combo = combos.find(entry => entry.id === id)
  drive.comboPlan = combo.bit
  drive.extraPlan = extras
  blowEngine(drive, outcomesOf(combo) | extra, .6)
  effects.observe(drive)
  for (; age < seconds; age += 1 / 60) {
    each(drive, age)
    drive.point = [drive.point[0] + drive.vx / 60, drive.point[1]]
    drive.failureAge = age
    if (drive.held && age >= drive.heldFor) blowEngine(drive, drive.held, .6)
    effects.observe(drive)
    effects.render(drive, 1 / 60, reduced)
  }
  return { drive, effects, log, of: name => log.filter(entry => entry.name === name) }
}

test('the combos keep their fixed bits and can really be drawn', () => {
  for (const [i, combo] of combos.entries()) {
    assert.equal(combo.index, i)
    assert.equal(combo.bit, 1 << i)
    assert.equal(comboBit[combo.id], combo.bit)
    assert.ok(combo.chance > 0 && combo.chance <= 1)
    assert.equal(combo.replaces & ~combo.needs, 0)
    const mask = outcomesOf(combo)
    for (const outcome of catalogue) if (mask & outcome.bit) assert.equal(outcome.excludes & mask, 0, combo.id)
  }
  const seen = new Set()
  for (const severity of [.1, .3, .5, .6, .8, 1]) for (let seed = 1; seed <= 3000; seed++) {
    const mask = drawFailure({ rng: seed, cylinders: 4 }, severity)
    for (const { id } of combosIn(pickCombos(mask, mask, seed * 7919))) seen.add(id)
  }
  assert.equal(seen.size, drawn.length)
})

test('a combo needs its outcomes, plays as often as its chance and never moves the generator', () => {
  for (const { bit: one, needs, spark, chance } of drawn) {
    const mask = needs | (spark & -spark)
    let played = 0
    for (let seed = 1; seed <= 4000; seed++) {
      const picked = pickCombos(mask, mask, Math.imul(seed, 2654435761) >>> 0)
      assert.equal(picked, pickCombos(mask, mask, Math.imul(seed, 2654435761) >>> 0))
      if (picked & one) played++
      assert.equal(pickCombos(mask, 0, seed) & one, 0)
      for (const outcome of catalogue) if (needs & outcome.bit) assert.equal(pickCombos(mask & ~outcome.bit, mask, seed) & one, 0)
    }
    assert.ok(Math.abs(played / 4000 - chance) < .04, `${played}`)
  }
  const [plain, forced] = [0, comboBit.machineGun].map(plan => {
    const car = createDrive(course, undefined, 11)
    car.comboPlan = plan
    blowEngine(car, bit.limp | bit.exhaustDrop, .2)
    return car
  })
  assert.equal(forced.combos, comboBit.machineGun)
  assert.equal(forced.comboPlan, 0)
  for (const key of ['rng', 'failureSeed', 'failures', 'cylinders']) assert.equal(plain[key], forced[key])
})

test('a limiter failure never shoots its exhaust off', () => {
  const mask = bit.backfireBlast | bit.exhaustDrop
  for (let seed = 1; seed <= 400; seed++) {
    const car = createDrive(course, undefined, seed)
    blowEngine(car, mask, .2)
    assert.equal(car.combos & comboBit.exhaustCannon, 0)
    assert.equal(pickCombos(mask, mask, seed, .34) & comboBit.exhaustCannon, 0)
  }
  assert.ok(Array.from({ length: 50 }, (_, seed) => pickCombos(mask, mask, seed, .35)).some(picked => picked & comboBit.exhaustCannon))
})

test('no lasting sound stays on after the show that asked for it', () => {
  const runs = [...combos.map(({ id }) => [id, 0]), ...extras.map(({ bit: one }) => ['falseAlarm', one])]
  for (const [id, one] of runs) for (const seed of [3, 4, 5, 6]) {
    const { log } = play(id, 45, { seed, extras: one, extra: one ? bit.puff : 0 })
    for (const name of ['steam', 'scrape', 'fire']) {
      const last = log.filter(entry => entry.name === name).at(-1)
      if (last?.args[0] > 0) assert.ok(last.age > 44.9, `${id} ${one} leaves ${name} at ${last.args[0]} since ${last.age}`)
    }
  }
})

test('a combo does not change how the car drives, except for the engine that lands on it', () => {
  for (const combo of drawn) {
    if (combo.id === 'returnToSender') continue
    const [one, other] = [0, combo.bit].map(plan => {
      const car = createDrive(course, undefined, 5)
      Object.assign(car, { speed: 40, forwardSpeed: 40, gear: 4, rpm: 5000, comboPlan: plan })
      blowEngine(car, outcomesOf(combo), .8)
      for (let i = 0; i < 480; i++) stepDrive(course, car, { throttle: i % 90 < 60, brake: false, steer: .1 }, tickSeconds)
      const { ground: _, combos: __, ...state } = car
      return JSON.stringify(state)
    })
    assert.equal(one, other, combo.id)
  }
})

test('burning oil chases the car along its own trail and then burns under it', () => {
  const { log, of } = play('oilFire', 6)
  const lit = of('fire').filter(({ args }) => args.length > 1)
  assert.ok(lit.length && lit[0].age >= .75)
  assert.ok(of('oil').some(({ age }) => age > 4), 'the sump keeps pouring')
  const chasing = lit.filter(({ args }) => args[0] === 2), back = lit.filter(({ args }) => args[0] === 3)
  assert.ok(back.length > 20 && back.at(-1).args[1] < back[0].args[1])
  assert.ok(chasing.at(-1).args[1] > chasing[0].args[1] + 50)
  assert.ok(of('boom').some(({ args }) => args[0] === .7), 'it reaches the car')
  assert.ok(log.filter(({ name, age, args }) => name === 'particle' && age > 3 && args[0].glow && args[0].vx > 15).length > 100)
})

test('the machine gun fires at once and again at each lift of the throttle, until the engine dies', () => {
  const { of } = play('machineGun', 9, { each: (drive, age) => {
    drive.throttle = age > 2 && age < 3 || age > 5 && age < 6 ? 1 : 0
    if (age > 7) drive.engineFailed = true
  } })
  const shots = of('pop')
  const within = (from, to) => shots.filter(({ age }) => age >= from && age < to).length
  assert.equal(within(0, 2), 9)
  assert.equal(within(2, 3), 0)
  for (const [from, to] of [[3, 5], [6, 7]]) assert.ok(within(from, to) >= 5 && within(from, to) <= 9, `${within(from, to)}`)
  assert.equal(within(7.1, 9), 0)
  assert.ok(of('pipes').some(({ age, args }) => age > .5 && args[0] < .3), 'the pipes hop')
  assert.ok(of('heat').some(({ args }) => args[0] > .6), 'the pipes glow')
})

test('one exhaust handles every shot and centres the smoke rings on its tip', () => {
  const shots = play('machineGun', 2, { pipes: 1 })
  assert.equal(shots.of('pop').length, 9)
  const ring = play('smokeRings', 1, { pipes: 1 }).of('particle').filter(({ args: [p] }) => p.alpha === .85)
  assert.ok(ring.length >= 30)
  const centre = ring.reduce((sum, { args: [p] }) => sum + p.z, 0) / ring.length
  assert.ok(Math.abs(centre + .42) < .001)
})

test('smoke rings leave before the smoke screen and reach the camera', () => {
  const { of } = play('smokeRings', 4)
  const white = of('particle').filter(({ args: [p] }) => p.b > .9)
  const ring = white.filter(({ args: [p] }) => p.alpha === .85)
  assert.ok(ring.length >= 90 && ring.length <= 150 && ring.length % 30 === 0)
  assert.ok(ring.every(({ age, args: [p] }) => age < 1.5 && p.vx < 100 / 3.6 - 5))
  assert.ok(Math.min(...white.filter(({ args: [p] }) => p.alpha !== .85).map(({ age }) => age)) > 1.85)
})

test('the pressure cooker rattles the bonnet, blows it open once and doubles the column', () => {
  const { of } = play('pressureCooker', 5)
  const angles = of('bonnet')
  assert.ok(angles.filter(({ age }) => age < 1.45).every(({ args }) => args[0] >= 0 && args[0] < .2))
  assert.ok(angles.at(-1).args[0] > 1.1)
  assert.deepEqual(of('boom').map(({ age, args }) => [Math.round(age * 10) / 10, args[0]]), [[1.5, 1]])
  assert.ok(Math.max(...of('particle').map(({ args: [p] }) => p.shape ? 0 : p.vy)) > 13)
  assert.ok(play('pressureCooker', 1, { reduced: true }).of('bonnet').length === 0)
})

test('the fuse burns up the road and reaches the car when the tank goes off', () => {
  for (const kmh of [0, 40, 200]) {
    const { drive, of } = play('fuse', 4, { kmh })
    const blast = failureMoment(drive.failures, drive.failureSeed, 'tankBlast')
    assert.ok(of('boom').some(({ age, args }) => args[0] === 2 && Math.abs(age - blast) < .04))
    if (!kmh) continue
    const lit = of('fire').filter(({ args }) => args.length > 1)
    assert.ok(Math.abs(lit[0].age - (blast - 1)) < .06, `${lit[0].age} against ${blast}`)
    // The tank is 1.75 m behind the middle of the car.
    const last = lit.filter(({ age }) => age < blast).at(-1), car = kmh / 3.6 * last.age
    assert.ok(car - 1.75 - last.args[1] < 2.5, `${car} against ${last.args[1]}`)
  }
})

test('the torch burns over the roof until the bonnet tears off', () => {
  const { of } = play('torch', 7)
  assert.ok(of('boom').some(({ age, args }) => args[0] === .8 && Math.abs(age - 3.6) < .03))
  assert.deepEqual(of('launch').map(({ age, args }) => [args[0].name, Math.round(age * 10) / 10]), [['bonnet', 3.6]])
  assert.ok(of('bonnet').every(({ age }) => age < 3.65))
  const flames = of('particle').filter(({ age, args: [p] }) => age > 2 && age < 3 && p.glow && p.vy > 3)
  assert.ok(flames.length > 200, `${flames.length}`)
})

test('the exhaust cannon shoots the pipes past the camera once', () => {
  const { of } = play('exhaustCannon', 4)
  const [[mesh, , flight], ...others] = of('launch').map(({ args }) => args)
  assert.equal(mesh.name, 'exhausts')
  assert.equal(others.length, 0)
  assert.ok(flight.vx < 100 / 3.6 - 6 && flight.vy > 4 && Math.abs(flight.vz) > .8)
  assert.equal(of('scrape').length, 0)
})

test('steam puts the fire out, and in about half of the cases it comes back', () => {
  let returned = 0
  for (let seed = 1; seed <= 40; seed++) {
    const { of } = play('fireOut', 9, { seed })
    const heat = (from, to) => Math.max(0, ...of('fire').filter(({ age, args }) => args.length === 1 && age > from && age < to).map(({ args }) => args[0]))
    assert.ok(heat(2, 3.5) > .9 && heat(3.8, 6.9) === 0)
    assert.equal(of('ball').length, heat(7.1, 9) > .5 ? 1 : 0)
    returned += of('ball').length
  }
  assert.ok(returned > 8 && returned < 32, `${returned}`)
})

test('one piston flies up with a trail and rings on the road when it lands', () => {
  const { of } = play('pistonShot', 6, { kmh: 220 })
  const shot = of('part').filter(({ args: [part] }) => part.vy === 17)
  assert.equal(shot.length, 1)
  assert.ok(Math.abs(shot[0].age - .55) < .03)
  const trail = of('particle').filter(({ args: [p] }) => p.alpha === .65).map(({ args: [p] }) => p.y)
  assert.ok(Math.max(...trail) > 12.5)
  // The real pool takes the piston along the same path as the glowing head of the trail.
  const pool = createDebris(() => -10)
  pool.throw(shot[0].args[0])
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3()
  const heads = of('particle').filter(({ age, args: [p] }) => p.glow && p.size === .3 && p.life === .05 && age > shot[0].age)
  assert.ok(heads.length > 150)
  // The shot can fall up to one frame before the piston is thrown.
  const frame = 220 / 3.6 / 60
  for (const { args: [head] } of heads) {
    pool.update(1 / 60)
    pool.mesh.getMatrixAt(0, matrix)
    assert.ok(place.setFromMatrixPosition(matrix).distanceTo(head) < 1.1 * frame, `${place.distanceTo(head)}`)
  }
  const landing = of('clang').at(-1).age - shot[0].age
  assert.ok(Math.abs(landing - 3.25) < .04, `${landing}`)
})

test('a false alarm holds back the same failure for two seconds of silence', () => {
  let alarms = 0
  for (let seed = 1; seed <= 400; seed++) {
    const car = createDrive(course, undefined, seed)
    Object.assign(car, { speed: 220 / 3.6, forwardSpeed: 220 / 3.6, gear: 5, rpm: 7000 })
    const twin = { ...car, rng: seed, comboPlan: comboBit.oilFire }
    for (const one of [car, twin]) requestShift(one, 1)
    let waited = 0
    for (let i = 0; i < 360 && !car.failures; i++) {
      for (const one of [car, twin]) if (!one.failures) stepDrive(course, one, coast, tickSeconds)
      if (car.held) {
        waited++
        assert.ok(car.engineFailed && !car.failures && car.throttle === 0)
      }
    }
    assert.ok(car.failures && car.engineFailed && !car.held)
    // Same outcomes and same details. Only the moment differs.
    for (const key of ['failures', 'failureSeed', 'rng']) assert.equal(car[key], twin[key], `${seed}: ${key}`)
    assert.equal(Boolean(car.combos & comboBit.falseAlarm), waited > 0)
    if (!waited) continue
    alarms++
    assert.ok(Math.abs(waited * tickSeconds - 2.2) < .02, `${waited}`)
  }
  assert.ok(alarms > 20 && alarms < 62, `${alarms}`)
  // A mild failure or a limping engine never pretends.
  for (let seed = 1; seed < 2000; seed++) {
    assert.ok(!cryWolf(seed, bit.puff, 0, .3) && !cryWolf(seed, bit.limp, 0, .6) && !cryWolf(seed, bit.seize, bit.limp, .6))
  }
})

test('a false alarm shows a puff first and the whole failure afterwards', () => {
  const { of, drive } = play('falseAlarm', 5, { extra: bit.bonnetBlast })
  assert.equal(drive.failures, bit.bonnetBlast)
  assert.deepEqual(of('boom').map(({ age, args }) => [Math.round(age * 10) / 10, args[0]]), [[2.2, 1.4]])
  assert.ok(of('particle').some(({ age, args: [p] }) => age < .5 && p.r < .05))
  assert.ok(of('camera').some(({ age, args: [beat] }) => age < .1 && beat.push === 1.5))
})

test('the engine comes back down on the roof, and the car sags and recovers', () => {
  const { of } = play('returnToSender', 4)
  const engines = of('launch').filter(({ args }) => args[0].name === 'engine')
  assert.equal(engines.length, 1)
  assert.equal(of('carry').length, 1)
  assert.equal(of('release').length, 1)
  assert.ok(of('carry')[0].age > 1.8 && of('carry')[0].age < 2.5)
  for (const kmh of [0, 60, 140, 220]) for (const spark of [bit.bonnetBlast, bit.broadside, bit.seize, rareMask]) for (let seed = 1; seed <= 20; seed++) {
    const car = createDrive(course, undefined, seed)
    Object.assign(car, { speed: kmh / 3.6, forwardSpeed: kmh / 3.6, gear: kmh ? 5 : 1, comboPlan: comboBit.returnToSender })
    blowEngine(car, bit.engineEject | spark, .9)
    const lands = returnMoment(car.failures, car.failureSeed)
    let sag = 0
    for (let i = 0; i < 1200; i++) {
      stepDrive(course, car, coast, tickSeconds)
      if (Math.abs(car.failureAge - lands) < .02) sag = Math.min(sag, car.verticalSpeed)
      assert.ok([car.bodyY, car.pitch, car.roll, car.speed, ...car.point].every(Number.isFinite))
    }
    assert.ok(sag < -.8 || spark === rareMask, `${sag}`)
    assert.ok(!car.airborne && Math.abs(car.pitch) < .2 && Math.abs(car.roll) < .2)
  }
})

test('up to two touches vary a failure, all of them as often, and never where they would not show', () => {
  const seen = extras.map(() => 0), sizes = [0, 0, 0]
  for (let seed = 1; seed <= 6000; seed++) {
    const picked = extrasIn(pickExtras(0, Math.imul(seed, 2654435761) >>> 0))
    sizes[picked.length]++
    for (const { index } of picked) seen[index]++
  }
  assert.ok(sizes[2] > 3500 && sizes[0] < 500, `${sizes}`)
  assert.ok(Math.max(...seen) / Math.min(...seen) < 1.15, `${seen}`)
  for (const { hidden, bit: one } of extras) for (const outcome of catalogue) if (hidden & outcome.bit) {
    for (let seed = 1; seed <= 200; seed++) assert.equal(pickExtras(outcome.bit, seed) & one, 0)
  }
})

test('every touch shows something of its own, ends and leaves the drive alone', () => {
  const marks = { wisps: 'particle', colouredSmoke: 'particle', lastGasp: 'pop', dribble: 'oil', droppedParts: 'part', underSparks: 'scrape' }
  for (const { id, bit: one } of extras) {
    const { of, effects, drive } = play('falseAlarm', 16, { extra: bit.puff, extras: one })
    assert.equal(drive.extras, one)
    const mark = of(marks[id]).filter(({ age }) => age > 2.5)
    assert.ok(mark.length > (['lastGasp', 'droppedParts'].includes(id) ? 0 : 10), `${id}: ${mark.length}`)
    assert.equal(effects.running, 0, id)
  }
  const [plain, touched] = [extras[0].bit, extras[3].bit].map(plan => {
    const car = createDrive(course, undefined, 5)
    Object.assign(car, { speed: 40, forwardSpeed: 40, gear: 4, extraPlan: plan })
    blowEngine(car, bit.seize, .5)
    for (let i = 0; i < 480; i++) stepDrive(course, car, coast, tickSeconds)
    const { ground: _, extras: __, combos: ___, ...state } = car
    return JSON.stringify(state)
  })
  assert.equal(plain, touched)
})

test('every combo ends clean after a reset and stays inside the pools', () => {
  for (const { id } of combos) {
    const { effects, of } = play(id, 3)
    assert.ok(of('particle').length / 3 < 1100, `${id}: ${of('particle').length}`)
    effects.reset()
    assert.equal(effects.running, 0)
  }
})
