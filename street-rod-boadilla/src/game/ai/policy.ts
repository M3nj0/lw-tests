// A small neural network that turns an observation into a frame.
import { tickSeconds } from '../clock.ts'
import type { Gear } from '../course.ts'
import { driverConfig, type DriverConfig, type PolicyName } from './config.ts'
import { observationSize } from './observation.ts'
import type { Frame } from './session.ts'

// Steer, throttle, brake and handbrake. Then the wanted gear, or a vote each for shifting down, holding the gear and shifting up.
export const outputs: Readonly<Record<PolicyName, number>> = { 'gear-target': 5, 'shift-events': 7 }
export const isPolicyName = (name: unknown): name is PolicyName => typeof name === 'string' && Object.hasOwn(outputs, name)
export const layersOf = ({ hidden, policy }: Pick<DriverConfig, 'hidden' | 'policy'> = driverConfig) => [observationSize, ...hidden, outputs[policy]]
// Each neuron has a weight for every input, and then its bias.
export const genomeSize = (layers: readonly number[]) => layers.slice(1).reduce((sum, size, i) => sum + size * (layers[i] + 1), 0)

export function createNetwork(layers: readonly number[], genome: ArrayLike<number>) {
  if (genome.length !== genomeSize(layers)) throw new Error(`A network of ${layers.join('-')} needs ${genomeSize(layers)} weights, not ${genome.length}`)
  const values = layers.map(size => new Float32Array(size))
  return (input: ArrayLike<number>) => {
    values[0].set(input)
    let at = 0
    for (let layer = 1; layer < layers.length; layer++) {
      const from = values[layer - 1], to = values[layer]
      for (let i = 0; i < to.length; i++) {
        let sum = 0
        for (let j = 0; j < from.length; j++) sum += genome[at++] * from[j]
        to[i] = Math.tanh(sum + genome[at++])
      }
    }
    return values[values.length - 1]
  }
}

// Turns an output of -1 to 1 into a gear, the lowest to the highest in equal steps with half a step at each end.
// Near the boundary of two gears it stays with the one it had.
export function createGearTarget({ gears: { lowest, highest }, gearMargin }: Pick<DriverConfig, 'gears' | 'gearMargin'> = driverConfig) {
  const half = (highest - lowest) / 2, reach = .5 + gearMargin * half
  let wanted: number | undefined
  return (output: number) => {
    const exact = lowest + half * (1 + output)
    wanted ??= Math.round(exact)
    while (exact > wanted + reach) wanted++
    while (exact < wanted - reach) wanted--
    return wanted
  }
}

const vote = ([down, hold, up]: number[]) => up > hold && up >= down ? 1 : down > hold ? -1 : 0

export function createPolicy(genome: ArrayLike<number>, config: DriverConfig = driverConfig, layers: readonly number[] = layersOf(config)) {
  if (layers[layers.length - 1] !== outputs[config.policy]) throw new Error(`A ${config.policy} driver needs ${outputs[config.policy]} outputs, not ${layers[layers.length - 1]}`)
  const think = createNetwork(layers, genome), { lowest, highest } = config.gears
  const target = config.policy === 'gear-target' ? createGearTarget(config) : undefined
  let rest = 0
  // Call it once for each decision. Its shift belongs to the first tick of the decision only.
  return (seen: ArrayLike<number>, gear: Gear): Frame => {
    const [steer, throttle, brake, handbrake, ...gearbox] = think(seen)
    const frame: Frame = {
      steer: steer < -config.steer ? -1 : steer > config.steer ? 1 : 0,
      throttle: throttle > config.throttle, brake: brake > config.brake, handbrake: handbrake > config.handbrake, clutch: false,
    }
    rest -= config.decisionTicks * tickSeconds
    const way = target ? Math.sign(target(gearbox[0]) - gear) : vote(gearbox), next = gear + way
    if (way && rest <= 1e-9 && next >= lowest && next <= highest) {
      frame.shift = next as Gear
      rest = config.shiftCooldown
    }
    return frame
  }
}
export type Policy = ReturnType<typeof createPolicy>
