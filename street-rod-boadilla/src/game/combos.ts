import { failureParam } from './failure.ts'

// Outcomes of the same failure that react to each other. A combo never changes which
// outcomes are drawn. Its roll is a hash of the failure seed, not a number of the generator.

export type ComboId = string

export type Combo = {
  id: ComboId
  index: number
  bit: number
  needs: number      // every one of these outcomes
  spark: number      // and at least one of these, unless it is 0
  chance: number     // how often it plays when its outcomes are there
  replaces: number   // outcomes whose own show it plays itself
}

// The fixed details of combo `i` come from slot `comboSlot + i` of the failure seed. The outcomes use the first ones.
export const comboSlot = 32

// In index order.
export const combos: readonly Combo[] = []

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
