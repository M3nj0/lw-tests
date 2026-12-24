import assert from 'node:assert/strict'
import test from 'node:test'
import { createObstacles, crashTier, footprint, gapBetween, heightBand, kinds, stepLoose, tapSlide, tapSpeed, tiers, zoneAt, zones } from '../src/game/collision.ts'
import { harmBit } from '../src/game/damage-outcomes.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { Group, Mesh, MeshBasicMaterial, BoxGeometry, Vector3 } from 'three'
import { createRallyCar } from '../src/rally-car.ts'
import { createCrashEffects, impacts, scratchOf } from '../src/game/crash-effects.ts'
import { createDebris } from '../src/game/debris.ts'
import { createGroundScars } from '../src/game/ground-scars.ts'
import { approach, stageImpact, stageSpeeds } from '../src/game/dev/crash-stage.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const gas = { ...coast, throttle: true }
const radius = .15

// Every device that a crash can use, with a note of each call.
function stage() {
  const calls = { knock: [], thud: [], grate: [], bang: [], clang: [], boom: [], screech: [], puffs: [], chunks: [], spots: [], beats: [] }
  const note = name => (...args) => { calls[name].push(args) }
  return {
    calls,
    devices: {
      sound: Object.fromEntries(['knock', 'thud', 'grate', 'bang', 'clang', 'boom', 'screech'].map(name => [name, note(name)])),
      particles: { emit: note('puffs') }, debris: { throw: note('chunks') }, shadows: { cast: note('spots'), clear() {} }, camera: { direct: note('beats') }, random: () => .5,
    },
  }
}

function field(...points) {
  const obstacles = createObstacles()
  for (const at of points) obstacles.add({ kind: 'bollard', at, radius, base: 0, bottom: 0, top: .64 })
  return obstacles
}

function rolling(kmh, obstacles, seed = 1, slip = 0) {
  const car = createDrive(course, undefined, seed, obstacles)
  car.speed = car.forwardSpeed = kmh / 3.6
  car.sideslip = slip
  return car
}

function run(car, ticks, input = coast, each) {
  for (let i = 0; i < ticks; i++) {
    stepDrive(course, car, input, dt)
    each?.(i)
  }
  return car
}

// The gap between the car and a bollard, negative when they overlap.
function gap({ point: [x, z], heading }, [px, pz]) {
  const cos = Math.cos(heading), sin = Math.sin(heading)
  const ahead = (px - x) * cos + (pz - z) * sin, right = (pz - z) * cos - (px - x) * sin
  return Math.hypot(Math.max(0, Math.abs(ahead) - footprint.length), Math.max(0, Math.abs(right) - footprint.width)) - radius
}

const staged = (zone, kmh, seed = 1) => {
  const stage = stageImpact(zone, kmh, radius)
  const at = [stage.ahead, stage.right], obstacles = field(at)
  const car = rolling(stage.speed * 3.6, obstacles, seed, stage.sideslip)
  car.point = [0, 0]
  if (stage.reverse) car.forwardSpeed = -car.speed
  return { car, at, obstacles }
}

test('no speed, angle or offset lets a bollard slip through the car', () => {
  for (const kmh of [30, 90, 220]) for (const slip of [0, .3, -.8]) for (let i = 0; i < 40; i++) {
    const offset = -1.6 + i * .08
    const at = [5 + Math.sin(slip) * -offset + 1.1, Math.sin(slip) * 6 + offset]
    const obstacles = field(at)
    const car = rolling(kmh, obstacles, 1, slip)
    car.point = [0, 0]
    run(car, 60, coast, () => { if (obstacles.get(1) && !car.contacts.some(({ outcome }) => outcome > 2)) assert.ok(gap(car, at) > -.01, `${kmh} km/h, slip ${slip}, offset ${offset}: ${gap(car, at)}`) })
  }
})

test('a contact names the zone of the car, the height and the tier', () => {
  for (const zone of zones) for (const tier of tiers) {
    const { car } = staged(zone, stageSpeeds[tier])
    run(car, 60)
    const [contact] = car.contacts
    assert.equal(contact?.zone, zone, `${zone} ${tier}`)
    assert.equal(contact.tier, tier, `${zone} at ${contact.closing * 3.6}`)
    assert.equal(contact.band, 'bumper')
    assert.equal(contact.kind, 'bollard')
    assert.ok(Math.abs(Math.hypot(contact.normalAhead, contact.normalRight) - 1) < 1e-9)
    const { ahead, right } = contact
    assert.ok(Math.abs(Math.max(Math.abs(ahead) / footprint.length, Math.abs(right) / footprint.width) - 1) < 1e-9, 'on the outline')
  }
})

test('the tiers, zones and height bands change where the plan says', () => {
  const at = kmh => crashTier(kmh / 3.6)
  assert.deepEqual([0, tapSpeed - .1, tapSpeed + .1, 19.9, 20.1, 59.9, 60.1, 119.9, 120.1, 300].map(at),
    ['tap', 'tap', 'scrape', 'scrape', 'hit', 'hit', 'crash', 'crash', 'wreck', 'wreck'])
  // A fast brush scratches, however softly it presses.
  assert.deepEqual([tapSlide - 1, tapSlide + 1].map(kmh => crashTier(.2, kmh / 3.6)), ['tap', 'scrape'])
  assert.deepEqual([[2, 0], [2, .8], [2, -.8], [0, .9], [0, -.9], [-2, .8], [-2, -.8], [-2, 0]].map(([a, r]) => zoneAt(a, r)),
    ['front', 'front-right', 'front-left', 'right', 'left', 'rear-right', 'rear-left', 'rear'])
  assert.deepEqual([[0, .2], [0, .64], [0, 4], [.9, 1.1], [1.9, 2.4]].map(([a, b]) => heightBand(a, b)),
    ['under', 'bumper', 'bumper', 'body', 'above'])
})

test('what the car clears does not touch it', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [6, 0], radius, base: 0, bottom: 1.9, top: 2.4 })
  obstacles.add({ kind: 'bollard', at: [12, 0], radius, base: 0, bottom: 0, top: .1 })
  assert.equal(run(rolling(50, obstacles), 240).contactCount, 0)
  const jumping = rolling(50, field([6, 0]))
  jumping.bodyY += 1.5
  jumping.verticalSpeed = 3
  run(jumping, 60)
  assert.equal(jumping.contactCount, 0)
})

test('the car never gains speed from a contact and its numbers stay finite', () => {
  for (const zone of zones) for (const kmh of [3, 14, 32, 55, 90, 150, 220]) for (const input of [coast, gas]) {
    const { car } = staged(zone, kmh)
    let speed = car.speed, count = 0
    run(car, 360, input, () => {
      if (car.contactCount > count) assert.ok(car.speed <= speed + .1, `${zone} ${kmh}: ${speed} to ${car.speed}`)
      count = car.contactCount
      speed = car.speed
      for (const value of [...car.point, car.heading, car.speed, car.sideslip, car.yawRate, car.vx, car.vz, car.bodyY, car.pitch, car.roll]) assert.ok(Number.isFinite(value))
      assert.ok(Math.abs(car.sideslip) < Math.PI / 2, `${zone} ${kmh}: slip ${car.sideslip}`)
    })
  }
})

test('an off-centre hit turns the car towards the bollard', () => {
  for (const [zone, side] of [['front-left', -1], ['front-right', 1]]) {
    const { car } = staged(zone, 32)
    const before = car.heading
    run(car, 60)
    assert.ok((car.heading - before) * side > .1, `${zone}: ${car.heading - before}`)
  }
  const { car } = staged('front', 32)
  run(car, 60)
  assert.ok(Math.abs(car.heading) < .15)
})

test('a slow car stops at a bollard, and pushing on neither moves it nor makes the car tremble', () => {
  const at = [6, 0], obstacles = field(at)
  const car = rolling(12, obstacles)
  car.gear = 1
  run(car, 360, gas)
  const { point, heading } = car
  run(car, 240, gas, () => {
    assert.ok(gap(car, at) > -.001 && gap(car, at) < .02)
    assert.ok(Math.hypot(car.point[0] - point[0], car.point[1] - point[1]) < .01 && Math.abs(car.heading - heading) < .01)
    assert.ok(car.speed < .1)
  })
  assert.equal(car.contactCount, 2, 'the blow, and one lasting contact after the bounce')
})

test('the crash generator has its own state, and a seed repeats its crash', () => {
  const crash = seed => {
    const { car } = staged('front-right', 150, seed)
    run(car, 120, gas)
    return JSON.stringify([car.contacts, car.point, car.heading, car.speed, car.crashRng])
  }
  assert.equal(crash(7), crash(7))
  assert.notEqual(crash(7), crash(8))
  const { car } = staged('front', 150, 7)
  const { rng } = car
  run(car, 60)
  assert.equal(car.rng, rng, 'the engine failures keep their numbers')
  assert.equal(car.failures, 0)
})

test('a drive without obstacles, or far from them, stays the same', () => {
  const drive = obstacles => {
    const car = rolling(80, obstacles)
    car.gear = 3
    run(car, 240, { ...gas, steer: 1 })
    return [car.point, car.heading, car.speed, car.bodyY]
  }
  assert.deepEqual(drive(field([500, 500])), drive(undefined))
})

test('the grid returns the neighbourhood of a point and follows walls across cells', () => {
  const obstacles = createObstacles()
  const near = obstacles.add({ kind: 'bollard', at: [1, 1], radius, base: 0, bottom: 0, top: .64 })
  const wall = obstacles.add({ kind: 'bollard', at: [-20, 5], to: [40, 35], radius: .2, base: 0, bottom: 0, top: 2 })
  const ids = (x, z) => obstacles.near(x, z, 1, []).map(({ id }) => id).sort()
  assert.deepEqual(ids(1, 1), [near])
  assert.deepEqual(ids(10, 20), [wall])
  assert.deepEqual(ids(-15, 30), [])
  assert.deepEqual(ids(200, 200), [])
  obstacles.remove(near)
  assert.deepEqual(ids(1, 1), [])
  assert.equal(obstacles.size, 1)
})

test('a wall stops the flank along its whole length', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [-10, 2], to: [60, 2], radius: .13, base: 0, bottom: 0, top: .84 })
  const car = rolling(60, obstacles, 1, .2)
  car.point = [0, 0]
  run(car, 120, coast, () => assert.ok(car.point[1] < 2 - .13 - footprint.width + .3))
  assert.ok(car.contactCount >= 1 && car.contacts[0].incidence > .8)
  assert.ok(car.speed * 3.6 > 35, `a glancing wall lets the car go on: ${car.speed * 3.6}`)
})

test('each kind has fixed bits and an outcome for every speed', () => {
  for (const { outcomes } of Object.values(kinds)) {
    outcomes.forEach(({ index, bit }, i) => assert.ok(index === i && bit === 1 << i))
    for (let kmh = 0; kmh < 300; kmh++) assert.ok(outcomes.some(({ from, to, rare }) => !rare && kmh >= from && kmh < to))
  }
})

test('the lab finds the road 60 m before the bollards', () => {
  const legs = [{ lengthMeters: 200, sample: distance => ({ point: [distance, 0], direction: [1, 0] }) }]
  const { point } = approach(legs, [{ point: [150, 5] }, { point: [180, 5] }])
  assert.ok(150 - point[0] >= 60 && 150 - point[0] < 68)
})

const outcomes = Object.fromEntries(kinds.bollard.outcomes.map(({ id, bit }) => [id, bit]))
const hit = (zone, kmh, { seed = 1, plan = 0, ticks = 1200, input = coast } = {}) => {
  const { car, at, obstacles } = staged(zone, kmh, seed)
  car.crashPlan = plan
  let before = car.speed
  let loss
  run(car, ticks, input, () => {
    if (car.contactCount === 1 && loss === undefined) loss = 1 - car.speed / before
    before = car.speed
  })
  return { car, at, obstacles, loss }
}

test('a bollard holds below 20 km/h, leans up to 40 and comes out above', () => {
  for (const [kmh, expected] of [[14, 'hold'], [19, 'hold'], [22, 'lean'], [38, 'lean'], [44, 'tear'], [90, 'tear']]) {
    const { car } = hit('front', kmh)
    assert.equal(car.contacts[0].outcome, outcomes[expected], `${kmh} km/h`)
    assert.equal(car.leaning.length, expected === 'lean' ? 1 : 0)
    assert.equal(car.loose.length, expected === 'tear' ? 1 : 0)
  }
  const angle = kmh => hit('front', kmh).car.leaning[0].angle * 180 / Math.PI
  assert.ok(angle(21) >= 8 && angle(21) < angle(30) && angle(30) < angle(39) && angle(39) <= 25)
  const { car: { leaning: [{ heading }] } } = hit('front', 30)
  assert.ok(Math.abs(heading) < .1, 'it leans away from the car')
})

test('a leaning bollard still holds, and gives way sooner', () => {
  const { car, at } = hit('front', 30)
  assert.ok(gap(car, at) > 0)
  car.point = [at[0] - 2.6, at[1]]
  Object.assign(car, { heading: 0, sideslip: 0, yawRate: 0, speed: 31 / 3.6, forwardSpeed: 31 / 3.6 })
  run(car, 60)
  assert.equal(car.contacts.at(-1).outcome, outcomes.tear)
})

test('tearing one out costs 6 to 12% of the speed, and the car drives on', () => {
  for (const zone of ['front', 'front-left', 'front-right']) for (const kmh of [45, 60, 90, 120, 160, 220]) {
    const { loss, car } = hit(zone, kmh, { ticks: 60 })
    assert.ok(loss > .055 && loss < .125, `${zone} at ${kmh}: ${loss}`)
    assert.ok(car.speed > .8 * kmh / 3.6)
  }
  const { car } = hit('front-right', 90, { ticks: 60 })
  assert.ok(car.heading > .05, 'the kick turns the car')
})

test('a torn-out bollard frees its place, goes further the harder the blow, and stays where it stops', () => {
  let reach = 0
  for (const kmh of [44, 70, 110]) {
    const { car, at } = hit('front', kmh, { plan: outcomes.tear })
    const [body] = car.loose
    assert.ok(body.resting && body.bounces > 0 && Math.abs(body.y - body.radius) < 1e-9)
    const travel = Math.hypot(body.x - at[0], body.z - at[1])
    assert.ok(travel > reach + 5, `${kmh} km/h: ${travel}`)
    reach = travel
    const place = [body.x, body.z]
    // Its old place is empty.
    const count = car.contactCount
    Object.assign(car, { point: [at[0] - 6, at[1]], heading: 0, sideslip: 0, yawRate: 0, speed: 12, forwardSpeed: 12 })
    run(car, 60)
    assert.ok(car.point[0] > at[0] + 1 - 2)
    assert.equal(car.contactCount, count)
    assert.deepEqual([body.x, body.z], place)
  }
})

test('a loose bollard is lighter than a standing one and gets knocked along', () => {
  const { car } = hit('front', 60)
  const [body] = car.loose, from = [body.x, body.z], count = car.contactCount
  Object.assign(car, { point: [body.x - 5, body.z], heading: 0, sideslip: 0, yawRate: 0, speed: 8, forwardSpeed: 8 })
  run(car, 480)
  assert.ok(car.contactCount > count)
  assert.equal(car.contacts[count].kind, 'looseBollard')
  assert.ok(Math.hypot(body.x - from[0], body.z - from[1]) > 1.5)
  assert.ok(body.resting)
  assert.ok(car.speed > 4, 'it does not stop the car')
})

test('the rare flights come up about 1 time in 10 each, and only from 120 km/h', () => {
  const count = (kmh, id) => {
    let n = 0
    for (let seed = 1; seed <= 1000; seed++) if (hit('front', kmh, { seed, ticks: 40 }).car.contacts[0].outcome === outcomes[id]) n++
    return n
  }
  for (const id of ['launch', 'overhead']) {
    assert.equal(count(115, id), 0)
    const n = count(150, id)
    assert.ok(n > 70 && n < 130, `${id}: ${n}`)
  }
})

test('the rare flights come down in view of the camera at any speed', () => {
  for (const kmh of [125, 160, 220]) for (const input of [coast, gas]) for (const seed of [1, 2, 3, 4]) {
    for (const [id, near, far] of [['launch', 6.5, 17], ['overhead', -6.5, -3]]) {
      const { car } = staged('front', kmh, seed)
      car.gear = 4
      car.crashPlan = outcomes[id]
      let peak = 0
      for (let i = 0; i < 400 && !car.loose[0]?.bounces; i++) {
        stepDrive(course, car, input, dt)
        peak = Math.max(peak, car.loose[0]?.y ?? 0)
      }
      const [{ x, z }] = car.loose, cos = Math.cos(car.heading), sin = Math.sin(car.heading)
      const ahead = (x - car.point[0]) * cos + (z - car.point[1]) * sin, right = (z - car.point[1]) * cos - (x - car.point[0]) * sin
      assert.ok(ahead > near && ahead < far && Math.abs(right) < 5, `${id} at ${kmh}: ${ahead}, ${right}`)
      assert.ok(peak > (id === 'launch' ? 7 : 3.5))
      assert.equal(car.contactCount, 1, 'it clears the car on the way')
    }
  }
})

function shown(kmh, plan = 0, ticks = 1200) {
  const { car, at } = staged('front', kmh)
  car.crashPlan = plan
  const model = new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()))
  model.position.set(at[0], 0, at[1])
  let shadows = 0
  const scratches = []
  const scars = createGroundScars(() => 0)
  const { calls, devices } = stage()
  const effects = createCrashEffects({ ...devices, models: new Map([[1, model]]), scars, refreshShadows: () => shadows++,
    car: { scratch: mark => scratches.push(mark), polish: () => { scratches.length = 0 } } })
  run(car, ticks, coast, i => {
    effects.observe(car)
    if (i % 2) effects.render(car, 1 / 60, 1)
  })
  return { calls, car, at, model, scars, effects, scratches, shadows: () => shadows }
}

test('the model of a bollard leans, or flies and lies down where the simulation says, and goes home', () => {
  const tilt = model => model.quaternion.angleTo(new Group().quaternion)
  const lean = shown(32)
  assert.ok(Math.abs(tilt(lean.model) - lean.car.leaning[0].angle) < 1e-6)
  assert.deepEqual(lean.scars.counts, { hole: 0, crack: 1 })
  assert.ok(lean.model.position.x === lean.at[0] && lean.shadows() > 0)

  const torn = shown(70)
  const [body] = torn.car.loose
  assert.ok(body.resting)
  assert.ok(Math.abs(new Vector3(0, 1, 0).applyQuaternion(torn.model.quaternion).y) < .05, 'it lies on its side')
  assert.ok(Math.hypot(torn.model.position.x - body.x, torn.model.position.z - body.z) < .33)
  assert.ok(Math.abs(torn.model.position.y - body.radius) < .02)
  assert.ok(torn.model.children[0].castShadow)
  assert.deepEqual(torn.scars.counts, { hole: 1, crack: 0 })

  for (const { model, at, effects, scars, scratches } of [lean, torn]) {
    assert.equal(model.children.length, 2, 'the stone keeps some of the paint')
    assert.ok(scratches.length > 0)
    effects.reset()
    assert.deepEqual([model.position.toArray(), tilt(model)], [[at[0], 0, at[1]], 0])
    assert.deepEqual(scars.counts, { hole: 0, crack: 0 })
    assert.deepEqual([model.children.length, scratches.length], [1, 0])
  }
})

// The painted vertices whose colour a contact has changed, in car space.
function scratched(zone, kmh) {
  const { car: drive } = staged(zone, kmh)
  run(drive, 60)
  const [contact] = drive.contacts, car = createRallyCar(true)
  const meshes = car.group.children.filter(child => child.geometry)
  const clean = meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  car.scratch(scratchOf(contact, contact.ahead, contact.right, contact.ahead, contact.right, .035 * contact.sliding))
  const points = meshes.flatMap(({ geometry: { attributes: { color, position } }, position: home }, m) => {
    const list = []
    for (let i = 0; i < color.count; i++) if (color.getX(i) !== clean[m][3 * i]) list.push(new Vector3().fromBufferAttribute(position, i).add(home))
    return list
  })
  return { contact, points, car, meshes, clean }
}

test('every contact from a scrape up marks the car where it happened, more the harder it was', () => {
  for (const zone of zones) {
    let area = 0
    for (const tier of tiers.slice(1)) {
      const { contact: { ahead, right, normalAhead, normalRight, slideAhead, slideRight }, points } = scratched(zone, stageSpeeds[tier])
      assert.ok(points.length > 40, `${zone} ${tier}: ${points.length}`)
      assert.ok(points.length > area, `${zone} ${tier}`)
      area = points.length
      let past = 0, before = 0
      for (const { x, y, z } of points) {
        const dAhead = -z - ahead, dRight = x - right
        assert.ok(Math.abs(dAhead * normalAhead + dRight * normalRight) < .27 && y > .1 && y < .85, `${zone} ${tier}`)
        const along = dAhead * slideAhead + dRight * slideRight
        past = Math.max(past, along)
        before = Math.min(before, along)
      }
      assert.ok(past < 1.5 && before > -.4)
      if (tier === 'crash' && (zone === 'left' || zone === 'right')) assert.ok(past > -2 * before, 'the scratch runs the way the stone went')
    }
  }
})

test('soot and scratches keep each other, and only polish() removes a scratch', () => {
  const { car, meshes, clean } = scratched('front', 90)
  const colors = () => meshes.map(({ geometry }) => geometry.attributes.color.array.slice())
  const marked = colors()
  assert.notDeepEqual(marked, clean)
  car.setSoot('front')
  assert.notDeepEqual(colors(), marked)
  car.setSoot('none')
  assert.deepEqual(colors(), marked)
  car.polish()
  assert.deepEqual(colors(), clean)
})

test('the finer bodywork keeps the shape and the triangles stay bounded', () => {
  const [coarse, fine] = [false, true].map(detail => createRallyCar(detail).group.children.filter(child => child.geometry))
  coarse.forEach(({ geometry }, i) => {
    for (const one of [geometry, fine[i].geometry]) one.computeBoundingBox()
    assert.deepEqual(fine[i].geometry.boundingBox, geometry.boundingBox)
  })
  assert.ok(fine.reduce((sum, { geometry }) => sum + geometry.attributes.position.count / 3, 0) < 60000)
})

test('a stone that slides along the flank draws a line as long as the contact', () => {
  const obstacles = createObstacles()
  obstacles.add({ kind: 'bollard', at: [-10, 2], to: [60, 2], radius: .13, base: 0, bottom: 0, top: .84 })
  const car = rolling(60, obstacles, 1, .2), scratches = []
  car.point = [0, 0]
  const effects = createCrashEffects({ ...stage().devices, models: new Map(), scars: createGroundScars(() => 0), refreshShadows() {}, car: { scratch: mark => scratches.push(mark), polish() {} } })
  run(car, 120, coast, () => effects.observe(car))
  assert.ok(scratches.length >= car.contactCount)
})

test('every tier sounds, shakes the camera and raises dust, each more than the last', () => {
  let last = 0
  for (const tier of tiers) {
    const { calls } = shown(stageSpeeds[tier], 0, 60)
    assert.ok(calls.knock.length && calls.puffs.length, tier)
    assert.equal(calls.grate.length > 0, tier !== 'tap')
    const [beat, scale] = calls.beats[0]
    assert.ok(beat.shake * scale > last, tier)
    last = beat.shake * scale
    assert.equal(Boolean(beat.push && beat.roll), tier === 'crash' || tier === 'wreck')
    assert.equal(calls.bang.length > 0, tier !== 'scrape' && tier !== 'tap')
  }
})

test('what flies is stone and soil, and a landing thuds', () => {
  const { calls, car } = shown(90)
  assert.deepEqual([...new Set(calls.chunks.map(([{ part }]) => part))].sort(), ['clod', 'graniteChip', 'pavingShard'])
  assert.ok(car.loose[0].bounces > 0)
  assert.ok(calls.thud.length > 1, 'the blow and at least one landing')
})

test('only the two rare flights lift the eye', () => {
  const looks = plan => shown(150, plan, 60).calls.beats.filter(([beat]) => beat.look).length
  assert.deepEqual([4, 8, 16].map(looks), [0, 1, 1])
})

test('bodywork stops grating when the car leaves the stone, or when the drive stops ticking', () => {
  const { calls, devices } = stage()
  const { car } = staged('right', 32)
  const effects = createCrashEffects({ ...devices, models: new Map(), scars: createGroundScars(() => 0), refreshShadows() {}, car: { scratch() {}, polish() {} } })
  run(car, 120, coast, () => {
    effects.observe(car)
    if (car.contactCount) effects.render(car, 1 / 120, 1)
  })
  car.touchAge = 0
  car.contacts.at(-1).sliding = 10
  effects.observe(car)
  effects.render(car, 1 / 60, 1)
  assert.ok(calls.grate.at(-1)[0] > 0)
  for (let i = 0; i < 4; i++) effects.render(car, 1 / 60, 1)
  assert.equal(calls.grate.at(-1)[0], 0)
})

test('stone falls without striking sparks', () => {
  const heard = part => {
    const debris = createDebris(() => 0, 1)
    let bounces = 0
    debris.throw({ x: 0, y: 3, z: 0, vx: 0, vy: 0, vz: 0, part, spin: 4, life: 5 })
    for (let i = 0; i < 120; i++) debris.update(1 / 60, () => { bounces++ })
    debris.dispose?.()
    return bounces
  }
  assert.ok(heard('piston') > 0)
  assert.deepEqual(['graniteChip', 'pavingShard', 'clod'].map(heard), [0, 0, 0])
})

test('a tap knocks and rocks the car, and marks neither the car nor the stone', () => {
  const { calls, car, model, scratches } = shown(stageSpeeds.tap, 0, 240)
  assert.deepEqual(car.contacts.map(({ tier }) => tier), car.contacts.map(() => 'tap'))
  assert.ok(car.contactCount >= 1 && car.speed < .3)
  assert.equal(scratches.length, 0)
  assert.equal(model.children.length, 1)
  assert.ok(calls.knock.length > 0 && calls.puffs.length <= 6)
  assert.equal(calls.chunks.length + calls.grate.length + calls.bang.length + calls.boom.length, 0)
})

test('a tap that turns into something harder starts a contact of its own', () => {
  const { car } = staged('front', stageSpeeds.tap)
  run(car, 60)
  assert.equal(car.contacts.at(-1).tier, 'tap')
  const count = car.contactCount
  car.touchAge = 0
  car.speed = car.forwardSpeed = 12 / 3.6
  run(car, 30)
  assert.equal(car.contacts[count]?.tier, 'scrape')
})

// An obstacle that comes out of the ground throws the car up. Without that, the body only rocks on its springs.
function rooted(check) {
  const { lift } = kinds.bollard
  kinds.bollard.lift = 0
  try { check() } finally { kinds.bollard.lift = lift }
}

// How the body moves on level ground after a staged impact, in degrees from the moment of the contact.
function rocking(zone, kmh) {
  const { car } = staged(zone, kmh), pitch = [], roll = []
  let lifted = 0
  // This is about the springs. A broken wheel would leave the car leaning.
  car.harm.plan = harmBit.lensCracked
  run(car, 420, coast, () => {
    // The car may catch up with the stone and run into it again.
    if (!car.contactCount || car.contacts.some(({ kind }) => kind === 'looseBollard')) return
    pitch.push(car.pitch * 180 / Math.PI)
    roll.push(car.roll * 180 / Math.PI)
    lifted += car.wheels.filter(({ contact }) => !contact).length
  })
  return { pitch, roll, lifted }
}
const peak = values => values.reduce((most, value) => Math.abs(value) > Math.abs(most) ? value : most, 0)

test('the body dives into a blow, or lifts the side that took it, more the harder it was', () => rooted(() => {
  // Nose down is a negative pitch. The right side up is a positive roll.
  for (const [zone, angle, sign] of [['front', 'pitch', -1], ['rear', 'pitch', 1], ['right', 'roll', 1], ['left', 'roll', -1]]) {
    let last = 0
    for (const [kmh, low, high] of [[4, .15, .8], [14, .8, 2], [32, 2, 4], [90, 5, 9], [150, 6, 10], [220, 6, 10]]) {
      const values = rocking(zone, kmh)[angle], first = sign * peak(values.slice(0, 40))
      assert.ok(first > low && first < high, `${zone} ${kmh}: ${first}`)
      assert.ok(first > last)
      last = first
    }
  }
  assert.ok(rocking('front', 150).lifted > 0, 'the rear wheels leave the ground')
}))

test('the body swings back once or twice and comes to rest', () => rooted(() => {
  for (const zone of zones) for (const kmh of [4, 14, 32, 55, 90, 150, 220]) {
    const { pitch, roll } = rocking(zone, kmh)
    for (const values of [pitch, roll]) {
      assert.ok(Math.abs(peak(values)) < 10, `${zone} ${kmh}: ${peak(values)}`)
      let swings = 0, side = 0
      for (const value of values) if (Math.abs(value) > .5 && Math.sign(value) !== side) {
        side = Math.sign(value)
        swings++
      }
      assert.ok(swings <= 3, `${zone} ${kmh}: ${swings} swings`)
      assert.ok(Math.abs(peak(values.slice(200))) < 1, `${zone} ${kmh}: ${peak(values.slice(200))} after 1.7 s`)
    }
  }
}))

test('a loose bollard cannot pass through the obstacles that still stand', () => {
  let knocked = 0
  for (const kmh of [44, 70, 110, 220]) for (let i = 0; i < 24; i++) {
    const { car, at, obstacles } = staged('front', kmh, i + 1)
    // A row across its way.
    const wall = []
    for (let j = -5; j <= 5; j++) wall.push([at[0] + 4, at[1] + j * .7])
    for (const point of wall) obstacles.add({ kind: 'bollard', at: point, radius, base: 0, bottom: 0, top: 40 })
    car.crashPlan = outcomes.tear
    run(car, 90, coast, () => {
      const [body] = car.loose
      if (!body) return
      for (const value of [body.x, body.y, body.z, body.vx, body.vz]) assert.ok(Number.isFinite(value))
      assert.ok(body.x < at[0] + 4 + .2, `${kmh} km/h, seed ${i + 1}: ${body.x - at[0]}`)
    })
    knocked += car.loose[0].knocks > 0
  }
  assert.ok(knocked > 60, `${knocked}`)
})

test('a loose bollard that rolls into another one pushes it on, and both come to rest', () => {
  const { car } = hit('front', 60, { plan: outcomes.tear })
  const [still] = car.loose
  const from = [still.x, still.z]
  const mover = { ...still, id: 99, x: still.x - 2, z: still.z, vx: 6, vz: .1, rolling: true, resting: false }
  car.loose.push(mover)
  Object.assign(car, { point: [-500, 0], speed: 0, forwardSpeed: 0, vx: 0, vz: 0 })
  for (let i = 0; i < 600; i++) {
    stepLoose(car, dt)
    assert.ok(gapBetween(mover, still, {}).gap > -.05)
  }
  assert.ok(mover.knocks > 0 && Math.hypot(still.x - from[0], still.z - from[1]) > .3)
  assert.ok(mover.resting && still.resting)
})

test('two shapes know the gap between them, also when they cross', () => {
  const line = (ax, az, bx, bz, r) => ({ ax, az, bx, bz, radius: r })
  const near = (a, b, gap, x, z) => {
    const found = gapBetween(a, b, {})
    for (const [value, wanted] of [[found.gap, gap], [found.x, x], [found.z, z]]) assert.ok(Math.abs(value - wanted) < 1e-9, `${value}, not ${wanted}`)
  }
  near(line(0, 0, 0, 0, .1), line(3, 0, 3, 0, .2), 2.7, -1, 0)
  near(line(0, 1, 4, 1, .1), line(2, -3, 2, 0, .2), .7, 0, 1)
  near(line(-1, .2, 1, .2, .1), line(0, -1, 0, 1, .1), -.2, 0, 1)
})

test('a bollard that comes out gets the show of a crash, and a loose one drags a shadow along', () => {
  const slow = shown(48, outcomes.tear), held = shown(32)
  assert.equal(slow.car.contacts[0].tier, 'hit')
  assert.deepEqual(slow.calls.bang[0], [impacts.crash.bang])
  assert.ok(slow.calls.beats[0][0].roll)
  assert.deepEqual(held.calls.bang[0], [impacts.hit.bang])
  assert.equal(held.calls.spots.length, 0)
  assert.ok(slow.calls.spots.length > 20)
  assert.ok(slow.car.loose[0].resting && slow.calls.spots.length < 590, 'the shadow map takes over where it stops')
})

test('a scrape on the nose throws sparks out past both flanks', () => {
  const sparks = shown(stageSpeeds.scrape, 0, 60).calls.puffs.map(([spark]) => spark).filter(({ glow }) => glow)
  assert.ok(sparks.some(({ vz }) => vz > 2) && sparks.some(({ vz }) => vz < -2))
})
