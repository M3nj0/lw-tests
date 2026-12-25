// The file of a trained driver.
import type { DriverConfig } from './config.ts'
import { observationSize, observationVersion } from './observation.ts'
import { genomeSize, isPolicyName, outputs } from './policy.ts'
import { isScoreVersion } from './score.ts'

export type Training = {
  generation: number
  score: number
  time: number | null                     // seconds of the lap, or null for a car that did not finish
  seeds: number[]
  episodes?: 'robust'                     // it also learned and was judged on drives that begin or go differently
  mix?: Readonly<Record<string, number>>  // how many of those each driver of a generation had, by their kind
  lapWeight?: number                      // how many times the score of the plain lap counted, next to the mean of those drives
  simulation: string                      // the git commit whose physics it learned
}
export type Model = { schema: 1; observation: typeof observationVersion; layers: number[]; config: DriverConfig; weights: Float32Array; training: Training }

function check(sound: unknown, what: string): asserts sound {
  if (!sound) throw new Error(`Invalid driver model: ${what}`)
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

// Files from before there was a choice name no policy, or no version of the score.
export const withVersions = (config: Record<string, unknown>) => ({ policy: 'shift-events', ...config, ...isObject(config.score) ? { score: { version: 'score-v1', ...config.score } } : {} })

function validate(data: unknown) {
  check(isObject(data), 'not an object')
  const { schema, observation, layers, config, weights, training } = data
  check(schema === 1, `schema ${schema}`)
  check(observation === observationVersion, `observation ${observation}`)
  check(Array.isArray(layers) && layers.length > 1 && layers.every(size => Number.isInteger(size) && size > 0), 'layers')
  check(isObject(config) && isPolicyName(config.policy), `policy ${isObject(config) ? config.policy : config}`)
  check(isObject(config.score) && isScoreVersion(config.score.version), `score ${isObject(config.score) ? config.score.version : config.score}`)
  check(layers[0] === observationSize && layers[layers.length - 1] === outputs[config.policy], `layers ${layers.join('-')} for ${config.policy}`)
  check(Array.isArray(weights) && weights.length === genomeSize(layers) && weights.every(Number.isFinite), 'weights')
  check(['decisionTicks', 'steer', 'throttle', 'brake', 'handbrake', 'shiftCooldown'].every(key => Number.isFinite(config[key])) &&
    (config.policy !== 'gear-target' || Number.isFinite(config.gearMargin)) && isObject(config.gears) && Number.isInteger(config.gears.lowest) && Number.isInteger(config.gears.highest) &&
    Number.isInteger(config.decisionTicks) && Number(config.decisionTicks) > 0, 'config')
  check(isObject(training) && Number.isInteger(training.generation) && Number.isFinite(training.score) && (training.time === null || Number.isFinite(training.time)) &&
    Array.isArray(training.seeds) && training.seeds.every(Number.isFinite) && typeof training.simulation === 'string', 'training')
  return data as unknown as Omit<Model, 'weights'> & { weights: number[] }
}

export function encodeModel(model: Omit<Model, 'schema' | 'observation'>) {
  return JSON.stringify(validate({ schema: 1, observation: observationVersion, ...model, weights: Array.from(model.weights) }))
}

export function decodeModel(text: string): Model {
  const file: unknown = JSON.parse(text)
  const data = validate(isObject(file) && isObject(file.config) ? { ...file, config: withVersions(file.config) } : file)
  return { ...data, weights: Float32Array.from(data.weights) }
}
