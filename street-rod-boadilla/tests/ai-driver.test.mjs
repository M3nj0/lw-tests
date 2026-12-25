import assert from 'node:assert/strict'
import test from 'node:test'
import { driverConfig } from '../src/game/ai/config.ts'
import { decodeModel, encodeModel } from '../src/game/ai/model.ts'
import { observationNames, observationSize, observe } from '../src/game/ai/observation.ts'
import { createNetwork, createPolicy, genomeSize, layersOf, outputs } from '../src/game/ai/policy.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { createDrive, requestShift, stepDrive } from '../src/game/course.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const world = await loadWorld(), route = createRoute(world.track, world.terrain)
const byHand = Float32Array.from({ length: genomeSize(layersOf()) }, (_, i) => Math.sin(i * 12.9898) / 2)

test('the route has one length for each side of the roundabout', () => {
  assert.deepEqual(route.branches.map(({ length }) => Math.round(length)), [2301, 2331])
})

test('the distance grows all the way along both branches, and never jumps to the other one', () => {
  for (const branch of route.branches.keys()) for (const aside of [0, -2.5, 2.5]) {
    const { length } = route.branches[branch]
    let hint
    for (let along = 0; along < length; along += .5) {
      const [x, z] = route.pointAt(branch, along), heading = route.headingAt(branch, along)
      const place = route.locate([x - aside * Math.sin(heading), z + aside * Math.cos(heading)], hint), before = hint?.distance ?? 0
      if (!aside) assert.ok(place.distance >= before && place.distance - before < 1.5, `${branch}: from ${before} to ${place.distance}`)
      // Inside a sharp corner the line beside the road itself runs back for a moment.
      else assert.ok(place.distance - before > -5 && place.distance - before < 8, `${branch}, ${aside}: from ${before} to ${place.distance}`)
      if (along > 385) assert.equal(place.branch, branch, `at ${along}`)
      if (!aside) assert.ok(Math.abs(place.offset) < .3, `${place.offset} m off at ${along}`)
      hint = place
    }
    assert.ok(length - hint.distance < 3, `ends at ${hint.distance}`)
  }
})

test('an offset is positive on the right, and the road is as wide as it is drawn', () => {
  const [x, z] = route.pointAt(0, 200), heading = route.headingAt(0, 200)
  assert.ok(Math.abs(route.locate([x - 2 * Math.sin(heading), z + 2 * Math.cos(heading)]).offset - 2) < .05)
  for (let along = 0; along < 2300; along += 10) {
    const { halfWidth } = route.locate(route.pointAt(0, along), { branch: 0, distance: along })
    assert.ok(halfWidth > 2 && halfWidth <= 8, `${halfWidth} m at ${along}`)
  }
})

test('the driver sees finite numbers of a fixed length at the start', () => {
  const { drive } = createSession(world, 1), seen = observe(drive, route, route.locate(drive.point))
  assert.equal(observationSize, 22)
  assert.equal(seen.length, observationSize)
  assert.equal(observationNames.length, observationSize)
  for (const [i, value] of seen.entries()) assert.ok(Number.isFinite(value) && Math.abs(value) <= 1, `${observationNames[i]}: ${value}`)
  assert.ok(Math.abs(seen[observationNames.indexOf('heading error')]) < .1)
})

test('the network adds up its inputs and its biases', () => {
  const think = createNetwork([2, 1, 1], [1, 2, .5, 3, -1])
  const inner = Math.tanh(1 * .25 + 2 * -.5 + .5)
  assert.ok(Math.abs(think([.25, -.5])[0] - Math.tanh(3 * inner - 1)) < 1e-6)
  assert.throws(() => createNetwork([2, 1], [1]), /weights/)
})

test('the driver shifts one gear at a time, waits in between and never selects reverse', () => {
  const layers = layersOf(), biasOf = output => genomeSize(layers) - outputs * (layers.at(-2) + 1) + (output + 1) * (layers.at(-2) + 1) - 1
  const seen = new Float32Array(observationSize), always = output => {
    const genome = new Float32Array(genomeSize(layers))
    genome[biasOf(output)] = 1
    return createPolicy(genome)
  }
  const up = always(6), asked = []
  let gear = 0
  for (let i = 0; i < 80; i++) {
    const { shift } = up(seen, gear)
    if (shift === undefined) continue
    asked.push([i, shift])
    gear = shift
  }
  assert.deepEqual(asked.map(([, shift]) => shift), [1, 2, 3, 4, 5])
  assert.ok(asked.every(([i], k) => !k || (i - asked[k - 1][0]) * driverConfig.decisionTicks / 120 >= driverConfig.shiftCooldown - 1e-6))
  const down = always(4)
  assert.equal(down(seen, 0).shift, undefined)
  assert.equal(down(seen, 1).shift, undefined)
  assert.equal(down(seen, 3).shift, 2)
  assert.deepEqual(always(0)(seen, 1), { ...idleFrame, steer: 1 })
})

test('a driver survives its model file, and a broken file is refused', () => {
  const training = { generation: 3, score: 12.5, time: null, seeds: [1, 2], simulation: '86baa5d' }
  const text = encodeModel({ layers: layersOf(), config: driverConfig, weights: byHand, training }), model = decodeModel(text)
  assert.deepEqual(model.weights, byHand)
  assert.deepEqual(model.training, training)
  assert.deepEqual(model.config, driverConfig)
  const broken = change => () => decodeModel(JSON.stringify({ ...JSON.parse(text), ...change }))
  assert.throws(broken({ weights: [1, 2] }), /weights/)
  assert.throws(broken({ weights: JSON.parse(text).weights.map((w, i) => i ? w : null) }), /weights/)
  assert.throws(broken({ observation: 'obs-v0' }), /observation/)
  assert.throws(broken({ schema: 2 }), /schema/)
  assert.throws(broken({ layers: [3, 7] }), /layers/)
  assert.throws(() => encodeModel({ layers: layersOf(), config: driverConfig, weights: byHand.map(() => NaN), training }), /weights/)
})

// Full throttle through the gears with some steering, until it has hit a few things.
const frames = Array.from({ length: 1500 }, (_, i) => ({
  ...idleFrame, throttle: i % 400 < 380, brake: i % 400 > 385, steer: [0, 0, 1, 0, -1, 0][Math.floor(i / 50) % 6], handbrake: i % 700 > 680,
  ...i % 200 === 0 && i < 1000 ? { shift: 1 + i / 200 } : {},
}))
const plain = ({ ground, terrain, obstacles, ...drive }) => drive

test('the same seed and the same frames end in the same state', () => {
  const [a, b] = [7, 7].map(seed => {
    const session = createSession(world, seed)
    for (const frame of frames) session.step(frame)
    return session.drive
  })
  assert.ok(a.contactCount, 'the drive has crashed on the way')
  assert.deepEqual(plain(a), plain(b))
})

test('a session does what the game does on a tick', () => {
  const session = createSession(world, 5), drive = createDrive(world.course, world.ground, 5, world.obstacles, world.terrain)
  for (const { shift, ...input } of frames) {
    session.step(shift === undefined ? input : { ...input, shift })
    if (shift !== undefined) requestShift(drive, shift)
    stepDrive(world.course, drive, input, 1 / 120)
  }
  assert.deepEqual(plain(session.drive), plain(drive))
  assert.equal(session.ticks, frames.length)
})
