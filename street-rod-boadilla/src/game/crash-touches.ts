// Small things that now and then go with a crash, so that two of them never look quite the same. Part of the simulation: it runs on the
// 120 Hz tick after the combos of the crashes, reads no clock and no Math.random, and knows nothing about three.js.
// Every draw is a hash of the seed of the contact, so a touch takes no number from the obstacles.
import type { Contact, KindId } from './collision.ts'
import { drop } from './damage.ts'
import { detail } from './random.ts'
import type { Wrecked } from './wreck.ts'

// plate: the number plate flutters down like a leaf, long after the rest. wiper: the rear wiper starts and does not stop.
// birds: they burst out of what was struck. alarm: the indicators blink and the car chirps. nut: a wheel nut hops away and tinkles to a stop.
// trickle: grit keeps running out of the wall.
export type CrashTouchId = 'plate' | 'wiper' | 'birds' | 'alarm' | 'nut' | 'trickle'
export type CrashTouch = {
  id: CrashTouchId
  index: number
  bit: number                             // fixed for good
  chance: number                          // how often it comes with a crash that has what it needs
}
const touch = (index: number, id: CrashTouchId, chance: number): CrashTouch => ({ id, index, bit: 1 << index, chance })
export const crashTouches: readonly CrashTouch[] = [
  touch(0, 'plate', .3), touch(1, 'wiper', .25), touch(2, 'birds', .55), touch(3, 'alarm', .25), touch(4, 'nut', .35), touch(5, 'trickle', .6),
]
export const crashTouchBit = Object.fromEntries(crashTouches.map(({ id, bit }) => [id, bit])) as Record<CrashTouchId, number>
export const touchAt = Object.fromEntries(crashTouches.map(({ id, index }) => [id, index])) as Record<CrashTouchId, number>

// No crash has more than this many, and one within so many seconds of the last belongs to the same crash.
export const most = 2, apart = 3

export type CrashTouches = {
  begun: number                           // bits of all so far
  counts: number[]                        // how often each has begun
  ages: number[]                          // seconds since each last began
  plan: number                            // bits to force on every crash, for the lab and the tests
  seen: number                            // contacts looked at
  since: number                           // seconds since the last crash that drew
  from?: Contact                          // that crash
}

export const createCrashTouches = (car?: { crashTouches?: CrashTouches; contactCount: number }): CrashTouches => ({
  begun: 0, counts: crashTouches.map(() => 0), ages: crashTouches.map(() => Infinity), plan: car?.crashTouches?.plan ?? 0, seen: car?.contactCount ?? 0, since: Infinity,
})

const roost: readonly KindId[] = ['tree', 'youngTree', 'lamppost', 'tallLamp']

// Whether a crash has what a touch needs.
function fits({ harm: { parts, lamps } }: Wrecked, id: CrashTouchId, { kind, tier, ahead, aloft }: Contact) {
  if (id === 'plate') return parts.plate.state !== 'gone' && (tier !== 'hit' || ahead < -1.2)
  if (id === 'wiper') return parts.tailgate.state !== 'gone'
  if (id === 'birds') return roost.includes(kind)
  if (id === 'alarm') return lamps.some(lamp => lamp !== 'broken')
  if (id === 'trickle') return (kind === 'wall' || kind === 'parapet') && !aloft
  return true
}

// Up to two, starting anywhere in the list, so that none is always left out.
export function drawTouches(car: Wrecked, contact: Contact) {
  const { plan } = car.crashTouches, first = Math.floor(crashTouches.length * detail(contact.seed, 220, 0))
  let mask = 0, count = 0
  for (let i = 0; i < crashTouches.length && count < most; i++) {
    const { id, index, bit, chance } = crashTouches[(first + i) % crashTouches.length]
    if (!(plan ? plan & bit : detail(contact.seed, 221, index) < chance) || !fits(car, id, contact)) continue
    mask |= bit
    count++
  }
  return mask
}

export function stepCrashTouches(car: Wrecked, dt: number) {
  const { crashTouches: touches } = car
  touches.since += dt
  if (touches.begun) for (let i = 0; i < touches.ages.length; i++) touches.ages[i] += dt
  if (car.contactCount === touches.seen) return
  for (const contact of car.contacts) {
    if (contact.serial <= touches.seen || contact.tier === 'tap' || contact.tier === 'scrape' || touches.since < apart) continue
    touches.since = 0
    touches.from = contact
    const mask = drawTouches(car, contact)
    touches.begun |= mask
    for (const { index, bit } of crashTouches) if (mask & bit) {
      touches.counts[index]++
      touches.ages[index] = 0
    }
    if (mask & crashTouchBit.plate) drop(car.harm, 'plate')
  }
  touches.seen = car.contactCount
}
