import { bit, failureMoment, failureParam } from './failure.ts'

// Outcomes of the same failure that react to each other. A combo never changes which
// outcomes are drawn. Its roll is a hash of the failure seed, not a number of the generator.

// Bit positions. They are fixed for good.
const ids = ['oilFire', 'machineGun', 'smokeRings', 'pressureCooker', 'fuse', 'torch', 'exhaustCannon', 'fireOut', 'pistonShot', 'falseAlarm', 'returnToSender'] as const
export type ComboId = typeof ids[number]

export type Combo = {
  id: ComboId
  index: number
  bit: number
  needs: number      // every one of these outcomes. 0 for a combo that has a rule of its own
  spark: number      // and at least one of these, unless it is 0
  chance: number     // how often it plays when its outcomes are there
  from: number       // the lowest severity at which it plays
  replaces: number   // outcomes whose own show it plays itself
}

export const comboBit = Object.fromEntries(ids.map((id, i) => [id, 1 << i])) as Record<ComboId, number>

// The fixed details of combo `i` come from slot `comboSlot + i` of the failure seed. The outcomes use the first ones.
export const comboSlot = 32

const fires = bit.backfireBlast | bit.exhaustDrop | bit.engineFire | bit.hollywood | bit.bonnetBlast
  | bit.engineEject | bit.fireTrails | bit.tankBlast

function combo(id: ComboId, chance: number, needs: number, { spark = 0, from = 0, replaces = 0 } = {}): Combo {
  return { id, index: ids.indexOf(id), bit: comboBit[id], needs, spark, chance, from, replaces }
}

// In index order.
export const combos: readonly Combo[] = [
  combo('oilFire', .85, bit.rodThrow, { spark: fires }),
  combo('machineGun', .85, bit.limp | bit.exhaustDrop),
  combo('smokeRings', .85, bit.backfireBlast | bit.smokeScreen),
  combo('pressureCooker', .85, bit.geyser | bit.bonnetPop, { replaces: bit.geyser | bit.bonnetPop }),
  combo('fuse', .5, bit.tankBlast, { spark: bit.fireTrails | bit.exhaustDrop }),
  combo('torch', .85, bit.bonnetPop | bit.engineFire, { replaces: bit.bonnetPop }),
  combo('exhaustCannon', .85, bit.backfireBlast | bit.exhaustDrop, { from: .35, replaces: bit.exhaustDrop }),
  combo('fireOut', .85, bit.engineFire | bit.geyser, { replaces: bit.engineFire | bit.geyser }),
  combo('pistonShot', .85, bit.rodThrow | bit.bonnetPop),
  combo('falseAlarm', .1, 0),
  combo('returnToSender', .5, bit.engineEject, { spark: bit.bonnetBlast | bit.broadside | bit.seize }),
]

export function combosIn(mask: number) {
  return combos.filter(entry => mask & entry.bit)
}

// The combos that a new event sets off. `fresh` holds the outcomes of the event and `mask` all of the drive so far.
export function pickCombos(mask: number, fresh: number, seed: number, severity = 1) {
  return combos.reduce((picked, { index, bit: one, needs, spark, chance, from }) => {
    const complete = severity >= from && (mask & needs) === needs && (!spark || (mask & spark) !== 0) && (fresh & (needs | spark)) !== 0
    return complete && failureParam(seed, comboSlot + index, 0) < chance ? picked | one : picked
  }, 0)
}

// Whether a failure hides behind a harmless puff first. Only the first failure of a drive can,
// if it is serious, and never one that leaves the engine running. The roll is a hash of the generator's state, which stays as it is.
export function cryWolf(rng: number, mask: number, before: number, severity: number) {
  const { index, chance } = combos[ids.indexOf('falseAlarm')]
  return !before && severity >= .35 && !(mask & bit.limp) && failureParam(rng, comboSlot + index, 0) < chance
}

// How fast the engine leaves the car, and the moment at which it comes down on the roof.
export function engineClimb(seed: number) { return 10 + 2 * failureParam(seed, 12, 0) }
export function returnMoment(mask: number, seed: number) {
  const climb = engineClimb(seed), higher = 1.1 // metres from the engine bay to where it lies on the roof
  return failureMoment(mask, seed, 'engineEject') + (climb + Math.sqrt(climb ** 2 - 2 * 9.81 * higher)) / 9.81
}

// Timing that a combo shares with the show of its ingredient, in seconds.
export const oilFlood = 4.5   // how long the sump pours when its oil burns
export const silence = 2.2    // between a false alarm and the real failure
export const ringsEnd = 1.9   // when the smoke screen starts, once the rings have gone
