// How one generation of drivers makes the next. Pure: every random number comes from the seed of the run and the generation.
import { scramble } from '../../src/game/random.ts'

export const evolution = {
  parents: .2,                            // share of a generation that has children
  elite: 4,                               // the best ones go on unchanged
  crossover: .5,                          // chance that a child has two parents
  weights: .5,                            // the first ones lie between minus and plus this
  step: { start: .15, least: .01, most: .5, change: .2 }, // size of a mutation, and how fast the size itself changes
  near: { least: .01, most: .15 },        // sizes of the first mutations of a trained driver
}

export function createRandom(...parts) {
  let state = 0
  for (const part of parts) state = Math.floor(scramble((state ^ part) + 0x9E3779B9 | 0) * 4294967296)
  const next = () => scramble(state = state + 0x6D2B79F5 | 0)
  return {
    next,
    below: count => Math.floor(next() * count),
    normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
  }
}

// The seed of a drive. The validation of a champion uses the slots above 0.
export const driveSeed = (seed, generation, slot = 0) => Math.floor(createRandom(seed, generation, 1000 + slot).next() * 4294967296)

export function firstGeneration(count, size, seed) {
  const random = createRandom(seed, 0, 1)
  return {
    genomes: Array.from({ length: count }, () => Float32Array.from({ length: size }, () => (2 * random.next() - 1) * evolution.weights)),
    steps: new Float64Array(count).fill(evolution.step.start),
  }
}

// A trained driver, a few times as it is and otherwise mutated by steps of very different size, because nobody knows how much it bears.
export function generationFrom(weights, count, seed) {
  const random = createRandom(seed, 0, 1), { least, most } = evolution.near
  const steps = Float64Array.from({ length: count }, () => least * (most / least) ** random.next())
  return { genomes: Array.from(steps, (step, i) => Float32Array.from(weights, weight => i < evolution.elite ? weight : weight + step * random.normal())), steps }
}

export function nextGeneration({ genomes, steps }, scores, seed, generation) {
  const random = createRandom(seed, generation, 2), { step } = evolution
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b)
  const parents = order.slice(0, Math.max(2, Math.round(evolution.parents * genomes.length))), elite = order.slice(0, evolution.elite)
  const children = elite.map(i => genomes[i]), sizes = elite.map(i => steps[i])
  while (children.length < genomes.length) {
    const one = parents[random.below(parents.length)], two = random.next() < evolution.crossover ? parents[random.below(parents.length)] : one
    const size = Math.max(step.least, Math.min(step.most, Math.sqrt(steps[one] * steps[two]) * Math.exp(step.change * random.normal())))
    children.push(genomes[one].map((weight, i) => (two === one || random.next() < .5 ? weight : genomes[two][i]) + size * random.normal()))
    sizes.push(size)
  }
  return { genomes: children, steps: Float64Array.from(sizes) }
}
