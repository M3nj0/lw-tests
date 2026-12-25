import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { driverConfig } from '../src/game/ai/config.ts'
import { lapColumns, recordLap } from '../src/game/ai/lap.ts'
import { decodeModel } from '../src/game/ai/model.ts'
import { createRoute, wrap } from '../src/game/ai/route.ts'
import { createSession } from '../src/game/ai/session.ts'
import { createRandom, driveSeed, evolution, firstGeneration, nextGeneration } from '../tools/ai/evolution.mjs'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { folderOf } from '../tools/ai/runs.mjs'
import { readProgress, train } from '../tools/ai/trainer.mjs'

const root = mkdtempSync(join(tmpdir(), 'srb-ai-')), file = (run, name) => readFileSync(join(root, run, name))
after(() => rmSync(root, { recursive: true, force: true }))
const small = { population: 16, workers: 2, seed: 4, simulation: 'test' }
// Everything but the time it took.
const lines = run => readProgress(join(root, run)).map(({ ticksPerSecond, wallSeconds, ...line }) => line)

test('the random numbers repeat for a seed and differ between seeds, generations and slots', () => {
  const take = (...parts) => { const { next } = createRandom(...parts); return [next(), next(), next()] }
  assert.deepEqual(take(1, 2), take(1, 2))
  assert.equal(new Set([driveSeed(1, 0), driveSeed(1, 1), driveSeed(2, 0), driveSeed(1, 0, 1)]).size, 4)
  const { normal } = createRandom(9), many = Array.from({ length: 20000 }, normal), mean = many.reduce((a, b) => a + b) / many.length
  assert.ok(Math.abs(mean) < .03 && Math.abs(many.reduce((sum, x) => sum + x * x, 0) / many.length - 1) < .05)
})

test('the best four go on unchanged and only the best fifth has children', () => {
  const first = firstGeneration(40, 30, 1), scores = first.genomes.map((_, i) => (i * 7) % 40)
  assert.ok(first.genomes.every(genome => genome.every(weight => Math.abs(weight) <= .5)))
  // Mark every driver, so that its children show where they come from.
  first.genomes.forEach((genome, i) => genome.fill(100 * i))
  const next = nextGeneration(first, scores, 1, 0), order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a])
  assert.equal(next.genomes.length, 40)
  for (let i = 0; i < evolution.elite; i++) assert.deepEqual(next.genomes[i], first.genomes[order[i]])
  const parents = new Set(order.slice(0, 8))
  let mixed = 0
  for (const genome of next.genomes.slice(evolution.elite)) {
    const from = new Set([...genome].map(weight => Math.round(weight / 100)))
    assert.ok(from.size <= 2 && [...from].every(parent => parents.has(parent)))
    mixed += from.size - 1
  }
  assert.ok(mixed > 5 && mixed < 30, `${mixed} children of two parents`)
  assert.ok(next.steps.every(step => step >= evolution.step.least && step <= evolution.step.most))
  assert.ok(new Set(next.steps).size > 20)
})

test('three generations learn without losing the best, and an interrupted run ends like a whole one', async () => {
  // On one seed the best four score the same again, so the best can only rise.
  const seedOf = () => 5
  await train({ ...small, folder: join(root, 'whole'), generations: 3, seedOf })
  const bests = lines('whole').map(({ best }) => best)
  assert.equal(bests.length, 3)
  assert.ok(bests[1] >= bests[0] && bests[2] >= bests[1], bests.join(', '))

  await train({ ...small, folder: join(root, 'parts'), generations: 1, seedOf })
  await train({ folder: join(root, 'parts'), resume: true, workers: 1, generations: 3, simulation: 'test', seedOf })
  assert.deepEqual(lines('parts'), lines('whole'))
  for (const name of ['population.bin', 'state.json', 'best.json', 'best-lap.json']) assert.ok(file('parts', name).equals(file('whole', name)), name)

  const [line] = lines('whole')
  assert.equal(Object.values(line.endings).reduce((a, b) => a + b), 16)
  assert.equal(line.champion.metres.length, 16)
  const model = decodeModel(file('whole', 'best.json').toString())
  assert.equal(model.training.simulation, 'test')
  assert.ok(Math.abs(model.training.score - Math.max(...lines('whole').map(({ champion }) => champion.score))) < 1e-9)
  await assert.rejects(train({ ...small, folder: join(root, 'whole') }), /already/)
  await assert.rejects(train({ folder: join(root, 'none'), resume: true }), /resume/)
})

test('a run names its gear unless told otherwise, and a resumed one keeps its policy', async () => {
  const state = run => JSON.parse(file(run, 'state.json')), kind = run => [state(run).config.policy, state(run).layers.at(-1), decodeModel(file(run, 'best.json').toString()).config.policy]
  assert.deepEqual(kind('whole'), ['gear-target', 5, 'gear-target'])
  const folder = join(root, 'votes')
  await train({ ...small, population: 8, folder, generations: 1, policy: 'shift-events' })
  assert.deepEqual(kind('votes'), ['shift-events', 7, 'shift-events'])
  // A run from before there was a choice names no policy.
  const { config: { policy, gearMargin, ...config }, ...rest } = state('votes')
  writeFileSync(join(folder, 'state.json'), JSON.stringify({ ...rest, config }))
  await train({ folder, resume: true, workers: 2, generations: 2 })
  assert.deepEqual(kind('votes'), ['shift-events', 7, 'shift-events'])
  await assert.rejects(train({ ...small, folder: join(root, 'other'), policy: 'other' }), /policy/)
})

test('a run cannot leave its folder', () => {
  assert.match(folderOf('night-1'), /\.tmp([\\/])ai\1runs\1night-1\1$/)
  for (const name of [undefined, '', '..', '../x', 'a/b']) assert.throws(() => folderOf(name), /Name the run/)
})

test('the reference lap can be driven again from its frames, and tells what the car did at every metre', async () => {
  const world = await loadWorld(), route = createRoute(world.track, world.terrain)
  // A driver made by hand who keeps to the middle at a moderate speed, all the way.
  let session
  const policy = (_, gear) => {
    const { drive } = session, { branch, distance } = place, [x, z] = route.pointAt(branch, distance + 7)
    const off = wrap(Math.atan2(z - drive.point[1], x - drive.point[0]) - drive.heading), kmh = drive.speed * 3.6
    // It slows down for the last corner.
    const most = distance > 2230 ? 25 : 55
    const frame = { steer: off > .03 ? 1 : off < -.03 ? -1 : 0, throttle: kmh < most, brake: kmh > most + 7, handbrake: false, clutch: false }
    if (gear === 0 || gear < 2 && drive.rpm > 5000) frame.shift = gear + 1
    return frame
  }
  // The lap keeps its own drive, so a second one beside it takes the same frames and shows the driver where he is.
  let place
  const twin = seen => {
    session ??= createSession(world, 3)
    place = route.locate(session.drive.point, place)
    const frame = policy(seen, session.drive.gear), { shift, ...held } = frame
    for (let i = 0; i < driverConfig.decisionTicks; i++) session.step(i ? held : frame)
    return frame
  }
  const lap = recordLap(world, route, twin, 3, driverConfig, { simulation: 'test', runtime: 'test' }), { recording: { frames, end, checks, initial }, metres: { columns, rows }, shifts, result } = lap
  assert.equal(result.ending, 'finished')
  assert.equal(end.status, 'finished')
  assert.equal(frames.reduce((sum, { ticks }) => sum + ticks, 0), end.tick)

  const again = createSession(world, initial.seed)
  let next = 0
  for (const { ticks, shift, ...held } of frames) for (let i = 0; i < ticks; i++) {
    again.step(i || shift === undefined ? held : { ...held, shift })
    if (again.ticks !== checks[next].tick) continue
    const { point: [x, z], heading, speed, rpm, gear } = again.drive
    assert.deepEqual({ tick: again.ticks, x, z, heading, speed, rpm, gear }, checks[next++])
  }
  assert.equal(next, checks.length)
  assert.equal(again.drive.finishedAt, end.finishedAt)

  assert.deepEqual(columns, lapColumns)
  assert.deepEqual(rows.map(([metre]) => metre), rows.map((_, i) => i))
  assert.ok(rows.length > 2290, `${rows.length} metres`)
  assert.ok(rows.every(row => row.length === columns.length && row.every(Number.isFinite)))
  assert.deepEqual(shifts.map(({ from, to }) => [from, to]), [[0, 1], [1, 2]])
  assert.ok(shifts[1].rpm > 4900 && shifts[1].metre > 0)
})
