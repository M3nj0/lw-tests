import assert from 'node:assert/strict'
import test from 'node:test'
import { createParticles } from '../src/game/particles.ts'
import { Box3, Matrix4, Scene, Vector3 } from 'three'
import { enginePartShapes, looseParts } from '../src/game/engine-parts.ts'
import { createFireballs } from '../src/game/fireball.ts'
import { createFlash } from '../src/game/flash.ts'
import { createGroundDecals } from '../src/game/ground-decals.ts'
import { createProps } from '../src/game/props.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
import { createDebris } from '../src/game/debris.ts'
import { createGroundRibbon, createOilTrail } from '../src/game/ground-ribbon.ts'
import { createExhaust, exhaustLevels } from '../src/game/exhaust.ts'

const tick = 1 / 120
const backward = { x: -1, y: 0, z: 0 }
const outlets = [{ x: 0, y: .2, z: -.42 }, { x: 0, y: .2, z: .42 }]
const idle = { rpm: 900, throttle: 0, limiterCut: false, engineFailed: false, damage: 0, shudder: 0, gear: 0, speed: 0 }
const half = () => .5

function rig(random = half) {
  const particles = [], pops = []
  const exhaust = createExhaust({ emit: particle => particles.push({ ...particle }) }, { pop: strength => pops.push(strength) }, random)
  return {
    particles, pops, exhaust,
    run(frame, seconds) {
      for (let i = 0; i < Math.round(seconds * 120); i++) exhaust.observe({ ...idle, ...frame }, tick)
    },
    emit(seconds = 1 / 60, at = outlets, reduced = false) {
      const before = particles.length
      exhaust.emit(at, backward, 0, 0, seconds, reduced)
      return particles.slice(before)
    },
  }
}

const smoke = list => list.filter(p => !p.glow && p.life >= 1.6)
const flames = list => list.filter(p => p.glow && p.shape === 0)
const glows = list => list.filter(p => p.glow && p.shape === 2)
const left = list => list.filter(p => p.z < 0)

test('the particle pool overwrites its oldest entries, expires and resets', () => {
  const particles = createParticles(8)
  const { mesh } = particles
  const { geometry, material } = mesh
  const birth = i => geometry.getAttribute('a0').getW(i)
  const particle = { x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, life: .5, size: .1, grow: .2, r: 1, g: 1, b: 1, alpha: 1 }
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 20; i++) particles.emit(particle)
  assert.equal(mesh.visible, true)
  assert.equal(geometry.instanceCount, 8)
  assert.deepEqual(particles.stats(), { capacity: 8, live: 8, emitted: 20 })
  assert.equal(geometry.getAttribute('a0').data.updateRanges.length, 1)
  particles.advance(.4)
  particles.emit({ ...particle, age: .25 })
  assert.ok(Math.abs(birth(20 % 8) - .15) < 1e-6)
  particles.advance(.2)
  assert.equal(particles.stats().live, 1)
  particles.advance(1)
  assert.equal(particles.stats().live, 0)
  particles.clear()
  assert.equal(mesh.visible, false)
  assert.equal(geometry.instanceCount, 0)
  assert.deepEqual(particles.stats(), { capacity: 8, live: 0, emitted: 0 })
  particles.emit(particle)
  assert.equal(birth(0), 0)
  const disposed = []
  for (const resource of [geometry, material]) resource.addEventListener('dispose', () => disposed.push(resource))
  particles.dispose()
  assert.equal(disposed.length, 2)
})

test('the pool uploads only the instances born since the last draw until the cursor wraps', () => {
  const particles = createParticles(8)
  const { data } = particles.mesh.geometry.getAttribute('a0')
  const particle = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: 1, grow: 1, r: 1, g: 1, b: 1, alpha: 1 }
  for (let i = 0; i < 5; i++) particles.emit(particle)
  data.clearUpdateRanges()
  particles.emit(particle)
  particles.emit(particle)
  assert.deepEqual(data.updateRanges, [{ start: 5 * 20, count: 2 * 20 }])
  particles.emit(particle)
  particles.emit(particle)
  assert.deepEqual(data.updateRanges, [{ start: 0, count: 8 * 20 }])
})

const chunk = { x: 0, y: 14, z: 0, vx: 1, vy: 0, vz: 0, part: 'piston' }

function placeOf(debris) {
  return new Vector3().setFromMatrixPosition(debris.mesh.getMatrixAt(0, new Matrix4()))
}

function partSizes() {
  return Object.fromEntries(enginePartShapes().map(([name, geometry]) => {
    geometry.computeBoundingBox()
    const size = geometry.boundingBox.getSize(new Vector3())
    return [name, { rest: -geometry.boundingBox.min.y, longest: Math.max(...size.toArray()), triangles: geometry.attributes.position.count / 3 }]
  }))
}

test('the loose parts are light models of recognisable size, with the big ones first', () => {
  const sizes = partSizes()
  assert.ok(Object.values(sizes).every(({ longest, triangles }) => longest > .15 && longest < .7 && triangles < 700))
  const mild = looseParts.slice(0, 10)
  for (const part of ['piston', 'rod', 'carburettor', 'airFilter']) assert.ok(mild.includes(part))
  assert.equal(looseParts.length, 24)
  assert.equal(looseParts.filter(part => part === 'piston').length, 4)
  assert.ok(looseParts.every(part => sizes[part]))
})

test('debris bounces on a slope and comes to rest on it', () => {
  const ground = (x, z) => 12 + .03 * x + .08 * z
  const debris = createDebris(ground, 1)
  const bounces = []
  debris.throw(chunk)
  const { rest } = partSizes().piston
  for (let i = 0; i < 60 * 5; i++) {
    debris.update(1 / 60, (x, y, z, speed) => bounces.push(speed))
    const { x, y, z } = placeOf(debris)
    assert.ok(y >= ground(x, z) + rest - 1e-4)
  }
  assert.ok(bounces.length >= 1 && bounces[0] > 5)
  const { x, y, z } = placeOf(debris)
  assert.ok(Math.abs(y - ground(x, z) - rest) < .01)
  const { elements } = debris.mesh.getMatrixAt(0, new Matrix4())
  assert.ok(elements[5] > .99, 'it lies flat')
})

test('debris keeps its last floor when the ground is missing', () => {
  for (const hole of [NaN, -50]) {
    let samples = 0
    const debris = createDebris(() => samples++ ? hole : 12, 1)
    debris.throw(chunk)
    for (let i = 0; i < 120; i++) debris.update(1 / 60)
    assert.ok(Math.abs(placeOf(debris).y - 12 - partSizes().piston.rest) < .01)
  }
})

test('debris at rest stops asking for the ground until it is thrown again', () => {
  let samples = 0
  const debris = createDebris(() => { samples++; return 0 }, 1)
  debris.throw(chunk)
  for (let i = 0; i < 360; i++) debris.update(1 / 60)
  const settled = samples
  for (let i = 0; i < 30; i++) debris.update(1 / 60)
  assert.equal(samples, settled)
  debris.throw(chunk)
  debris.update(1 / 60)
  assert.ok(samples > settled + 1)
  debris.dispose()
})

test('the debris pool stays bounded, frees worn pieces and resets', () => {
  const debris = createDebris(() => 0, 4)
  const { mesh } = debris
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 10; i++) debris.throw({ ...chunk, life: 2 })
  assert.deepEqual(debris.stats(), { capacity: 4, live: 4 })
  assert.equal(mesh.visible, true)
  debris.update(1)
  debris.update(1.1)
  assert.equal(debris.stats().live, 0)
  assert.equal(mesh.visible, false)
  debris.throw(chunk)
  debris.clear()
  assert.deepEqual(debris.stats(), { capacity: 4, live: 0 })
  assert.equal(mesh.visible, false)
  const disposed = []
  for (const resource of [mesh.geometry, mesh.material]) resource.addEventListener('dispose', () => disposed.push(resource))
  debris.dispose()
  assert.equal(disposed.length, 2)
})

test('a ground ribbon joins cross-sections, breaks when lifted and stays bounded', () => {
  const ribbon = createGroundRibbon({ capacity: 8, lifetime: 2, fade: 1, fragment: 'gl_FragColor = vec4(1.0);' })
  const { mesh: { geometry }, mesh } = ribbon
  const ground = (x, z) => 12 + .03 * x + .08 * z
  let x = 0
  function lay(step = .5) {
    x += step
    ribbon.lay(0, x, ground(x, -.2) + .014, -.2, x, ground(x, .2) + .014, .2, 1)
    return geometry.drawRange.count / 6
  }
  assert.equal(mesh.visible, false)
  assert.equal(lay(), 0)
  assert.equal(lay(), 1)
  assert.equal(lay(.05), 1)
  assert.equal(lay(), 2)
  const { position } = geometry.attributes
  for (let i = 0; i < 8; i++) {
    const clearance = position.getY(i) - ground(position.getX(i), position.getZ(i))
    assert.ok(clearance > 0 && clearance < .025)
  }
  ribbon.lift(0)
  assert.equal(lay(), 2)
  assert.equal(lay(), 3)
  assert.equal(lay(3), 3)
  for (let i = 0; i < 20; i++) lay()
  assert.equal(geometry.drawRange.count / 6, 8)
  assert.equal(position.data.updateRanges.length, 1)
  ribbon.advance(2.1)
  assert.equal(mesh.visible, false)
  assert.equal(lay(), 0)
  assert.equal(lay(), 1)
  ribbon.clear()
  assert.equal(lay(), 0)
  const disposed = []
  for (const resource of [geometry, mesh.material]) resource.addEventListener('dispose', () => disposed.push(resource))
  ribbon.dispose()
  assert.equal(disposed.length, 2)
  createOilTrail().dispose()
})

test('fireballs reuse the oldest one, move and burn out', () => {
  const fireballs = createFireballs(3), { group } = fireballs
  const burning = () => group.children.filter(mesh => mesh.visible).length
  assert.equal(burning(), 0)
  for (let i = 0; i < 4; i++) {
    fireballs.ignite({ x: i, y: 1, z: 0, radius: 2, life: 1, vx: 10 })
    fireballs.advance(.1)
  }
  assert.equal(burning(), 3)
  const [first] = group.children
  assert.ok(first.position.x > 3.8 && first.position.y > 1.1)
  fireballs.advance(1)
  assert.equal(burning(), 0)
  fireballs.ignite({ x: 0, y: 1, z: 0, radius: 2 })
  fireballs.clear()
  assert.equal(burning(), 0)
  fireballs.dispose()
})

test('ground decals stay bounded, skip missing ground and keep a scorch mark', () => {
  let height = 0
  const decals = createGroundDecals(() => height, 4), { mesh } = decals
  assert.equal(mesh.visible, false)
  for (const hole of [NaN, -50]) {
    height = hole
    decals.stamp('scorch', 0, 0, 3, 600)
    assert.equal(mesh.visible, false)
  }
  height = 2
  decals.stamp('ring', 0, 0, 9, .35)
  decals.advance(1)
  assert.equal(mesh.visible, false)
  for (let i = 0; i < 6; i++) decals.stamp('scorch', i, 0, 3, 600)
  assert.equal(mesh.geometry.instanceCount, 4)
  decals.advance(100)
  assert.equal(mesh.visible, true)
  decals.clear()
  assert.equal(mesh.visible, false)
  decals.dispose()
})

test('the flash is short, never repeats within a second and respects reduced motion', () => {
  const flash = createFlash(), { mesh } = flash
  const { opacity } = mesh.material.uniforms
  flash.flash(1)
  assert.equal(mesh.visible, true)
  assert.equal(opacity.value, .35)
  flash.advance(.19, false)
  assert.equal(mesh.visible, false)
  flash.flash(1)
  flash.advance(.01, false)
  assert.equal(mesh.visible, false)
  flash.advance(1, false)
  flash.flash(1)
  flash.advance(.01, true)
  assert.equal(mesh.visible, false)
  assert.equal(mesh.renderOrder, 1000)
  assert.equal(mesh.material.depthTest, false)
  flash.dispose()
})

test('a guided bonnet lands behind a braking car, lies flat and goes back to its place', () => {
  const scene = new Scene(), car = createDrivingCar(() => 0, () => 0), props = createProps(() => 0)
  const order = car.group.children.map(({ name }) => name)
  scene.add(car.group)
  const carrier = { x: 0, z: 0, heading: 0, vx: 40, vz: 0 }
  car.group.rotation.y = -Math.PI / 2
  car.group.updateMatrixWorld(true)
  const bonnet = car.detach('bonnet')
  props.launch(bonnet, scene, { vy: 9, spin: [7, 1, 2], radius: .4, guide: { back: 5, side: 1.5, carrier: () => carrier } })
  assert.equal(bonnet.parent, scene)
  const hits = []
  const centre = () => new Box3().setFromObject(bonnet, true).getCenter(new Vector3())
  for (let i = 0; i < 60 * 6; i++) {
    carrier.vx = Math.max(0, carrier.vx - .2)
    carrier.x += carrier.vx / 60
    props.update(1 / 60, (x, y, z, speed, heavy) => hits.push({ x: x - carrier.x, z, speed, heavy }))
  }
  assert.ok(hits.length >= 2 && hits.every(({ heavy }) => heavy))
  assert.ok(Math.abs(hits[0].x + 5) < 1 && Math.abs(hits[0].z - 1.5) < 1, `${hits[0].x} ${hits[0].z}`)
  assert.equal(props.flying, 0)
  assert.ok(centre().y < .1 && centre().y > 0)
  const { min, max } = new Box3().setFromObject(bonnet, true)
  assert.ok(max.y - min.y < .12)
  props.clear()
  car.restore()
  assert.deepEqual(car.group.children.map(({ name }) => name), order)
  assert.ok(bonnet.position.distanceTo(new Vector3(0, .905, -1.13)) < 1e-9 && bonnet.quaternion.w > .999999)
  car.dispose()
})

test('smoke follows idling, lugging and damage and stops with the engine', () => {
  const levels = frame => exhaustLevels({ ...idle, ...frame })
  assert.equal(levels({ rpm: 4000, speed: 100 / 3.6, throttle: 1, gear: 3 }).rate, 0)
  assert.ok(levels({}).rate > 0)
  assert.equal(levels({ engineFailed: true, damage: 1 }).rate, 0)
  const cruising = { rpm: 4000, speed: 30, gear: 3 }
  const worn = levels({ ...cruising, damage: .4 }), broken = levels({ ...cruising, damage: .9 })
  assert.ok(broken.rate > worn.rate && worn.rate > 0)
  assert.ok(broken.alpha > worn.alpha && worn.blue > 0)
  const standing = levels({ rpm: 900, damage: .9 })
  assert.ok(standing.rate > 0 && standing.rate < broken.rate / 2 && standing.alpha < broken.alpha / 2)
  const lugging = levels({ rpm: 1300, speed: 8, throttle: 1, shudder: -.7 })
  assert.ok(lugging.rate > 10 && lugging.shade < .2)
})

test('missing drive values never reach the smoke as NaN', () => {
  const { rpm, throttle, limiterCut, engineFailed, gear, speed } = idle
  const levels = exhaustLevels({ rpm, throttle, limiterCut, engineFailed, gear, speed })
  assert.ok(Object.values(levels).every(Number.isFinite))
})

test('smoke debt survives between frames and a long frame stays capped', () => {
  const steady = rig()
  steady.run({}, 1)
  for (let i = 0; i < 60; i++) steady.emit()
  const count = left(smoke(steady.particles)).length
  assert.ok(count >= 4 && count <= 6)
  assert.equal(smoke(steady.particles).length, 2 * count)
  const stalled = rig()
  stalled.run({ damage: .99, rpm: 3000 }, 3)
  assert.equal(left(smoke(stalled.emit(.5))).length, 12)
})

test('opening the throttle at low revs puffs once from both pipes', () => {
  const { run, emit } = rig()
  run({ rpm: 3000, speed: 20, gear: 2 }, .1)
  run({ rpm: 3000, speed: 20, gear: 2, throttle: 1 }, .1)
  assert.equal(smoke(emit()).length, 10)
  assert.equal(smoke(emit()).length, 0)
})

test('smoke fills the gap between two frames with matching ages', () => {
  let u = 0
  const { run, emit } = rig(() => (u = (u + .37) % 1))
  emit()
  run({ damage: .99, rpm: 3000, speed: 30 }, .3)
  const moved = outlets.map(outlet => ({ ...outlet, x: 1 }))
  const trail = left(smoke(emit(.1, moved)))
  assert.ok(trail.length > 5)
  assert.ok(Math.max(...trail.map(p => p.x)) - Math.min(...trail.map(p => p.x)) > .5)
  for (const p of trail) assert.ok(Math.abs(p.age - (1 - p.x) * .1) < 1e-9)
  run({ damage: .99, rpm: 3000, speed: 30 }, .3)
  const teleported = outlets.map(outlet => ({ ...outlet, x: 40 }))
  assert.ok(smoke(emit(.1, teleported)).every(p => p.x === 40))
})

test('the rev limiter bangs repeatedly and alternates between the pipes', () => {
  for (const u of [0, .5, .999]) {
    const { run, pops } = rig(() => u)
    run({ rpm: 7700, throttle: 1, limiterCut: true, gear: 2, speed: 25 }, 2)
    assert.ok(pops.length >= 10 && pops.length <= 19, `${pops.length} pops`)
  }
  const { run, emit } = rig()
  const sides = []
  for (let i = 0; i < 30; i++) {
    run({ rpm: 7700, throttle: 1, limiterCut: true, gear: 2 }, 1 / 60)
    const fired = flames(emit())
    if (fired.length) sides.push(Math.sign(fired[0].z))
    assert.equal(new Set(fired.map(p => p.z)).size, fired.length ? 1 : 0)
  }
  assert.ok(sides.length >= 3)
  for (let i = 1; i < sides.length; i++) assert.equal(sides[i], -sides[i - 1])
})

test('a forced over-rev fires faster and harder than the limiter', () => {
  const { run, pops } = rig()
  run({ rpm: 9500, gear: 1, speed: 40 }, 2)
  assert.ok(pops.length > 20)
  assert.ok(pops.every(strength => strength >= .8))
})

test('lifting off at high revs crackles, while a low-rev lift and a shift stay quiet', () => {
  for (const u of [0, .5, .999]) {
    const { run, pops } = rig(() => u)
    run({ rpm: 7000, throttle: 1, gear: 3 }, .1)
    run({ rpm: 7000, gear: 3 }, .71)
    const count = pops.length
    assert.ok(count >= 2 && count <= 5)
    run({ rpm: 7000, gear: 3 }, 1)
    assert.equal(pops.length, count)
  }
  const low = rig()
  low.run({ rpm: 3000, throttle: 1, gear: 3 }, .1)
  low.run({ rpm: 3000, gear: 3 }, 1)
  assert.equal(low.pops.length, 0)
  // Engaging a gear closes the throttle for a moment. The driver has not lifted.
  const shift = rig()
  shift.run({ rpm: 6000, throttle: 1, gear: 2 }, .1)
  shift.run({ rpm: 6000, gear: 3 }, .06)
  shift.run({ rpm: 4500, throttle: 1, gear: 3 }, 1)
  assert.equal(shift.pops.length, 0)
})

test('a hard upshift fires both pipes once', () => {
  const { run, emit, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 2 }, .1)
  run({ rpm: 7000, throttle: 1, gear: 3 }, .2)
  assert.deepEqual(pops, [.8])
  assert.equal(new Set(flames(emit()).map(p => p.z)).size, 2)
  const gentle = rig()
  gentle.run({ rpm: 5000, throttle: 1, gear: 2 }, .1)
  gentle.run({ rpm: 5000, throttle: 1, gear: 3 }, .2)
  assert.equal(gentle.pops.length, 0)
})

test('a badly damaged engine misfires under throttle only', () => {
  const { run, pops } = rig(() => 0)
  run({ rpm: 3000, damage: .8, gear: 3 }, .5)
  assert.equal(pops.length, 0)
  run({ rpm: 3000, damage: .8, gear: 3, throttle: 1 }, .1)
  assert.ok(pops.length > 0)
})

test('a lost cylinder smokes from one pipe, two lost cylinders from both, with pops under throttle', () => {
  const cruising = { rpm: 3000, speed: 20, gear: 3 }
  const rate = (cylinders, pipe) => exhaustLevels({ ...idle, ...cruising, cylinders }, pipe).misfire
  assert.deepEqual([rate(4, 0), rate(4, 1), rate(3, 1)], [0, 0, 0])
  assert.ok(rate(3, 0) > 0)
  assert.ok(rate(2, 0) > rate(3, 0) && rate(2, 1) === rate(2, 0))
  for (const [cylinders, sides] of [[3, 1], [2, 2]]) {
    const { run, emit } = rig()
    let born = []
    for (let i = 0; i < 120; i++) {
      run({ ...cruising, cylinders }, 1 / 60)
      born = born.concat(smoke(emit()))
    }
    assert.ok(born.length >= 16 * sides)
    assert.equal(new Set(born.map(p => Math.sign(p.z))).size, sides)
  }
  const { run, pops } = rig(() => .01)
  run({ ...cruising, cylinders: 2 }, 1)
  assert.equal(pops.length, 0)
  run({ ...cruising, cylinders: 2, throttle: 1 }, 1)
  assert.ok(pops.length > 0)
})

test('a dead engine drops its smoke and every pending pop', () => {
  const { run, emit, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 3, damage: .9 }, .1)
  run({ rpm: 7000, gear: 3, damage: .9 }, tick)
  const before = pops.length
  run({ rpm: 6000, gear: 3, damage: 1, engineFailed: true, limiterCut: true }, 2)
  assert.equal(pops.length, before)
  assert.equal(emit().length, 0)
})

test('reset forgets pending pops, smoke and the last throttle', () => {
  const { run, emit, exhaust, pops } = rig()
  run({ rpm: 7000, throttle: 1, gear: 3, damage: .9 }, .2)
  exhaust.reset()
  run({ rpm: 7000, gear: 3 }, 1)
  assert.equal(pops.length, 0)
  assert.equal(emit().length, 0)
})

test('backfire flashes stay under three per second and respect reduced motion', () => {
  for (const reduced of [false, true]) {
    const { run, emit } = rig()
    let flashes = 0, flameCount = 0
    for (let i = 0; i < 60; i++) {
      run({ rpm: 9500, gear: 1 }, 1 / 60)
      const born = emit(1 / 60, outlets, reduced)
      flashes += glows(born).length
      flameCount += flames(born).length
    }
    assert.ok(flameCount > 50)
    if (reduced) assert.equal(flashes, 0)
    else assert.ok(flashes >= 1 && flashes <= 3)
  }
})

test('no engine state exceeds the particle budget of one frame', () => {
  const { run, emit } = rig(() => .999)
  for (const seconds of [.01, .5, 3]) {
    run({ rpm: 9500, throttle: 1, damage: .99, limiterCut: true, shudder: 1, gear: 1 }, seconds)
    run({ rpm: 9500, damage: .99, gear: 2 }, seconds)
    const born = emit(seconds)
    assert.ok(born.length > 0 && born.length <= 2 * 12 + 4 * 2 * 20)
  }
})
