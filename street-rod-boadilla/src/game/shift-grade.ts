import type { Gear } from './course.ts'
import { lockedRpm, requestShift, type Motion } from './dynamics.ts'
import { maxRpm } from './failure.ts'

const grades = ['perfect', 'excellent', 'great', 'good', 'okay', 'poor', 'horrible'] as const
export type ShiftGrade = typeof grades[number]

// RPM gained in roughly the last 120 ms of a flat-out pull in each gear.
// The straight-line sweep in game-shift-grade.test.mjs checks both time and pace.
const perfectMargin = [0, 600, 300, 150, 75]

function penalty(error: number, limits: number[]) {
  const index = limits.findIndex(limit => error <= limit)
  return index < 0 ? limits.length : index
}

function sample(car: Motion) {
  return {
    gear: car.gear,
    rpm: Math.min(car.rpm, lockedRpm(car.forwardSpeed, car.gear)),
    cut: car.limiterCut || car.rpm >= maxRpm,
    late: car.rpm >= 7300 ? car.limiterExposure : 0,
  }
}

function score(start: ReturnType<typeof sample>, car: Motion): ShiftGrade | undefined {
  const from = start.gear, to = car.gear
  if (from <= 0 || to <= 0 || from === to) return
  const landing = lockedRpm(car.forwardSpeed, to)
  if (landing >= maxRpm) return 'horrible'
  if (to < from) {
    // On a downshift the new gear should land on the 4200–5600 rpm torque plateau.
    const miss = Math.max(4200 - landing, landing - 5600)
    return grades[penalty(miss, [0, 350, 700, 1100, 1500, 1900])]
  }

  // Allow for coasting during the gesture, but do not reward wheelspin or a
  // long coast that leaves the next gear far below its useful range.
  const rpm = Math.min(start.rpm, lockedRpm(car.forwardSpeed, from) + 100)
  const early = maxRpm - rpm
  const margin = perfectMargin[from]
  const timing = penalty(early, [margin, margin + 350, margin + 900, 2100, 3400, 4700])
  const late = Math.max(Number(start.cut), penalty(start.late, [0, .075, .15, .3, .6, 1.25]))
  const skipped = to - from - 1
  return grades[Math.min(6, Math.max(timing, late) + 2 * skipped)]
}

export function createShiftJudge() {
  let start: ReturnType<typeof sample> | undefined
  return {
    reset() { start = undefined },
    tick(car: Motion, clutch: boolean, gear?: Gear) {
      if (gear === undefined) {
        if (clutch) start ??= sample(car)
        else start = undefined
        return
      }
      // Press and release can share a tick. The gearbox still has final say.
      const before = start ?? sample(car)
      requestShift(car, gear)
      start = clutch ? sample(car) : undefined
      return score(before, car)
    },
  }
}
