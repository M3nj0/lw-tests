// The catalogue of what happens to a wreck once the crash is over. Part of the simulation. A new ending is a new row, its deed in wreck.ts
// if it changes the car, and its show. It belongs to the crashes and shares nothing with the outcomes of an engine failure.
import { detail } from './random.ts'

// square: head-on or tail-on into something that holds, at the speed of a wreck. embed: stuck in a wall.
// stunt: thrown into a roll that does not end on its wheels. rolled: it came down on its roof or its side in any other way.
// lostWheel: at speed. radiator: burst by the blow of a wreck.
export type Cause = 'square' | 'embed' | 'stunt' | 'rolled' | 'lostWheel' | 'radiator'
export type Rest = 'roof' | 'side' | 'wheels' | 'embedded'

// wheelSpin: a wheel in the air goes on turning. hubcap: it rolls away, circles and falls flat. ticking: hot metal ticks and steams.
// horn: it sticks until it dies. flicker: the lamps flicker and go out. dropOpen: a door or the tailgate drops open.
// lastPart: one more part falls off after a pause. puddle: something runs out under the car.
export type EndingId = 'wheelSpin' | 'hubcap' | 'ticking' | 'horn' | 'flicker' | 'dropOpen' | 'lastPart' | 'puddle'
export type EndingGroup = 'quiet'
// What the car must still have.
export type Need = 'lamp' | 'flap' | 'part'

export type Ending = {
  id: EndingId
  index: number
  bit: number                             // fixed for good
  group: EndingGroup
  weight: number
  rests: readonly Rest[]                  // how the wreck has to lie
  causes?: readonly Cause[]               // which crashes have it, all if left out
  needs?: Need
  after: readonly (EndingGroup | EndingId)[] // what it may follow. Any ending may come first unless `only` says that it has to follow
  only?: boolean
  wait: readonly [number, number]         // seconds until it begins, from the moment the wreck lies still or from the ending that it follows
  then: number                            // the chance that another one follows it
  rare?: boolean
}

const anywhere: readonly Rest[] = ['roof', 'side', 'wheels', 'embedded']
const quiet = (index: number, id: EndingId, weight: number, rests: readonly Rest[], more: Partial<Ending> = {}): Ending =>
  ({ id, index, bit: 1 << index, group: 'quiet', weight, rests, after: ['quiet'], wait: [.3, 1], then: .6, ...more })

export const endings: readonly Ending[] = [
  quiet(0, 'wheelSpin', 6, ['roof', 'side'], { wait: [0, 0], then: .85 }),
  quiet(1, 'hubcap', 4, ['roof', 'side', 'wheels'], { wait: [.1, .5] }),
  quiet(2, 'ticking', 4, anywhere),
  quiet(3, 'horn', 3, anywhere, { wait: [.2, .6], then: .45 }),
  quiet(4, 'flicker', 3, anywhere, { needs: 'lamp' }),
  quiet(5, 'dropOpen', 3, ['roof', 'side', 'wheels'], { needs: 'flap', wait: [.8, 1.8] }),
  quiet(6, 'lastPart', 4, anywhere, { needs: 'part', wait: [1.4, 3] }),
  quiet(7, 'puddle', 3, anywhere),
]
export const endingBit = Object.fromEntries(endings.map(({ id, bit }) => [id, bit])) as Record<EndingId, number>
export const endingsIn = (mask: number) => endings.filter(({ bit }) => mask & bit)

export type Scene = { rest: Rest; cause?: Cause; has(need: Need): boolean }

export function allowed({ rests, causes, needs }: Ending, { rest, cause, has }: Scene) {
  return rests.includes(rest) && (!causes || cause !== undefined && causes.includes(cause)) && (!needs || has(needs))
}

// Draw one ending, the first of a wreck or the one that follows another. `taken` are the ones that it has had. The seed comes from the
// generator of the crashes, and every draw is a hash of it, so an ending takes no number from the obstacles.
export function drawEnding(scene: Scene, seed: number, slot: number, taken = 0, follows?: Ending): Ending | undefined {
  const weigh = (one: Ending) => {
    if (taken & one.bit || !allowed(one, scene)) return 0
    if (follows ? !one.after.includes(follows.group) && !one.after.includes(follows.id) : one.only) return 0
    return one.weight
  }
  let left = detail(seed, 70 + slot, 0) * endings.reduce((sum, one) => sum + weigh(one), 0)
  return endings.find(one => {
    const weight = weigh(one)
    return weight > 0 && (left -= weight) < 0
  })
}
