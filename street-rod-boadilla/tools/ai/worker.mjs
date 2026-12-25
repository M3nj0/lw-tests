// Drives the genomes that the trainer sends. It builds the world once.
import { parentPort, workerData } from 'node:worker_threads'
import { runEpisode } from '../../src/game/ai/episode.ts'
import { createPolicy } from '../../src/game/ai/policy.ts'
import { createRoute } from '../../src/game/ai/route.ts'
import { loadWorld } from './node-world.mjs'

const { config, layers } = workerData
const world = await loadWorld(), route = createRoute(world.track, world.terrain)

parentPort.on('message', jobs => {
  const from = performance.now()
  const results = jobs.map(({ id, genome, seed }) => ({ id, ...runEpisode(world, route, createPolicy(genome, config, layers), seed, config) }))
  parentPort.postMessage({ results, busy: performance.now() - from })
})
parentPort.postMessage('ready')
