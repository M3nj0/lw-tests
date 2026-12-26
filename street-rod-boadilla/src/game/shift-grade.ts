import type { Gear } from './course.ts'
import { lockedRpm, requestShift, type Motion } from './dynamics.ts'
import { carPhysics } from './car-physics.ts'

const grades = ['perfect', 'excellent', 'great', 'good', 'okay', 'poor', 'horrible'] as const
export type ShiftGrade = typeof grades[number]

function penalty(error: number, limits: number[]) {
  const index = limits.findIndex(limit => error <= limit)
  return index < 0 ? limits.length : index
}

function sample(car: Motion) {
  const { maxRpm } = carPhysics[car.model]
  return {
    gear: car.gear,
    rpm: Math.min(car.rpm, lockedRpm(car.forwardSpeed, car.gear, car.model)),
    cut: car.limiterCut || car.rpm >= maxRpm,
    late: car.rpm >= maxRpm - 400 ? car.limiterExposure : 0,
  }
}

function score(start: ReturnType<typeof sample>, car: Motion): ShiftGrade | undefined {
  const from = start.gear, to = car.gear
  if (from <= 0 || to <= 0 || from === to) return
  const { maxRpm, perfectMargin, downshiftBand } = carPhysics[car.model]
  const landing = lockedRpm(car.forwardSpeed, to, car.model)
  if (landing >= maxRpm) return 'horrible'
  if (to < from) {
    // On a downshift the new gear should land in its engine's usable torque band.
    const miss = Math.max(downshiftBand[0] - landing, landing - downshiftBand[1])
    return grades[penalty(miss, [0, 350, 700, 1100, 1500, 1900])]
  }

  // Allow for coasting during the gesture, but do not reward wheelspin or a
  // long coast that leaves the next gear far below its useful range.
  const rpm = Math.min(start.rpm, lockedRpm(car.forwardSpeed, from, car.model) + 100)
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
