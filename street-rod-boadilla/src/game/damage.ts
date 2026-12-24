// What a blow does to the car, for the rest of the run. Part of the simulation: it runs on the 120 Hz tick after the crash
// has moved the car, reads no clock and no Math.random, and knows nothing about three.js. The presentation reads it and never writes it.
import type { Vehicle } from './chassis.ts'
import { gave, kinds, outcomeOf, type Contact, type CrashState, type Kind } from './collision.ts'
import { detail } from './random.ts'

// Bodywork pushed in, in the space of the model: x to the right, y up from the road and the nose along -z.
export type Dent = {
  x: number; y: number; z: number         // where it was struck
  inX: number; inY: number; inZ: number   // unit vector into the car
  depth: number                           // metres at its middle
  wide: number; tall: number              // half its width and half its height
  seed: number
}

export type Harm = {
  dents: Dent[]                           // the last ones, oldest first
  dentCount: number                       // of the whole run
  noseCrush: number; tailCrush: number    // metres by which each end is shorter
  roofLeft: number; roofRight: number     // metres by which each side of the roof is lower
  contacts: number; slams: number         // blows of the drive that it has taken so far
}

export function createHarm(): Harm {
  return { dents: [], dentCount: 0, noseCrush: 0, tailCrush: 0, roofLeft: 0, roofRight: 0, contacts: 0, slams: 0 }
}

export type Damaged = Vehicle & CrashState & { harm: Harm }

const longestList = 64
// Metres. The nose never reaches the wheels, and the roof never reaches the seats.
export const limits = { crush: .34, roof: .13, dent: .46 }
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

// How hard the bodywork feels a contact, in km/h against something that does not move. What gives way hurts less than what holds.
export function biteOf(contact: Contact) {
  const { heft = 1, torn } = kinds[contact.kind] as Kind
  return contact.closing * 3.6 * heft * (torn && gave(outcomeOf(contact)) ? .8 : 1)
}

// A fall on the road counts for more than its few m/s, because the whole car comes down on one corner.
export const slamBite = (slam: number) => slam * 3.6 * 2.4

// Metres of a dent, and half its width, for a blow in km/h. A scrape only scratches.
export const dentDepth = (bite: number) => bite < 20 ? 0 : Math.min(limits.dent, .06 + .0036 * (bite - 20))
const dentWidth = (bite: number) => Math.min(.9, .34 + .0044 * (bite - 20))

function press(harm: Harm, dent: Dent) {
  harm.dents.push(dent)
  if (harm.dents.length > longestList) harm.dents.shift()
  harm.dentCount++
}

function dentFrom(harm: Harm, contact: Contact, bite: number) {
  const { ahead, right, up, bottom, top, normalAhead, normalRight, normalUp, aloft, kind, seed } = contact
  const depth = dentDepth(bite)
  if (!depth) return
  const { solid, post } = kinds[kind] as Kind, gives = gave(outcomeOf(contact))
  const low = clamp(bottom, .15, 1.1), high = clamp(top, .3, 1.1)
  // A flat wall shortens the whole end. Only what is narrow bites into it.
  const flat = solid && !post && Math.abs(normalAhead) > .8
  if (Math.abs(normalAhead) > .6 && (solid || bite > 90)) {
    const crush = Math.max(0, bite - 55) * .0029 * Math.abs(normalAhead) * (gives || !solid ? .3 : post ? .6 : 1)
    if (normalAhead > 0) harm.noseCrush = Math.min(limits.crush, harm.noseCrush + crush)
    else harm.tailCrush = Math.min(limits.crush, harm.tailCrush + crush)
  }
  if (normalUp > .7) lowerRoof(harm, right, .3 * depth)
  press(harm, {
    x: right, y: aloft ? up : (low + high) / 2, z: -ahead, inX: -normalRight, inY: -normalUp, inZ: normalAhead,
    depth: flat ? .4 * depth : depth, wide: dentWidth(bite) * (flat ? 1.5 : post ? .8 : 1), tall: aloft ? .2 + dentWidth(bite) : (high - low) / 2 + .14 + .001 * bite, seed,
  })
}

function lowerRoof(harm: Harm, right: number, by: number) {
  const lean = clamp(.5 + .7 * right)
  harm.roofLeft = Math.min(limits.roof, harm.roofLeft + by * (1.2 - lean))
  harm.roofRight = Math.min(limits.roof, harm.roofRight + by * (.2 + lean))
}

// Bodywork that comes down on the road is pushed in from below, whichever way up it is.
function dentFromFall({ flight: { slam, slamX, slamY, slamZ, qx, qy, qz, qw } }: Damaged, harm: Harm, seed: number) {
  const bite = slamBite(slam), depth = .6 * dentDepth(bite)
  if (!depth) return
  if (slamY > 1.2) lowerRoof(harm, slamX, .45 * depth)
  press(harm, {
    x: slamX, y: slamY, z: slamZ, inX: 2 * (qx * qy + qw * qz), inY: 1 - 2 * (qx * qx + qz * qz), inZ: 2 * (qy * qz - qw * qx),
    depth, wide: dentWidth(bite), tall: .2 + .5 * dentWidth(bite), seed,
  })
}

// Take in the blows of this tick.
export function suffer(car: Damaged) {
  const { harm, flight } = car
  if (car.contactCount !== harm.contacts) {
    for (const contact of car.contacts) {
      if (contact.serial <= harm.contacts || contact.tier === 'tap') continue
      dentFrom(harm, contact, biteOf(contact))
    }
    harm.contacts = car.contactCount
  }
  if (flight.slams !== harm.slams) {
    harm.slams = flight.slams
    // Tyres take their own falls.
    if (flight.slamY > .2) dentFromFall(car, harm, Math.floor(detail(car.seed, flight.slams, 80) * 4294967296))
  }
}
