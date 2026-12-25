// The catalogue of what the driver does once he is no longer at the wheel. Part of the simulation, next to the endings of a wreck and built
// the same way. A new event is a new row and its act in driver-acts.ts. It shares nothing with the outcomes of an engine failure.
import type { Rest } from './endings.ts'
import { detail } from './random.ts'

// throwAhead: out through the windscreen. throwSide: out through a side window of a car that rolls.
// daze: he sits up and shakes his head. staySitting: he has had enough. getUp: he gets up, unsteady on his legs.
// stepOut, climbOut, crawlOut, tailgateOut: his ways out of a wreck on its wheels, its side, its roof and in a wall.
// handsOnHelmet: he cannot believe it. kick: he kicks the car, and something falls off. sitOnKerb: he shrugs and sits down on the nearest kerb.
// throwHelmet: he throws it on the ground. wave: all is well.
// runClear: he runs from a car that burns. walkAway: he walks, and does not look back when it explodes. backForHelmet: he loses it on the run
// and goes back for it. caughtByBlast: he is too near, and it throws him ahead into a roll. He gets up black and smoking.
export type DriverEventId = 'throwAhead' | 'throwSide' | 'daze' | 'staySitting' | 'getUp' | 'stepOut' | 'climbOut' | 'crawlOut' | 'tailgateOut'
  | 'handsOnHelmet' | 'kick' | 'sitOnKerb' | 'throwHelmet' | 'wave' | 'runClear' | 'walkAway' | 'backForHelmet' | 'caughtByBlast'
export type DriverGroup = 'throw' | 'after' | 'exit' | 'reaction' | 'escape' | 'blast'

export type DriverEvent = {
  id: DriverEventId
  index: number
  bit: number                             // fixed for good
  group: DriverGroup
  weight: number                          // among those that may come at the same moment
  chance?: number                         // or how often it comes by itself, when its own moment is there
  rests?: readonly Rest[]                 // how the wreck has to lie
  after: readonly (DriverGroup | DriverEventId)[] // what it may follow. Empty when he is still in the car
  lasts: readonly [number, number]        // seconds until the next one
  out?: number                            // seconds after which he is out of the car, and may run
  near?: boolean                          // only next to the car, and only while something can still fall off it
  rare?: boolean
}

type More = Partial<DriverEvent>
const row = (index: number, id: DriverEventId, group: DriverGroup, weight: number, lasts: readonly [number, number], more: More = {}): DriverEvent =>
  ({ id, index, bit: 1 << index, group, weight, after: [], lasts, ...more })

const forever = [Infinity, Infinity] as const

export const driverEvents: readonly DriverEvent[] = [
  row(0, 'throwAhead', 'throw', 0, [4.2, 4.2], { chance: 1 / 8, rare: true }),
  row(1, 'throwSide', 'throw', 0, [4.2, 4.2], { chance: 1 / 14, rare: true }),
  row(2, 'daze', 'after', 1, [2.6, 3.4], { after: ['throw'] }),
  row(3, 'staySitting', 'after', 2, forever, { after: ['daze'] }),
  row(4, 'getUp', 'after', 3, [4.6, 4.6], { after: ['daze'] }),
  row(5, 'stepOut', 'exit', 1, [4.4, 4.4], { rests: ['wheels'], out: 1.75 }),
  row(6, 'climbOut', 'exit', 1, [5.4, 5.4], { rests: ['side'], out: 3.05 }),
  row(7, 'crawlOut', 'exit', 1, [6.2, 6.2], { rests: ['roof'], out: 3.5 }),
  row(8, 'tailgateOut', 'exit', 1, [5.4, 5.4], { rests: ['embedded'], out: 2.75 }),
  row(9, 'handsOnHelmet', 'reaction', 3, [4.6, 5.6], { after: ['exit', 'getUp', 'escape', 'blast'] }),
  row(10, 'kick', 'reaction', 3, [6, 6], { after: ['exit', 'handsOnHelmet'], near: true }),
  row(11, 'sitOnKerb', 'reaction', 2, forever, { after: ['exit', 'getUp', 'escape', 'blast', 'reaction'] }),
  row(12, 'throwHelmet', 'reaction', 2, [4.4, 4.4], { after: ['exit', 'getUp', 'escape', 'blast', 'reaction'] }),
  row(13, 'wave', 'reaction', 1.5, forever, { after: ['exit', 'getUp', 'escape', 'blast', 'reaction'] }),
  row(14, 'runClear', 'escape', 0, [4.4, 5], { after: ['exit', 'after', 'reaction'], chance: 1 }),
  row(15, 'walkAway', 'escape', 0, [7.4, 7.4], { after: ['exit'], chance: 1 / 8, rare: true }),
  row(16, 'backForHelmet', 'escape', 0, [7.6, 7.6], { after: ['exit'], chance: 1 / 8, rare: true }),
  row(17, 'caughtByBlast', 'blast', 0, [7.2, 7.2], { after: ['exit', 'escape', 'reaction'], chance: 1 / 8, rare: true }),
]
export const driverBit = Object.fromEntries(driverEvents.map(({ id, bit }) => [id, bit])) as Record<DriverEventId, number>
export const driverEventsIn = (mask: number) => driverEvents.filter(({ bit }) => mask & bit)

// Draw what he does next. `taken` are the events that he has had, and `plan` the ones that somebody asks for.
export function drawDriverEvent(follows: DriverEvent | undefined, rest: Rest | undefined, seed: number, slot: number, taken = 0, plan = 0, near = true): DriverEvent | undefined {
  const fits = (one: DriverEvent) => !(taken & one.bit) && one.chance === undefined && (near || !one.near) && (!one.rests || rest !== undefined && one.rests.includes(rest))
    && (follows ? one.after.includes(follows.group) || one.after.includes(follows.id) : !one.after.length)
  let left = 0
  for (const one of driverEvents) {
    if (!fits(one)) continue
    if (plan & one.bit) return one
    left += one.weight
  }
  left *= detail(seed, 120 + slot, 0)
  for (const one of driverEvents) if (one.weight && fits(one) && (left -= one.weight) < 0) return one
}
