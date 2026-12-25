// npm run ai:train -- --run <name> [--population 256] [--generations 500] [--workers N] [--seed 1] [--policy gear-target|shift-events] [--score score-v1|score-v2] [--episodes lap|robust] [--mix 1,1,1] [--lap-weight 1] [--stay-on-road] [--from model.json] [--resume]
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { decodeModel } from '../../src/game/ai/model.ts'
import { train } from './trainer.mjs'
import { describe, folderOf, mixFrom, numberFrom, readOptions } from './runs.mjs'

function commit() {
  try {
    return execFileSync('git', ['describe', '--always', '--dirty', '--abbrev=12', '--exclude=*'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

try {
  const options = readOptions(['run', 'population', 'generations', 'workers', 'seed', 'policy', 'score', 'episodes', 'mix', 'lap-weight', 'from'], ['resume', 'stay-on-road']), folder = folderOf(options.run)
  if (options.resume && ['population', 'seed', 'policy', 'score', 'episodes', 'mix', 'lap-weight', 'from', 'stay-on-road'].some(name => options[name])) throw new Error('A resumed run keeps its population, its seed, its policy, its score, its episodes, its weights and its rules')
  let stopping = false
  process.on('SIGINT', () => {
    if (stopping) process.exit(130)
    stopping = true
    console.log('Stopping after this generation. Press Ctrl+C again to stop now.')
  })
  const { ticks, busySeconds, wallSeconds, generation, record } = await train({
    folder, resume: options.resume, policy: options.policy, score: options.score, episodes: options.episodes, mix: options.mix && mixFrom(options.mix), lapWeight: numberFrom(options['lap-weight'], 'lap-weight'), stayOnRoad: options['stay-on-road'], from: options.from && decodeModel(readFileSync(options.from, 'utf8')), simulation: commit(), stopped: () => stopping, report: line => console.log(describe(line)),
    population: numberFrom(options.population, 'population', 256), generations: numberFrom(options.generations, 'generations', 500),
    workers: numberFrom(options.workers, 'workers', availableParallelism()), seed: numberFrom(options.seed, 'seed', 1),
  })
  console.log(`Stopped before generation ${generation}. Best mean score ${record.toFixed(1)}. Results in ${folder}`)
  if (ticks) console.log(`${Math.round(ticks / busySeconds)} ticks per second and core, ${Math.round(ticks / busySeconds / 120)} times real time. ${Math.round(ticks / wallSeconds)} ticks per second in all.`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
