// Evolves a driver and writes everything it learns to a folder. A run repeats exactly for the same seed, also when it is interrupted and resumed.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { driverConfig, stayOnRoad as roadRule } from '../../src/game/ai/config.ts'
import { recordLap } from '../../src/game/ai/lap.ts'
import { decodeModel, encodeModel, withVersions } from '../../src/game/ai/model.ts'
import { createPolicy, genomeSize, isPolicyName, layersOf } from '../../src/game/ai/policy.ts'
import { createRoute } from '../../src/game/ai/route.ts'
import { isScoreVersion } from '../../src/game/ai/score.ts'
import { driveSeed, firstGeneration, generationFrom, nextGeneration } from './evolution.mjs'
import { loadWorld } from './node-world.mjs'
import { createPool } from './pool.mjs'
import { countEndings, drawGeneration, drawSuite, isMix, jobsOf, kinds, oneOfEach, summarize } from './trials.mjs'

export const validations = 16
const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length

// With a weight of 1 the plain lap counts as much as all the other drives together.
const fitnessOf = ([lap, ...others], lapWeight) => lapWeight * lap.score + (others.length ? mean(others.map(({ score }) => score)) : 0)

// A file is either the old one or the new one, whenever the run is interrupted.
function replaceFile(path, data) {
  writeFileSync(path + '.new', data)
  renameSync(path + '.new', path)
}

// The generation, the number of drivers and their size, the step of each one, and then all the weights.
function packPopulation(generation, { genomes, steps }) {
  const size = genomes[0].length, bytes = Buffer.alloc(12 + genomes.length * (8 + 4 * size))
  ;[generation, genomes.length, size].forEach((value, i) => bytes.writeUInt32LE(value, 4 * i))
  let at = 12
  for (const step of steps) at = bytes.writeDoubleLE(step, at)
  for (const genome of genomes) for (const weight of genome) at = bytes.writeFloatLE(weight, at)
  return bytes
}

function unpackPopulation(bytes) {
  const [generation, count, size] = [0, 4, 8].map(at => bytes.readUInt32LE(at))
  if (bytes.length !== 12 + count * (8 + 4 * size)) throw new Error('population.bin is damaged')
  const start = 12 + 8 * count
  return {
    generation,
    steps: Float64Array.from({ length: count }, (_, i) => bytes.readDoubleLE(12 + 8 * i)),
    genomes: Array.from({ length: count }, (_, i) => Float32Array.from({ length: size }, (_, k) => bytes.readFloatLE(start + 4 * (i * size + k)))),
  }
}

export function readProgress(folder) {
  const path = join(folder, 'progress.jsonl')
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
}

function resumeRun(folder) {
  if (!existsSync(join(folder, 'population.bin'))) throw new Error(`Nothing to resume in ${folder}`)
  const state = JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8')), saved = unpackPopulation(readFileSync(join(folder, 'population.bin')))
  // An interrupted generation is driven again, so its line must not stand there twice.
  const lines = readProgress(folder).filter(({ generation }) => generation < saved.generation)
  replaceFile(join(folder, 'progress.jsonl'), lines.map(line => JSON.stringify(line) + '\n').join(''))
  const best = join(folder, 'best.json')
  return { episodes: 'lap', ...state, config: withVersions(state.config), population: saved, record: existsSync(best) ? decodeModel(readFileSync(best, 'utf8')).training.score : -Infinity }
}

// With `robust` episodes every driver has more to do than the plain lap: as many drives of each kind as `mix` says.
// `lapWeight` is how many times the plain lap counts next to the mean of those drives.
// `from` is a model that the first drivers descend from. The run takes its settings, but not the version of its score.
// `stayOnRoad` puts out every car that leaves the road. A model that learned with that rule hands it on.
// `generations` counts from the start of the run, also after a resume. `seedOf` gives every generation its seed for the drives.
export async function train({ folder, population = 256, generations = 500, workers = 1, seed = 1, from, policy = from?.config.policy ?? driverConfig.policy, score = driverConfig.score.version, episodes = 'lap', mix, lapWeight, stayOnRoad = false, resume = false, simulation = 'unknown', seedOf = driveSeed, report = () => {}, stopped = () => false }) {
  let run
  if (resume) run = resumeRun(folder)
  else {
    if (existsSync(join(folder, 'state.json'))) throw new Error(`${folder} already holds a run. Resume it or pick another name.`)
    if (!(population >= 8)) throw new Error('A population needs 8 drivers or more')
    if (!isPolicyName(policy)) throw new Error(`There is no policy ${policy}`)
    if (!['lap', 'robust'].includes(episodes)) throw new Error(`There are no episodes ${episodes}`)
    if (!isScoreVersion(score)) throw new Error(`There is no score ${score}`)
    if (mix && (episodes !== 'robust' || !isMix(mix))) throw new Error('A mix belongs to robust episodes and needs one drive or more')
    if (lapWeight !== undefined && (episodes !== 'robust' || !Number.isInteger(lapWeight) || lapWeight < 1)) throw new Error('A lap weight belongs to robust episodes and is a whole number above 0')
    if (from && from.config.policy !== policy) throw new Error(`The model to start from has the policy ${from.config.policy}`)
    mkdirSync(folder, { recursive: true })
    const base = from?.config ?? driverConfig, config = { ...base, policy, score: { ...base.score, version: score }, out: { ...base.out, ...stayOnRoad ? { stayOnRoad: roadRule } : {} } }, layers = from?.layers ?? layersOf(config)
    const first = from ? generationFrom(from.weights, population, seed) : firstGeneration(population, genomeSize(layers), seed)
    run = { schema: 1, seed, simulation, episodes, ...episodes === 'robust' ? { mix: mix ?? oneOfEach, lapWeight: lapWeight ?? 1 } : {}, layers, config, population: { generation: 0, ...first }, record: -Infinity }
    writeFileSync(join(folder, 'progress.jsonl'), '')
  }
  const { layers, config } = run, world = await loadWorld(), route = createRoute(world.track, world.terrain), robust = run.episodes === 'robust', suite = robust ? drawSuite(route) : [], had = run.mix ?? oneOfEach, weight = run.lapWeight ?? 1
  const pool = await createPool(workers, { layers, config })
  let { population: drivers, record } = run, { generation } = drivers, ticks = 0, busy = 0, wall = 0
  try {
    for (; generation < generations && !stopped(); generation++) {
      const began = performance.now(), { genomes, steps } = drivers, common = seedOf(run.seed, generation)
      const trials = robust ? drawGeneration(route, run.seed, generation, had) : [], each = trials.length + 1
      const drives = await pool.run(genomes.flatMap(genome => jobsOf(genome, common, trials)))
      const { results: all } = drives, results = genomes.map((_, i) => all[i * each]), scores = genomes.map((_, i) => fitnessOf(all.slice(i * each, (i + 1) * each), weight))
      const champion = scores.indexOf(Math.max(...scores)), genome = genomes[champion]
      // Luck with one seed crowns nobody. The suite is the same for every champion of the run.
      const tests = robust ? jobsOf(genome, common, suite) : Array.from({ length: validations }, (_, i) => ({ genome, seed: driveSeed(run.seed, generation, i + 1) }))
      const seeds = tests.map(({ seed }) => seed), again = await pool.run(tests), judged = robust ? summarize(suite, again.results) : undefined
      const times = robust ? [judged.lap.time ?? undefined] : again.results.map(({ time }) => time)
      const proven = robust ? fitnessOf(again.results, weight) : mean(again.results.map(({ score }) => score)), crowned = proven > record
      if (crowned) {
        record = proven
        const time = times.every(Number.isFinite) ? mean(times) : null
        replaceFile(join(folder, 'best-lap.json'), JSON.stringify(recordLap(world, route, createPolicy(genome, config, layers), common, config, { simulation, runtime: `node ${process.version}` })))
        replaceFile(join(folder, 'best.json'), encodeModel({ layers, config, weights: genome, training: { generation, score: proven, time, seeds, simulation, ...robust ? { episodes: 'robust', mix: had, lapWeight: weight } : {} } }))
      }
      const driven = [...all, ...again.results].reduce((sum, { ticks }) => sum + ticks, 0), spent = drives.busy + again.busy
      // The endings and the finishers are those of the plain lap.
      const finishers = results.filter(({ time }) => time !== undefined), wallMs = performance.now() - began
      const line = {
        generation, seed: common, best: scores[champion], mean: mean(scores), median: [...scores].sort((a, b) => a - b)[scores.length >> 1],
        metres: Math.max(...results.map(({ progress }) => progress)), finishers: finishers.length,
        bestTime: finishers.length ? Math.min(...finishers.map(({ time }) => time)) : null, endings: countEndings(results),
        ...robust ? { others: Object.fromEntries(kinds.map(kind => [kind, all.filter(({ time }, i) => time !== undefined && trials[i % each - 1]?.kind === kind).length])) } : {},
        champion: robust ? {
          score: proven, time: judged.lap.time, offRoad: judged.lap.offRoad, others: judged.score,
          finished: Object.fromEntries(Object.entries(judged.kinds).map(([kind, { finished }]) => [kind, finished])),
        } : { score: proven, metres: again.results.map(({ progress }) => progress), times: times.map(time => time ?? null) }, crowned, record,
        step: mean([...steps]), ticksPerSecond: Math.round(driven / spent * 1000), wallSeconds: wallMs / 1000,
      }
      ticks += driven
      busy += spent
      wall += wallMs
      appendFileSync(join(folder, 'progress.jsonl'), JSON.stringify(line) + '\n')
      drivers = nextGeneration(drivers, scores, run.seed, generation)
      const { schema, seed: own, simulation: learned, episodes, mix: drawn, lapWeight } = run
      replaceFile(join(folder, 'state.json'), JSON.stringify({ schema, seed: own, simulation: learned, episodes, mix: drawn, lapWeight, generation: generation + 1, record, layers, config }))
      // Last, because it says where a resumed run goes on.
      replaceFile(join(folder, 'population.bin'), packPopulation(generation + 1, drivers))
      report(line)
    }
  } finally {
    await pool.close()
  }
  return { generation, record, ticks, busySeconds: busy / 1000, wallSeconds: wall / 1000 }
}
