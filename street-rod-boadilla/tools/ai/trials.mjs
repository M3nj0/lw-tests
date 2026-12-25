// Drives that begin or go differently from the plain lap, and what a driver makes of them. Pure: every random number comes from the seed.
import { stayOnRoad } from '../../src/game/ai/config.ts'
import { idleFrame } from '../../src/game/ai/session.ts'
import { tickSeconds } from '../../src/game/clock.ts'
import { createRandom } from './evolution.mjs'

export const kinds = ['standing', 'rolling', 'scare']
export const each = 32                    // drives of each kind in the suite
const least = 200                         // metres left to drive from the last start
const lastMetres = 60                     // before the finish, where the car must still be on the road
const kmh = { least: 40, most: 160 }, widest = .6, turned = 15 * Math.PI / 180
const scares = { count: 3, from: 60, before: 100, least: .4, most: .9 } // metres after the start and before the finish, and seconds

const between = (random, least, most) => least + (most - least) * random.next()
const side = random => random.next() < .5 ? -1 : 1

function drawStart(random, route, speed, spot, branch) {
  return {
    branch, distance: spot * (route.branches[branch].length - least),
    aside: between(random, -widest, widest), turned: between(random, -turned, turned), speed,
  }
}

function drawScare(random) {
  const held = { ...idleFrame, steer: side(random) }
  return [{ ...held, throttle: true }, { ...held, brake: true }, { ...held, steer: random.below(3) - 1, handbrake: true }][random.below(3)]
}

// `spot` is a place on the route from 0 to 1. The three scares of a drive come one in each third of it.
export function drawTrial(random, route, kind, spot = random.next(), branch = random.below(route.branches.length)) {
  const seed = random.below(4294967296)
  if (kind === 'standing') return { kind, seed, trial: { start: drawStart(random, route, 0, spot, branch) } }
  if (kind === 'rolling') return { kind, seed, trial: { start: drawStart(random, route, between(random, kmh.least, kmh.most) / 3.6, spot, branch) } }
  const way = Math.min(...route.branches.map(({ length }) => length)) - scares.from - scares.before
  return { kind, seed, trial: { scares: Array.from({ length: scares.count }, (_, i) => ({
    metre: scares.from + way * (i + random.next()) / scares.count, seconds: between(random, scares.least, scares.most), held: drawScare(random),
  })) } }
}

// The same drives for the same number. The starts lie evenly over the whole route, and take turns with its branches.
export function drawSuite(route, number = 1) {
  return kinds.flatMap((kind, k) => {
    const random = createRandom(number, k, 3)
    return Array.from({ length: each }, (_, i) => drawTrial(random, route, kind, (i + random.next()) / each, i % route.branches.length))
  })
}

export const oneOfEach = Object.freeze({ standing: 1, rolling: 1, scare: 1 })
export const isMix = mix => Object.keys(mix).join() === kinds.join() && Object.values(mix).every(count => Number.isInteger(count) && count >= 0) && Object.values(mix).some(Boolean)

// What every driver of a generation has to cope with besides the plain lap: so many drives of each kind, new ones for each generation.
export const drawGeneration = (route, seed, generation, mix = oneOfEach) => kinds.flatMap((kind, k) =>
  Array.from({ length: mix[kind] }, (_, i) => drawTrial(createRandom(seed, generation, 2000 + k + kinds.length * i), route, kind)))

// How far beyond the edge of the road the car is over the last metres. Undefined for a car that never got there.
export function watchFinish(route) {
  let sum = 0, weight = 0, most = 0
  return {
    witness({ speed }, _, { branch, distance, offset }) {
      if (distance < route.branches[branch].length - lastMetres) return
      const beyond = Math.max(0, offset - route.rightAt(branch, distance), -offset - route.leftAt(branch, distance))
      // By the metre and not by the second.
      sum += beyond * speed
      weight += speed
      most = Math.max(most, beyond)
    },
    offRoad: () => weight ? { mean: sum / weight, most } : undefined,
  }
}

const mean = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null
const median = list => list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : null

export function countEndings(results) {
  const endings = {}
  for (const { ending } of results) endings[ending] = (endings[ending] ?? 0) + 1
  return endings
}

// The metres that the car drives with its centre as far beside the road as `--stay-on-road` forbids, wherever that rule counts or not.
export function watchRoad(route) {
  let metres = 0
  return {
    witness({ point, speed }, _, place) { if (route.beyondRoad(point, place) > stayOnRoad.metres) metres += speed * tickSeconds },
    metres: () => metres,
  }
}

// The plain lap, and then every drive of a suite, as jobs of the pool.
export const jobsOf = (genome, seed, trials) => [{ genome, seed }, ...trials.map(({ seed, trial }) => ({ genome, seed, trial }))]

// `results` holds the plain lap and then one result for each drive.
export function summarize(trials, [lap, ...results]) {
  return {
    lap: { ending: lap.ending, time: lap.time ?? null, score: lap.score, offRoad: lap.offRoad?.most ?? null, beside: lap.beside },
    kinds: Object.fromEntries(kinds.map(kind => {
      const own = results.filter((_, i) => trials[i].kind === kind), finished = own.filter(({ time }) => time !== undefined)
      return [kind, {
        drives: own.length, finished: finished.length, time: median(finished.map(({ time }) => time)), score: mean(own.map(({ score }) => score)),
        endings: countEndings(own), offRoad: mean(own.flatMap(({ offRoad }) => offRoad?.mean ?? [])),
      }]
    })),
    score: mean(results.map(({ score }) => score)),
  }
}
