import { bit, failureParam } from './failure.ts'

// Outcomes of the same failure that react to each other. A combo never changes which
// outcomes are drawn. Its roll is a hash of the failure seed, not a number of the generator.

// Bit positions. They are fixed for good.
const ids = ['oilFire', 'machineGun', 'smokeRings', 'pressureCooker', 'fuse', 'torch', 'exhaustCannon', 'fireOut', 'pistonShot'] as const
export type ComboId = typeof ids[number]

export type Combo = {
  id: ComboId
  index: number
  bit: number
  needs: number      // every one of these outcomes
  spark: number      // and at least one of these, unless it is 0
  chance: number     // how often it plays when its outcomes are there
  replaces: number   // outcomes whose own show it plays itself
}

export const comboBit = Object.fromEntries(ids.map((id, i) => [id, 1 << i])) as Record<ComboId, number>

// The fixed details of combo `i` come from slot `comboSlot + i` of the failure seed. The outcomes use the first ones.
export const comboSlot = 32

const fires = bit.backfireBlast | bit.exhaustDrop | bit.engineFire | bit.hollywood | bit.bonnetBlast
  | bit.engineEject | bit.fireTrails | bit.tankBlast

function combo(id: ComboId, chance: number, needs: number, { spark = 0, replaces = 0 } = {}): Combo {
  return { id, index: ids.indexOf(id), bit: comboBit[id], needs, spark, chance, replaces }
}

// In index order.
export const combos: readonly Combo[] = [
  combo('oilFire', .6, bit.rodThrow, { spark: fires }),
  combo('machineGun', .6, bit.limp | bit.exhaustDrop),
  combo('smokeRings', .6, bit.backfireBlast | bit.smokeScreen),
  combo('pressureCooker', .6, bit.geyser | bit.bonnetPop, { replaces: bit.geyser | bit.bonnetPop }),
  combo('fuse', .25, bit.tankBlast, { spark: bit.fireTrails | bit.exhaustDrop }),
  combo('torch', .6, bit.bonnetPop | bit.engineFire, { replaces: bit.bonnetPop }),
  combo('exhaustCannon', .6, bit.backfireBlast | bit.exhaustDrop, { replaces: bit.exhaustDrop }),
  combo('fireOut', .6, bit.engineFire | bit.geyser, { replaces: bit.engineFire | bit.geyser }),
  combo('pistonShot', .6, bit.rodThrow | bit.bonnetPop),
]

export function combosIn(mask: number) {
  return combos.filter(entry => mask & entry.bit)
}

// The combos that a new event sets off. `fresh` holds the outcomes of the event and `mask` all of the drive so far.
export function pickCombos(mask: number, fresh: number, seed: number) {
  return combos.reduce((picked, { index, bit: one, needs, spark, chance }) => {
    const complete = (mask & needs) === needs && (!spark || (mask & spark) !== 0) && (fresh & (needs | spark)) !== 0
    return complete && failureParam(seed, comboSlot + index, 0) < chance ? picked | one : picked
  }, 0)
}

// Timing that a combo shares with the show of its ingredient, in seconds.
export const oilFlood = 4.5   // how long the sump pours when its oil burns
export const ringsEnd = 1.9   // when the smoke screen starts, once the rings have gone
