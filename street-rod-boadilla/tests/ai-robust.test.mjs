import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { driverConfig, stayOnRoad } from '../src/game/ai/config.ts'
import { runEpisode } from '../src/game/ai/episode.ts'
import { observationNames } from '../src/game/ai/observation.ts'
import { createPolicy, genomeSize, layersOf } from '../src/game/ai/policy.ts'
import { createRoute, wrap } from '../src/game/ai/route.ts'
import { scoreOf, wholeRoute } from '../src/game/ai/score.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { gearAt, placeCar } from '../src/game/ai/trial.ts'
import { createRandom } from '../tools/ai/evolution.mjs'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { createPool } from '../tools/ai/pool.mjs'
import { drawSuite, drawTrial, each, jobsOf, kinds, summarize } from '../tools/ai/trials.mjs'

const world = await loadWorld(), route = createRoute(world.track, world.terrain), suite = drawSuite(route)
// A hand-built, single-layer controller. Looking mostly 20 m ahead cuts two corners
// on Track 1, but the offset correction brings it back for a complete lap.
const config = { ...driverConfig, hidden: [] }, layers = layersOf(config)
const weights = new Float32Array(genomeSize(layers)), stride = layers[0] + 1
const input = name => observationNames.indexOf(name)
weights[input('offset')] = -4
weights[input('heading error')] = 1
weights[input('heading in 20 m')] = 7
// Forward speed is in units of 60 m/s. Accelerate below 65 km/h and brake above 72.
weights[stride + input('forward speed')] = -1
weights[2 * stride - 1] = 65 / 216
weights[2 * stride + input('forward speed')] = 1
weights[3 * stride - 1] = -72 / 216
weights[5 * stride - 1] = -.55 // second gear
const of = kind => suite.filter(trial => trial.kind === kind)
const placed = ({ seed, trial: { start } }) => {
  const session = createSession(world, seed)
  placeCar(session.drive, route, world, start)
  return session
}

test('the robustness command asks for an explicit network before loading the world', () => {
  const run = spawnSync(process.execPath, ['tools/ai/robust.mjs', '--workers', '1'], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /--model .*best\.json/)
})

test('a suite is the same for the same number, with as many drives of each kind', () => {
  assert.deepEqual(drawSuite(route), suite)
  assert.notDeepEqual(drawSuite(route, 2), suite)
  assert.deepEqual(kinds.map(kind => of(kind).length), [each, each, each])
  assert.equal(new Set(suite.map(({ seed }) => seed)).size, 3 * each, 'every drive has its own crashes')
})

test('the starts cover the whole route and both ways round the roundabout', () => {
  for (const kind of ['standing', 'rolling']) {
    const starts = of(kind).map(({ trial }) => trial.start)
    for (const [i, { branch, distance, aside, turned }] of starts.entries()) {
      const share = distance / (route.branches[branch].length - 200)
      assert.ok(share >= i / each && share <= (i + 1) / each, `${i} at ${distance}`)
      assert.ok(Math.abs(aside) <= .6 && Math.abs(turned) <= 15 * Math.PI / 180)
    }
    assert.deepEqual(new Set(starts.map(({ branch }) => branch)), new Set([0, 1]))
  }
})

test('a standing start is a whole car in neutral, clear of everything, and its clock runs', () => {
  for (const trial of of('standing')) {
    const { start: { branch, distance, aside, turned } } = trial.trial, session = placed(trial), { drive } = session
    const place = route.locate(drive.point, { branch, distance }), along = route.headingAt(branch, distance)
    assert.ok(Math.abs(place.offset - aside * place.halfWidth) < .5, `${place.offset} m off at ${distance}`)
    assert.ok(Math.abs(wrap(drive.heading - along) - turned) < 1e-9)
    assert.deepEqual([drive.speed, drive.gear, drive.damage], [0, 0, 0])
    for (let i = 0; i < 60; i++) session.step(idleFrame)
    assert.equal(drive.contactCount, 0, `at ${distance}`)
    assert.equal(drive.startedAt, 0)
  }
})

test('a rolling start goes on at its speed, with the revs of its gear', () => {
  assert.deepEqual([0, 45, 60, 100, 140, 160].map(kmh => gearAt(kmh / 3.6)), [0, 1, 2, 3, 4, 5])
  for (const trial of of('rolling')) {
    const session = placed(trial), { drive } = session, { speed, rpm } = drive
    assert.ok(speed >= 40 / 3.6 && speed <= 160 / 3.6)
    assert.ok(Math.abs(Math.hypot(drive.vx, drive.vz) - speed) < 1e-9)
    session.step({ ...idleFrame, throttle: true })
    assert.ok(Math.abs(drive.speed - speed) < .3 && Math.abs(drive.rpm - rpm) < 200, `${speed} to ${drive.speed} m/s, ${rpm} to ${drive.rpm} rpm`)
    assert.ok(!drive.flight.flying && drive.damage === 0)
  }
})

test('the driver sees the straight approach through and beyond the Palace crossing', () => {
  for (const [branch, { length }] of route.branches.entries()) {
    const last = route.headingAt(branch, length)
    assert.ok(Math.abs(wrap(route.headingAt(branch, length - 30) - last)) < .1, 'the road continues straight to the crossing')
    for (const beyond of [10, 80, 150]) {
      assert.ok(Math.abs(wrap(route.headingAt(branch, length + beyond) - last)) < .1)
      assert.ok(route.leftAt(branch, length + beyond) > 1 && route.rightAt(branch, length + beyond) > 1)
    }
  }
})

test('a scare holds the controls for its time and then gives them back', () => {
  const own = { ...idleFrame, throttle: true }, policy = (_, gear) => gear < 2 ? { ...own, shift: gear + 1 } : own
  const held = { ...idleFrame, brake: true, steer: 1 }, seen = []
  runEpisode(world, route, policy, 3, driverConfig, (_, frame, { distance }) => seen.push([distance, frame.brake]), { scares: [{ metre: 30, seconds: .5, held }] })
  const first = seen.findIndex(([, brake]) => brake), after = seen.findIndex(([, brake], i) => i > first && !brake)
  assert.ok(seen[first - 1][0] >= 30 && seen[first - 5][0] < 30, `from ${seen[first - 1][0]} m`)
  assert.equal(after - first, 60)
  assert.ok(seen.slice(after).every(([, brake]) => !brake))
  for (const { trial: { scares } } of of('scare')) {
    assert.equal(scares.length, 3)
    assert.ok(scares.every(({ metre, seconds }, i) => seconds >= .4 && seconds <= .9 && (!i || metre > scares[i - 1].metre)))
  }
})

test('the driver is out where it leaves the road, but not after a scare or right after a start', () => {
  const strict = { ...config, out: { ...config.out, stayOnRoad } }, drive = (config, trial) => {
    const ticks = [], ran = runEpisode(world, route, createPolicy(weights, config, layers), 1, config, ({ point }, _, place) => ticks.push(route.beyondRoad(point, place)), trial)
    return { ...ran, beyond: ticks }
  }
  const free = drive(config), out = drive(strict)
  assert.deepEqual([free.ending, out.ending], ['finished', 'leftRoad'])
  assert.ok(out.progress > 302 && out.progress < 324, `out at ${out.progress} m, approaching the roundabout`)
  assert.equal(out.score, scoreOf(out, config.score))
  assert.deepEqual(out.beyond, free.beyond.slice(0, out.ticks), 'the rule changes nothing until then')

  // Give the controls back just before each excursion, first at the roundabout and then on the far side of the course.
  const scares = [298, 1082].map(metre => ({ metre, seconds: 4 / 120, held: { ...idleFrame, throttle: true } }))
  const scared = drive(strict, { scares })
  assert.ok(scared.beyond.some(metres => metres > stayOnRoad.metres), 'it left the road')
  assert.equal(scared.ending, 'finished')
  assert.deepEqual(scared, drive(config, { scares }))

  // Put down on the pavement, the car has a second before the rule counts.
  const start = { branch: 0, distance: 303, aside: 1.3, turned: 0, speed: 0 }
  const still = runEpisode(world, route, () => idleFrame, 1, strict, undefined, { start })
  assert.equal(still.ending, 'leftRoad')
  assert.ok(still.ticks > 156 && still.ticks <= 160, `after ${still.ticks} ticks`)
})

test('a drive from the way scores like a whole route driven the same way', () => {
  const whole = { progress: 2000, length: 2000, centre: .1, time: 80 }
  assert.deepEqual(wholeRoute(whole, 0), { progress: 2000, centre: .1, time: 80 })
  assert.equal(scoreOf(wholeRoute({ ...whole, time: 40 }, 1000)), scoreOf(whole))
  assert.equal(wholeRoute({ ...whole, progress: 1500, time: undefined }, 1000).progress, 1000)
  // Standing still where it was put is worth nothing.
  assert.equal(runEpisode(world, route, () => idleFrame, 1, driverConfig, undefined, of('standing')[20].trial).score < 5, true)
})

test('drives of every kind repeat, whatever the number of workers', async () => {
  const trials = kinds.map((kind, k) => drawTrial(createRandom(8, k), route, kind, .7)), jobs = jobsOf(weights, 1, trials)
  const runs = []
  for (const workers of [1, 3]) {
    const pool = await createPool(workers, { layers, config })
    try {
      runs.push((await pool.run(jobs)).results)
    } finally {
      await pool.close()
    }
  }
  assert.deepEqual(runs[1], runs[0])
  const [lap, ...rest] = runs[0], plain = runEpisode(world, route, createPolicy(weights, config, layers), 1, config)
  assert.deepEqual({ ...lap, offRoad: undefined, beside: undefined }, { ...plain, offRoad: undefined, beside: undefined })
  let metres = 0
  runEpisode(world, route, createPolicy(weights, config, layers), 1, config, ({ point, speed }, _, place) => { if (route.beyondRoad(point, place) > .6) metres += speed / 120 })
  assert.ok(lap.beside > 10 && Math.abs(lap.beside - metres) < 1e-6, `${lap.beside} m beside the road`)
  const { kinds: found, lap: { time } } = summarize(trials, runs[0])
  assert.equal(time, plain.time)
  assert.deepEqual(Object.values(found).map(({ drives, finished }) => [drives, finished]), rest.map(({ time }) => [1, time === undefined ? 0 : 1]))
})
