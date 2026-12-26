import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { driverConfig, stayOnRoad } from '../src/game/ai/config.ts'
import { lapColumns, recordLap } from '../src/game/ai/lap.ts'
import { decodeModel, encodeModel } from '../src/game/ai/model.ts'
import { runEpisode } from '../src/game/ai/episode.ts'
import { createPolicy, genomeSize, layersOf } from '../src/game/ai/policy.ts'
import { createRoute, wrap } from '../src/game/ai/route.ts'
import { createSession } from '../src/game/ai/session.ts'
import { createRandom, driveSeed, evolution, firstGeneration, generationFrom, nextGeneration } from '../tools/ai/evolution.mjs'
import { loadWorld } from '../tools/ai/node-world.mjs'
import { folderOf, mixFrom } from '../tools/ai/runs.mjs'
import { readProgress, train } from '../tools/ai/trainer.mjs'
import { drawGeneration, drawSuite, kinds } from '../tools/ai/trials.mjs'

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

const world = await loadWorld()
// A known parent for the trainer. Starting from zero, press the throttle and
// aim for third gear. It runs straight on through the first sharp bend.
function straightDriver() {
  const config = { ...driverConfig, score: { ...driverConfig.score, version: 'score-v1' } }
  const layers = layersOf(config), weights = new Float32Array(genomeSize(layers))
  const stride = layers.at(-2) + 1
  weights[weights.length - 3 * stride - 1] = 1 // throttle bias
  const training = { generation: 0, score: 0, time: null, seeds: [1], simulation: 'test' }
  return decodeModel(encodeModel({ config, layers, weights, training }))
}
const champion = straightDriver()

test('a generation from a model holds it four times, and mutations of every size', () => {
  const { weights } = champion, { genomes, steps } = generationFrom(weights, 40, 2)
  assert.deepEqual(generationFrom(weights, 40, 2), { genomes, steps })
  for (const [i, genome] of genomes.entries()) {
    if (i < evolution.elite) assert.deepEqual(genome, weights)
    else {
      const spread = Math.sqrt(genome.reduce((sum, weight, k) => sum + (weight - weights[k]) ** 2, 0) / weights.length)
      assert.ok(spread > .8 * steps[i] && spread < 1.2 * steps[i], `${spread} for a step of ${steps[i]}`)
    }
  }
  assert.ok(Math.min(...steps) < .02 && Math.max(...steps) > .1 && Math.max(...steps) <= .15)
})

test('robust episodes add one drive of each kind, new for each generation', async () => {
  const route = createRoute(world.track, world.terrain), drawn = drawGeneration(route, 4, 0)
  assert.deepEqual(drawn.map(({ kind }) => kind), kinds)
  assert.deepEqual(drawGeneration(route, 4, 0), drawn)
  assert.notDeepEqual(drawGeneration(route, 4, 1), drawn)

  const robust = { ...small, population: 8, episodes: 'robust', from: champion, score: 'score-v1' }
  await train({ ...robust, folder: join(root, 'robust'), generations: 2 })
  await train({ ...robust, folder: join(root, 'robust-parts'), generations: 1 })
  await train({ folder: join(root, 'robust-parts'), resume: true, workers: 3, generations: 2, simulation: 'test' })
  assert.deepEqual(lines('robust-parts'), lines('robust'))
  for (const name of ['population.bin', 'state.json', 'best.json', 'best-lap.json']) assert.ok(file('robust-parts', name).equals(file('robust', name)), name)

  // The first generation includes the parent. Judge the saved winner separately on all 96 trials.
  function worth({ weights, config, layers }, generation, drives) {
    const drive = (seed, trial) => runEpisode(world, route, createPolicy(weights, config, layers), seed, config, undefined, trial).score
    return drive(driveSeed(small.seed, generation)) + drives.reduce((sum, { seed, trial }) => sum + drive(seed, trial), 0) / drives.length
  }
  const [first] = lines('robust'), model = decodeModel(file('robust', 'best.json').toString())
  const baseline = worth(champion, 0, drawn)
  assert.ok(first.best >= baseline - 1e-6, `${first.best} for ${baseline}`)
  assert.deepEqual(Object.keys(first.others), kinds)
  assert.deepEqual(Object.keys(first.champion.finished), kinds)
  assert.equal(model.training.episodes, 'robust')
  assert.equal(model.training.seeds.length, 97)
  assert.ok(Math.abs(model.training.score - worth(model, model.training.generation, drawSuite(route))) < 1e-6)
  assert.deepEqual(decodeModel(encodeModel(model)), model)
})

test('a mix gives every driver more drives of a kind, and keeps the first of each', () => {
  const route = createRoute(world.track, world.terrain), mix = mixFrom('1,1,3'), drawn = drawGeneration(route, 4, 0, mix), one = drawGeneration(route, 4, 0)
  assert.deepEqual(mix, { standing: 1, rolling: 1, scare: 3 })
  assert.deepEqual(drawn.map(({ kind }) => kind), ['standing', 'rolling', 'scare', 'scare', 'scare'])
  assert.deepEqual(drawn.slice(0, 3), one)
  assert.equal(new Set(drawn.map(({ seed }) => seed)).size, 5)
  for (const text of ['1,1', '1,1,x', '1,1,-1', '']) assert.throws(() => mixFrom(text), /--mix/)
})

test('a run with a mix and the second score records both, and goes on with them', async () => {
  const route = createRoute(world.track, world.terrain), mix = { standing: 1, rolling: 0, scare: 2 }
  const mixed = { ...small, population: 8, episodes: 'robust', mix, from: champion }
  await train({ ...mixed, folder: join(root, 'mixed'), generations: 2 })
  await train({ ...mixed, folder: join(root, 'mixed-parts'), generations: 1 })
  await train({ folder: join(root, 'mixed-parts'), resume: true, workers: 1, generations: 2, simulation: 'test' })
  assert.deepEqual(lines('mixed-parts'), lines('mixed'))
  for (const name of ['population.bin', 'state.json', 'best.json']) assert.ok(file('mixed-parts', name).equals(file('mixed', name)), name)

  const { training, config } = decodeModel(file('mixed', 'best.json').toString()), state = JSON.parse(file('mixed', 'state.json'))
  assert.deepEqual([training.mix, state.mix], [mix, mix])
  // The champion was judged by the first score, and the run that starts from it is not.
  assert.deepEqual([champion.config.score.version, config.score.version, state.config.score.version], ['score-v1', 'score-v2', 'score-v2'])
  const drive = (seed, trial) => runEpisode(world, route, createPolicy(champion.weights, config, champion.layers), seed, config, undefined, trial).score
  const drawn = drawGeneration(route, 4, 0, mix), worth = drive(driveSeed(4, 0)) + drawn.reduce((sum, { seed, trial }) => sum + drive(seed, trial), 0) / 3
  assert.ok(lines('mixed')[0].best >= worth - 1e-6, `${lines('mixed')[0].best} for ${worth}`)
})

test('a run from before there was a choice goes on with the first score and one drive of each kind', async () => {
  const folder = join(root, 'old')
  await train({ ...small, population: 8, folder, generations: 1, episodes: 'robust', from: champion, score: 'score-v1' })
  const { mix, config: { score: { version, ...score }, ...config }, ...rest } = JSON.parse(file('old', 'state.json'))
  assert.deepEqual([version, mix], ['score-v1', { standing: 1, rolling: 1, scare: 1 }])
  writeFileSync(join(folder, 'state.json'), JSON.stringify({ ...rest, config: { ...config, score } }))
  await train({ folder, resume: true, workers: 2, generations: 2 })
  await train({ ...small, population: 8, folder: join(root, 'old-whole'), generations: 2, episodes: 'robust', from: champion, score: 'score-v1' })
  assert.deepEqual(lines('old'), lines('old-whole'))
  assert.ok(file('old', 'population.bin').equals(file('old-whole', 'population.bin')))
})

test('a run with the road rule records it, goes on with it and hands it on', async () => {
  const strict = { ...small, population: 8, episodes: 'robust', from: champion, stayOnRoad: true }
  await train({ ...strict, folder: join(root, 'strict'), generations: 2 })
  await train({ ...strict, folder: join(root, 'strict-parts'), generations: 1 })
  await train({ folder: join(root, 'strict-parts'), resume: true, workers: 1, generations: 2, simulation: 'test' })
  assert.deepEqual(lines('strict-parts'), lines('strict'))
  const rule = run => JSON.parse(file(run, 'state.json')).config.out.stayOnRoad, model = decodeModel(file('strict', 'best.json').toString())
  assert.deepEqual([rule('strict'), rule('strict-parts'), model.config.out.stayOnRoad], [stayOnRoad, stayOnRoad, stayOnRoad])
  assert.equal(rule('mixed'), undefined, 'only when asked')
  assert.ok(lines('strict')[0].endings.leftRoad >= evolution.elite, 'the champion itself is out')
  await train({ ...small, population: 8, folder: join(root, 'heir'), generations: 1, from: model })
  assert.deepEqual(rule('heir'), stayOnRoad)
})

test('a run from before the last metres were strict goes on without them', async () => {
  const folder = join(root, 'lenient'), rule = run => JSON.parse(file(run, 'state.json')).config.out.stayOnRoad, { strictMetres, ...earlier } = stayOnRoad
  const model = { ...champion, config: { ...champion.config, out: { ...champion.config.out, stayOnRoad: earlier } } }
  await train({ ...small, population: 8, folder, generations: 1, from: model })
  await train({ folder, resume: true, workers: 2, generations: 2 })
  assert.deepEqual(rule('lenient'), earlier)
  await train({ ...small, population: 8, folder: join(root, 'stricter'), generations: 1, from: model, stayOnRoad: true })
  assert.deepEqual(rule('stricter'), stayOnRoad)
})

test('the weight of the lap multiplies its score, is recorded and stays', async () => {
  const weighted = { ...small, population: 8, episodes: 'robust', from: champion, lapWeight: 3 }, state = run => JSON.parse(file(run, 'state.json'))
  await train({ ...weighted, folder: join(root, 'weighted'), generations: 2 })
  await train({ ...weighted, folder: join(root, 'weighted-parts'), generations: 1 })
  await train({ folder: join(root, 'weighted-parts'), resume: true, workers: 1, generations: 2, simulation: 'test' })
  assert.deepEqual(lines('weighted-parts'), lines('weighted'))
  for (const name of ['population.bin', 'state.json', 'best.json']) assert.ok(file('weighted-parts', name).equals(file('weighted', name)), name)
  const { training, config, weights, layers } = decodeModel(file('weighted', 'best.json').toString())
  assert.deepEqual([state('weighted').lapWeight, training.lapWeight, state('mixed').lapWeight], [3, 3, 1])

  const route = createRoute(world.track, world.terrain), lap = runEpisode(world, route, createPolicy(weights, config, layers), driveSeed(4, training.generation), config).score
  const { champion: { score, others } } = lines('weighted')[training.generation]
  assert.ok(Math.abs(score - 3 * lap - others) < 1e-6, `${score} for ${lap} and ${others}`)

  // A run from before there was a choice.
  const { lapWeight, ...rest } = state('mixed')
  writeFileSync(join(root, 'mixed', 'state.json'), JSON.stringify(rest))
  await train({ folder: join(root, 'mixed'), resume: true, workers: 2, generations: 3 })
  await train({ folder: join(root, 'mixed-parts'), resume: true, workers: 2, generations: 3 })
  assert.deepEqual(lines('mixed'), lines('mixed-parts'))
  await assert.rejects(train({ ...small, folder: join(root, 'other'), lapWeight: 2 }), /weight/)
  await assert.rejects(train({ ...weighted, folder: join(root, 'other'), lapWeight: 0 }), /weight/)
})

test('a run refuses episodes that it does not know and a model with another policy', async () => {
  await assert.rejects(train({ ...small, folder: join(root, 'other'), episodes: 'other' }), /episodes/)
  await assert.rejects(train({ ...small, folder: join(root, 'other'), from: champion, policy: 'shift-events' }), /policy/)
  await assert.rejects(train({ ...small, folder: join(root, 'other'), score: 'other' }), /score/)
  await assert.rejects(train({ ...small, folder: join(root, 'other'), mix: { standing: 1, rolling: 1, scare: 1 } }), /mix/)
  await assert.rejects(train({ ...small, folder: join(root, 'other'), episodes: 'robust', mix: { standing: 0, rolling: 0, scare: 0 } }), /mix/)
})

test('a run cannot leave its folder', () => {
  assert.match(folderOf('night-1'), /\.tmp([\\/])ai\1runs\1night-1\1$/)
  for (const name of [undefined, '', '..', '../x', 'a/b']) assert.throws(() => folderOf(name), /Name the run/)
})

test('the reference lap can be driven again from its frames, and tells what the car did at every metre', async () => {
  const route = createRoute(world.track, world.terrain)
  // A driver made by hand who keeps to the middle at a moderate speed, all the way. The road rule has nothing against him.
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
  const lap = recordLap(world, route, twin, 3, { ...driverConfig, out: { ...driverConfig.out, stayOnRoad } }, { simulation: 'test', runtime: 'test' }), { recording: { frames, end, checks, initial }, metres: { columns, rows }, shifts, result } = lap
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
  assert.ok(rows.length >= Math.floor(lap.route.length) - 1, `${rows.length} metres`)
  assert.ok(rows.every(row => row.length === columns.length && row.every(Number.isFinite)))
  assert.deepEqual(shifts.map(({ from, to }) => [from, to]), [[0, 1], [1, 2]])
  assert.ok(shifts[1].rpm > 4900 && shifts[1].metre > 0)
})
