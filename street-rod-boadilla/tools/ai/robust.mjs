// npm run ai:robust -- [--model src/game/ai/models/track-1.json] [--suite 1] [--workers N]
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { stayOnRoad } from '../../src/game/ai/config.ts'
import { decodeModel } from '../../src/game/ai/model.ts'
import { createRoute } from '../../src/game/ai/route.ts'
import { loadWorld } from './node-world.mjs'
import { createPool } from './pool.mjs'
import { numberFrom, readOptions } from './runs.mjs'
import { drawSuite, jobsOf, summarize } from './trials.mjs'

const champion = fileURLToPath(new URL('../../src/game/ai/models/track-1.json', import.meta.url))
const show = (value, unit, digits = 2) => value === null ? '-' : `${value.toFixed(digits)} ${unit}`

try {
  const options = readOptions(['model', 'suite', 'workers']), path = options.model ?? champion
  const { weights, config, layers } = decodeModel(readFileSync(path, 'utf8')), world = await loadWorld()
  const trials = drawSuite(createRoute(world.track, world.terrain), numberFrom(options.suite, 'suite', 1))
  const pool = await createPool(numberFrom(options.workers, 'workers', availableParallelism()), { layers, config })
  const { results } = await pool.run(jobsOf(weights, 1, trials))
  await pool.close()
  const { lap, kinds, score } = summarize(trials, results)
  console.log(path)
  console.log(`lap       ${lap.ending} in ${show(lap.time, 's', 3)}, at most ${show(lap.offRoad, 'm')} off the road in the last 60 m, ${show(lap.beside, 'm', 1)} driven more than ${stayOnRoad.metres} m beyond the edge`)
  for (const [kind, { drives, finished, time, endings, offRoad }] of Object.entries(kinds)) {
    const out = Object.entries(endings).sort((a, b) => b[1] - a[1]).map(([ending, count]) => `${ending} ${count}`).join(', ')
    console.log(`${kind.padEnd(9)} finished ${finished} of ${drives}, median ${show(time, 's')}, on average ${show(offRoad, 'm')} off the road in the last 60 m  (${out})`)
  }
  console.log(`mean score ${score.toFixed(1)}, on the scale of a whole route, by ${config.score.version}`)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
