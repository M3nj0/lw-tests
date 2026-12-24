import { bit, failureParam } from './failure.ts'

// Small touches that can come with any failure, so that two failures with the same outcomes
// still look different. Presentation only: they never change the outcomes or the drive.

// Bit positions. They are fixed for good.
const ids = ['wisps', 'colouredSmoke', 'lastGasp', 'dribble', 'droppedParts', 'underSparks'] as const
export type ExtraId = typeof ids[number]

export type Extra = {
  id: ExtraId
  index: number
  bit: number
  hidden: number     // outcomes that already show the same, or would hide it
}

export const extraBit = Object.fromEntries(ids.map((id, i) => [id, 1 << i])) as Record<ExtraId, number>
export const extraSlot = 64   // slots of the failure seed, after those of the combos
const chance = .4, most = 2

const hidden: Record<ExtraId, number> = {
  wisps: bit.geyser | bit.bonnetPop | bit.engineFire | bit.hollywood | bit.bonnetBlast | bit.engineEject,
  colouredSmoke: bit.smokeScreen | bit.fireTrails | bit.puff,
  lastGasp: bit.limp | bit.fireTrails | bit.tankBlast,
  dribble: bit.rodThrow,
  droppedParts: bit.rodThrow | bit.hollywood,
  underSparks: bit.exhaustDrop | bit.seize | bit.broadside,
}

// In index order.
export const extras: readonly Extra[] = ids.map((id, index) => ({ id, index, bit: extraBit[id], hidden: hidden[id] }))

export function extrasIn(mask: number) {
  return extras.filter(entry => mask & entry.bit)
}

// Up to two touches for a failure. Where the search starts depends on the seed, so none has an advantage.
export function pickExtras(mask: number, seed: number) {
  const first = Math.floor(extras.length * failureParam(seed, extraSlot - 1, 0))
  let picked = 0, left = most
  for (let i = 0; i < extras.length && left; i++) {
    const { index, bit: one, hidden } = extras[(first + i) % extras.length]
    if (mask & hidden || failureParam(seed, extraSlot + index, 0) >= chance) continue
    picked |= one
    left--
  }
  return picked
}
