// Part of the simulation. Changing the generator, a weight, an exclusion or the
// draw order changes what a recorded drive does and needs a new id.
export const generator = 'srb-failure-1'

export type Tier = 'mild' | 'serious' | 'extreme'
export type FailureCause = 'limiter' | 'forced'

// Bit positions. They are fixed for good.
const ids = ['puff', 'limp', 'backfireBlast', 'smokeScreen', 'geyser', 'bonnetPop', 'seize', 'rodThrow',
  'exhaustDrop', 'engineFire', 'hollywood', 'bonnetBlast', 'engineEject', 'fireTrails', 'broadside', 'tankBlast'] as const
export type OutcomeId = typeof ids[number]

export type Outcome = {
  id: OutcomeId
  index: number
  bit: number
  rare: boolean
  addOn: boolean                                                 // never drawn as the primary
  weights: readonly [mild: number, serious: number, extreme: number]
  ends: 'now' | 'later' | 'never'                                // when the engine dies
  excludes: number                                               // mask of outcomes it cannot join
}

// The top of the engine's working range, where the limiter cuts in.
export const maxRpm = 7700

export const bit = Object.fromEntries(ids.map((id, i) => [id, 1 << i])) as Record<OutcomeId, number>

// Outcomes that lock the driven wheels through the gearbox.
export const seizedMask = bit.seize | bit.broadside

const rares: OutcomeId[] = ['hollywood', 'bonnetBlast', 'engineEject', 'fireTrails', 'broadside', 'tankBlast']
const exclusions: [OutcomeId, OutcomeId[]][] = [
  ['limp', ids.filter(id => id !== 'limp' && id !== 'exhaustDrop')],
  ['puff', ['backfireBlast', 'smokeScreen', 'bonnetPop', 'rodThrow', 'engineFire', ...rares]],
  ['bonnetPop', ['bonnetBlast', 'engineEject', 'hollywood']],
  ['seize', ['broadside']],
]

function excluded(id: OutcomeId) {
  let mask = 0
  for (const [one, others] of exclusions) {
    if (one === id) for (const other of others) mask |= bit[other]
    else if (others.includes(id)) mask |= bit[one]
  }
  return mask
}

function outcome(id: OutcomeId, weights: Outcome['weights'], ends: Outcome['ends'], addOn = false): Outcome {
  return { id, index: ids.indexOf(id), bit: bit[id], rare: rares.includes(id), addOn, weights, ends, excludes: excluded(id) }
}

// In index order.
export const catalogue: readonly Outcome[] = [
  outcome('puff', [30, 6, 0], 'now'),
  outcome('limp', [25, 10, 0], 'never'),
  outcome('backfireBlast', [25, 12, 6], 'now'),
  outcome('smokeScreen', [12, 12, 0], 'later'),
  outcome('geyser', [5, 12, 4], 'later'),
  outcome('bonnetPop', [0, 20, 10], 'now'),
  outcome('seize', [5, 18, 8], 'now'),
  outcome('rodThrow', [0, 14, 8], 'now'),
  outcome('exhaustDrop', [10, 14, 12], 'never', true),
  outcome('engineFire', [0, 10, 12], 'now'),
  outcome('hollywood', [0, 0, 12], 'now'),
  outcome('bonnetBlast', [0, 0, 12], 'now'),
  outcome('engineEject', [0, 0, 8], 'now'),
  outcome('fireTrails', [0, 0, 10], 'now'),
  outcome('broadside', [0, 0, 10], 'now'),
  outcome('tankBlast', [0, 0, 8], 'now'),
]

// Outcomes that end the engine sooner or later. A drive gets only one such failure.
export const endingMask = catalogue.reduce((mask, entry) => entry.ends === 'never' ? mask : mask | entry.bit, 0)

function clamp(value: number) {
  return Math.max(0, Math.min(1, value))
}

function scramble(t: number) {
  t = Math.imul(t ^ t >>> 15, t | 1)
  t ^= t + Math.imul(t ^ t >>> 7, t | 61)
  return ((t ^ t >>> 14) >>> 0) / 4294967296
}

export function nextRandom(state: { rng: number }) {
  state.rng = (state.rng + 0x6D2B79F5) >>> 0
  return scramble(state.rng)
}

// A fixed value in 0..1 for one detail of one outcome of one failure.
export function failureParam(seed: number, index: number, slot: number) {
  return scramble((seed + Math.imul(index + 1, 0x9E3779B9) + Math.imul(slot + 1, 0x85EBCA6B)) >>> 0)
}

// Seconds after the failure at which an outcome's blow lands. The simulation and the show both follow it.
export function failureMoment(mask: number, seed: number, id: OutcomeId) {
  // The fire needs time to creep back to the tank.
  if (id === 'tankBlast') return 1.2 + 1.3 * failureParam(seed, 15, 0)
  // The engine follows the bonnet out. The big explosion waits for both, and for the slide, which needs the road.
  if (id === 'engineEject' && mask & bit.bonnetBlast) return .15
  return id === 'hollywood' && mask & (bit.bonnetBlast | bit.engineEject | bit.broadside) ? .45 : 0
}

// How the car is thrown sideways: which way, and for how many seconds.
export function broadsideThrow(seed: number) {
  return { side: failureParam(seed, 14, 1) < .5 ? -1 : 1, seconds: 1.4 + .6 * failureParam(seed, 14, 0) }
}

// The sideslip in radians that the broadside forces on the car now, or 0 when it is over.
export function broadsideSlip(state: { failures: number; failureSeed: number; failureAge: number }, speed: number) {
  if (!(state.failures & bit.broadside)) return 0
  const { side, seconds } = broadsideThrow(state.failureSeed)
  const x = state.failureAge / seconds
  const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t))
  return side * 1.2 * ease(x / .25) * (1 - ease((x - .8) / .2)) * clamp((speed - 3) / 10)
}

// Seconds that a dying engine keeps running after the failure. Infinity when nothing in the mask waits.
export function engineLife(mask: number, seed: number) {
  return Math.min(mask & bit.smokeScreen ? 6 + 4 * failureParam(seed, 3, 0) : Infinity, mask & bit.geyser ? 1.5 : Infinity)
}

// 0 for a healthy or dead engine, rising to 1 while a dying one runs down.
export function dyingFraction(state: { failures: number; failureSeed: number; failureAge: number; engineFailed: boolean }) {
  const life = engineLife(state.failures, state.failureSeed)
  return state.engineFailed || life === Infinity ? 0 : clamp(state.failureAge / life)
}

export function failureSeverity(cause: FailureCause, shaftRpm: number, speed: number) {
  const kmh = speed * 3.6
  if (cause === 'limiter') return .1 + .1 * clamp(kmh / 200)
  const fast = clamp((kmh - 60) / 160)
  // Any gear that forces more than twice the maximum revs is extreme. Road speed only sets how much.
  if (shaftRpm > 2 * maxRpm) return .7 + .15 * clamp((shaftRpm - 2 * maxRpm) / 9000) + .15 * fast
  return Math.min(.69, .15 + .55 * clamp((shaftRpm - 8000) / 12000) + .3 * fast)
}

export function failureTier(severity: number): Tier {
  return severity < .35 ? 'mild' : severity < .7 ? 'serious' : 'extreme'
}

// How many rare outcomes an extreme failure shows on average. All six from 0.99.
export function rareCount(severity: number) {
  if (severity < .7) return 0
  return severity >= .99 ? 6 : 1 + 5 * ((severity - .7) / .29) ** 1.5
}

export function outcomesIn(mask: number) {
  return catalogue.filter(entry => mask & entry.bit)
}

// Weighted choice among the outcomes that can still join `mask`. Returns its bit, or 0 when none can.
export function pickOutcome(state: { rng: number; cylinders: number }, mask: number, tier: Tier, allowAddOn: boolean, rare: boolean) {
  const column = tier === 'mild' ? 0 : tier === 'serious' ? 1 : 2
  const entries = catalogue.filter(entry => entry.rare === rare && entry.weights[column] > 0
    && !(mask & (entry.bit | entry.excludes)) && (allowAddOn || !entry.addOn)
    && (entry.id !== 'limp' || state.cylinders > 2))
  if (!entries.length) return 0
  let left = nextRandom(state) * entries.reduce((sum, entry) => sum + entry.weights[column], 0)
  return (entries.find(entry => (left -= entry.weights[column]) < 0) ?? entries[entries.length - 1]).bit
}

export function drawFailure(state: { rng: number; cylinders: number }, severity: number) {
  const tier = failureTier(severity)
  let mask = 0
  const pick = (allowAddOn: boolean, rare: boolean) => { mask |= pickOutcome(state, mask, tier, allowAddOn, rare) }
  if (tier === 'extreme') {
    const wanted = rareCount(severity), r = nextRandom(state)
    const count = Math.floor(wanted) + (r < wanted % 1 ? 1 : 0)
    for (let i = 0; i < count; i++) pick(false, true)
    pick(mask !== 0, false)
    if (nextRandom(state) < .5) pick(true, false)
  } else if (tier === 'serious') {
    pick(false, false)
    if (nextRandom(state) < .6) pick(true, false)
    if (nextRandom(state) < .2) pick(true, false)
  } else {
    pick(false, false)
    if (nextRandom(state) < .25) pick(true, false)
  }
  return mask || bit.puff
}
