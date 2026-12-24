// Plays a crash that ends the race like a stunt in a film. It reads the drive and never writes it: the simulation takes the same ticks
// with it and without it, only fewer of them for each real second.
import type { Drive } from './course.ts'

// A moment of slow motion, in real seconds: it eases in, holds and eases out.
type Dip = { age: number; hold: number; depth: number }
const ease = { in: .06, out: .4 }
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

export const slowest = .2
// The impact holds longer the harder it is. The top of a tumble slows down a little once more.
const impact = { least: .5, most: 1.2, from: 28, to: 55 } // seconds, and m/s
const apex = { depth: 1.6, hold: .35, after: .45, high: .7 } // times the slowest, seconds, seconds and metres

export function createCrashDirector() {
  const dips: Dip[] = Array.from({ length: 4 }, () => ({ age: Infinity, hold: 0, depth: 1 }))
  let enabled = true, depth = slowest, crashes = 0, rising = false, rate = 1

  function dip(hold: number, to: number) {
    // The one that has finished, or the one that is nearest to its end.
    const free = dips.reduce((oldest, one) => one.age - one.hold > oldest.age - oldest.hold ? one : oldest)
    Object.assign(free, { age: 0, hold, depth: Math.min(1, to) })
  }

  function reset() {
    for (const one of dips) one.age = Infinity
    crashes = 0
    rising = false
    rate = 1
  }

  return {
    reset,
    get rate() { return rate },
    set enabled(on: boolean) { enabled = on },
    // The share of its speed at which the action runs while it is slowest.
    set depth(value: number) { depth = value },
    // Look at the last ticks and return the speed of the game for the next frame, 1 for normal. `seconds` are real ones.
    pace({ wreck, flight, verticalSpeed }: Drive, seconds: number, reduced: boolean) {
      if (wreck.crashes < crashes) reset()
      if (!enabled || reduced) {
        for (const one of dips) one.age = Infinity
        crashes = wreck.crashes
        return rate = 1
      }
      if (wreck.crashes > crashes) {
        crashes = wreck.crashes
        const hard = clamp((wreck.force - impact.from) / (impact.to - impact.from))
        // What starts without a blow has less to show at first.
        dip(wreck.cause === 'rolled' || wreck.cause === 'lostWheel' ? impact.least : impact.least + (impact.most - impact.least) * hard, depth)
      }
      const up = wreck.live && flight.flying && verticalSpeed > .5
      if (rising && !up && wreck.live && wreck.age > apex.after && flight.altitude > apex.high) dip(apex.hold, apex.depth * depth)
      rising = up
      rate = 1
      for (const one of dips) {
        one.age += seconds
        const share = Math.min(smooth(one.age / ease.in), 1 - smooth((one.age - ease.in - one.hold) / ease.out))
        if (share > 0) rate = Math.min(rate, 1 - (1 - one.depth) * share)
      }
      return rate
    },
  }
}
export type CrashDirector = ReturnType<typeof createCrashDirector>
