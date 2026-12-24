// The catalogue of what the driver does once he is no longer at the wheel. Part of the simulation, next to the endings of a wreck and built
// the same way. A new event is a new row and its act in driver-acts.ts. It shares nothing with the outcomes of an engine failure.
import type { Rest } from './endings.ts'
import { detail } from './random.ts'

// throwAhead: out through the windscreen. throwSide: out through a side window of a car that rolls.
// daze: he sits up and shakes his head. staySitting: he has had enough. getUp: he gets up, unsteady on his legs.
export type DriverEventId = 'throwAhead' | 'throwSide' | 'daze' | 'staySitting' | 'getUp'
export type DriverGroup = 'throw' | 'after'

export type DriverEvent = {
  id: DriverEventId
  index: number
  bit: number                             // fixed for good
  group: DriverGroup
  weight: number                          // among those that may come at the same moment
  chance?: number                         // or how often it comes by itself, when its moment is there
  rests?: readonly Rest[]                 // how the wreck has to lie
  after: readonly (DriverGroup | DriverEventId)[] // what it may follow. Empty when he is still in the car
  lasts: readonly [number, number]        // seconds until the next one
  scene?: boolean                         // the camera cuts to him
  rare?: boolean
}

type More = Partial<DriverEvent>
const row = (index: number, id: DriverEventId, group: DriverGroup, weight: number, lasts: readonly [number, number], more: More = {}): DriverEvent =>
  ({ id, index, bit: 1 << index, group, weight, after: [], lasts, ...more })

const forever = [Infinity, Infinity] as const

export const driverEvents: readonly DriverEvent[] = [
  row(0, 'throwAhead', 'throw', 0, [4.2, 4.2], { chance: 1 / 8, rare: true, scene: true }),
  row(1, 'throwSide', 'throw', 0, [4.2, 4.2], { chance: 1 / 14, rare: true, scene: true }),
  row(2, 'daze', 'after', 1, [2.6, 3.4], { after: ['throw'] }),
  row(3, 'staySitting', 'after', 2, forever, { after: ['daze'] }),
  row(4, 'getUp', 'after', 3, forever, { after: ['daze'] }),
]
export const driverBit = Object.fromEntries(driverEvents.map(({ id, bit }) => [id, bit])) as Record<DriverEventId, number>
export const driverEventsIn = (mask: number) => driverEvents.filter(({ bit }) => mask & bit)

// Draw what he does next. `taken` are the events that he has had, and `plan` the ones that somebody asks for.
export function drawDriverEvent(follows: DriverEvent | undefined, rest: Rest | undefined, seed: number, slot: number, taken = 0, plan = 0): DriverEvent | undefined {
  const fits = (one: DriverEvent) => !(taken & one.bit) && (!one.rests || rest !== undefined && one.rests.includes(rest))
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
