// The catalogue of what a blow can do to the car besides the dent. Part of the simulation. A new outcome is a new row and its show.
import type { CrashTier, HeightBand, Zone } from './collision.ts'
import { detail } from './random.ts'

// lensCracked: a crack across a lens. lensBroken: a dark lamp and shards. lampHanging: the unit comes out and hangs on its wire, still lit.
// endCracked, endBurst: the windscreen or the rear window. sideCracked, sideBurst: the windows of the flank that was hit.
// wingJam: the wing presses on the tyre. bentWheel: the arm too, so the car crabs. bentSteering: straight on is no longer straight. lostWheel: the corner drags on its brake disc.
// radiator: steam, and a few seconds later the engine stops for good. It is the crash's own, and no engine failure knows of it.
// The parts take a step each time: from fixed to loose, and from loose to gone.
export type HarmId = 'lensCracked' | 'lensBroken' | 'lampHanging' | 'endCracked' | 'endBurst' | 'sideCracked' | 'sideBurst'
  | 'wingJam' | 'flatTyre' | 'bentWheel' | 'bentSteering' | 'lostWheel' | 'radiator'
  | 'frontBumper' | 'rearBumper' | 'bonnet' | 'tailgate' | 'door' | 'mirror' | 'spoiler' | 'grille' | 'plate' | 'exhaust'
export type HarmGroup = 'lamps' | 'glass' | 'parts' | 'wheels' | 'engine'

export type HarmOutcome = {
  id: HarmId
  index: number
  bit: number                             // fixed for good
  group: HarmGroup
  zones: Partial<Record<Zone, number>>    // where on the car, and how much of its weight it has there
  weights: readonly [scrape: number, hit: number, crash: number, wreck: number]
  bands?: readonly HeightBand[]           // the heights at which it can happen, all if left out
  tall?: number                           // metres that the thing must reach up the car, unless the blow is a crash
  rare?: boolean
}

const ends = { front: 1, rear: 1, 'front-left': 1, 'front-right': 1, 'rear-left': 1, 'rear-right': 1 }
const panesOfEnds = { front: 1, rear: 1, roof: .8, 'front-left': .5, 'front-right': .5, 'rear-left': .5, 'rear-right': .5 }
const flanks = { left: 1, right: 1, 'front-left': .35, 'front-right': .35, 'rear-left': .5, 'rear-right': .5 }
const corners = { 'front-left': 1, 'front-right': 1, 'rear-left': 1, 'rear-right': 1 }
const facing: readonly HeightBand[] = ['bumper', 'body']

const row = (index: number, id: HarmId, group: HarmGroup, zones: HarmOutcome['zones'], weights: HarmOutcome['weights'], more: Partial<HarmOutcome> = {}): HarmOutcome =>
  ({ id, index, bit: 1 << index, group, zones, weights, ...more })

export const harmOutcomes: readonly HarmOutcome[] = [
  row(0, 'lensCracked', 'lamps', ends, [.35, 2, .5, 0], { bands: facing }),
  row(1, 'lensBroken', 'lamps', ends, [0, 1.6, 5, 5], { bands: facing }),
  row(2, 'lampHanging', 'lamps', ends, [0, .25, 1, 1], { bands: facing, rare: true }),
  row(3, 'endCracked', 'glass', panesOfEnds, [0, 1.2, 4, 1.5], { tall: .9 }),
  row(4, 'endBurst', 'glass', panesOfEnds, [0, 0, 1, 6]),
  row(5, 'sideCracked', 'glass', flanks, [0, 1.6, 1, .3], { tall: .9 }),
  row(6, 'sideBurst', 'glass', flanks, [0, 1, 6, 10], { tall: .9 }),
  row(7, 'frontBumper', 'parts', { front: 1, 'front-left': 1.2, 'front-right': 1.2, floor: .3 }, [0, 2, 3, 3]),
  row(8, 'rearBumper', 'parts', { rear: 1, 'rear-left': 1.2, 'rear-right': 1.2, floor: .3 }, [0, 2, 3, 3]),
  row(9, 'bonnet', 'parts', { front: 1, 'front-left': .7, 'front-right': .7, roof: .4 }, [0, .6, 2.5, 2.5]),
  row(10, 'tailgate', 'parts', { rear: 1, 'rear-left': .6, 'rear-right': .6, roof: .4 }, [0, .6, 2.5, 2.5]),
  row(11, 'door', 'parts', { left: 1, right: 1, 'front-left': .3, 'front-right': .3 }, [0, 1, 2.5, 3]),
  row(12, 'mirror', 'parts', { left: .8, right: .8, 'front-left': .5, 'front-right': .5, roof: .6 }, [0, 2, 2, 2], { tall: .9 }),
  row(13, 'spoiler', 'parts', { rear: .8, 'rear-left': .5, 'rear-right': .5, roof: 1 }, [0, .6, 2, 2], { tall: .9 }),
  row(14, 'grille', 'parts', { front: 1, 'front-left': .3, 'front-right': .3 }, [0, 1.5, 2, 2]),
  row(15, 'plate', 'parts', { rear: 1, 'rear-left': .3, 'rear-right': .3 }, [0, 2, 2, 2]),
  row(16, 'exhaust', 'parts', { rear: .8, 'rear-left': .6, 'rear-right': .6, floor: .7 }, [0, 1, 2, 2]),
  row(17, 'wingJam', 'wheels', { ...corners, left: .4, right: .4 }, [0, 1, 2.2, 1.6], { bands: facing }),
  row(18, 'flatTyre', 'wheels', { ...corners, left: .8, right: .8, floor: .5 }, [0, .5, 1.6, 1.6]),
  row(19, 'bentWheel', 'wheels', { ...corners, left: .8, right: .8, floor: .4 }, [0, .4, 1.8, 2]),
  row(20, 'bentSteering', 'wheels', { 'front-left': 1, 'front-right': 1, front: .6 }, [0, .3, 1.4, 1.2]),
  row(21, 'lostWheel', 'wheels', { ...corners, left: .35, right: .35 }, [0, 0, 0, 1.6], { rare: true }),
  row(22, 'radiator', 'engine', { front: 1, 'front-left': .35, 'front-right': .35 }, [0, 0, 2.6, 6], { bands: facing }),
]
export const harmBit = Object.fromEntries(harmOutcomes.map(({ id, bit }) => [id, bit])) as Record<HarmId, number>
export const harmsIn = (mask: number) => harmOutcomes.filter(({ bit }) => mask & bit)

// How many outcomes of each group a blow of each tier draws, and the weight of nothing at all.
const draws: Record<HarmGroup, { picks: readonly number[]; nothing: readonly number[] }> = {
  lamps: { picks: [1, 1, 1, 1], nothing: [1, 1.2, .3, .1] },
  glass: { picks: [0, 1, 1, 2], nothing: [1, 3, 2, .4] },
  parts: { picks: [0, 1, 2, 3], nothing: [1, 5, 2, 1] },
  wheels: { picks: [0, 1, 1, 2], nothing: [1, 12, 5, 2.5] },
  engine: { picks: [0, 0, 1, 1], nothing: [1, 1, 5, 3] },
}
export const harmGroups = Object.keys(draws) as HarmGroup[]

const ranks: Record<CrashTier, number> = { tap: -1, scrape: 0, hit: 1, crash: 2, wreck: 3 }
export type Strike = { zone: Zone; band: HeightBand; top: number; tier: CrashTier; seed: number }

// How likely an outcome is against the others of its group.
export function weightOf({ zones, weights, bands, tall = 0 }: HarmOutcome, { zone, band, top, tier }: Strike) {
  const rank = ranks[tier]
  if (rank < 0 || bands && !bands.includes(band) || rank < 2 && top < tall) return 0
  return weights[rank] * (zones[zone] ?? 0)
}

// Which outcomes a blow has, as a mask. The seed of a contact comes from the generator of the crashes, and every draw is a hash of it.
// So the damage takes no number from that generator, and it never changes what the obstacles do.
export function drawHarm(strike: Strike, groups: readonly HarmGroup[] = harmGroups) {
  const rank = ranks[strike.tier]
  let mask = 0
  if (rank < 0) return mask
  for (const group of groups) {
    const { picks, nothing } = draws[group]
    for (let pick = 0; pick < picks[rank]; pick++) {
      let sum = nothing[rank]
      for (const outcome of harmOutcomes) if (outcome.group === group && !(mask & outcome.bit)) sum += weightOf(outcome, strike)
      let left = detail(strike.seed, harmGroups.indexOf(group), 100 + pick) * sum - nothing[rank]
      if (left < 0) continue
      for (const outcome of harmOutcomes) {
        if (outcome.group !== group || mask & outcome.bit) continue
        left -= weightOf(outcome, strike)
        if (left >= 0) continue
        mask |= outcome.bit
        break
      }
    }
  }
  return mask
}
