import type { Track } from '../track.ts'
import type { Roundabout } from './track-limits.ts'
import { tumbling } from './chassis.ts'
import type { Drive } from './course.ts'
import type { RaceFrame, RaceResult } from './race-hud.ts'

export type RacePlan = {
  roundabout?: Roundabout
  unlimited?: boolean
  after?: string
  metres?: number[]
  seconds: number[]
}

// The timed gates belong to the competition. A training drive can start anywhere on the same road.
export function prepareRace(track: Track, plan: RacePlan): Track {
  let checkpoints = track.checkpoints
  if (plan.metres) {
    const leg = plan.after === undefined ? track.legs[0] : track.legs.find(leg => 'from' in leg && leg.from === plan.after)
    if (!leg) throw new Error('Missing race checkpoint road.')
    checkpoints = plan.metres.map((distance, index, list) => {
      if (!(distance > (list[index - 1] ?? 0) && distance < leg.lengthMeters)) throw new Error('Invalid race checkpoint distance.')
      return leg.sample(distance)
    })
  }
  if (plan.unlimited && !plan.seconds.length) return { ...track, checkpoints }
  if (plan.seconds.length !== checkpoints.length + 1 || plan.seconds.some(s => !Number.isFinite(s) || s <= 0)) {
    throw new Error('Every sector needs a time limit.')
  }
  return { ...track, checkpoints }
}

const tolerance = 1e-6

export function raceControl(drive: Drive, budgets: readonly number[], { unlimited = false } = {}) {
  if (drive.signalAt === undefined) throw new Error('A race needs a start signal.')
  const signal = drive.signalAt
  const splits: number[] = []
  let deadline = unlimited ? Infinity : signal + budgets[0]
  let topSpeed = 0, distance = 0
  let result: RaceResult | undefined
  let recoveredCrashes = 0, rolling = false

  function wrecked() {
    const { wreck, flight, harm, pilot } = drive
    // The impact starts the camera and damage effects immediately. A rollover
    // is only conclusive when the chassis settles or hands back to the tyres.
    if (wreck.crashes === 0) return false
    if (!pilot.aboard || harm.dead || wreck.rest) return true
    if (wreck.crashes === recoveredCrashes) return false
    if (flight.flying && !flight.asleep && (rolling || tumbling(drive) || wreck.cause === 'rolled')) {
      rolling = true
      return false
    }
    if (!rolling || flight.flying || drive.pinned || harm.limbs.some(wheel => wheel.lost)) return true
    recoveredCrashes = wreck.crashes
    rolling = false
    return false
  }

  function end(outcome: RaceResult['outcome'], time: number) {
    result = { outcome, elapsed: Math.max(0, time - signal), splits, topSpeed, distance }
  }

  return {
    unlimited,
    get result() { return result },
    // Read exactly once after a physics tick, before any track-limit correction.
    observe(metres: number) {
      if (result) return
      distance += Math.abs(metres)
      topSpeed = Math.max(topSpeed, Math.abs(drive.finishSpeed ?? drive.speed))
      if (drive.falseStartAt !== undefined) return end('falseStart', drive.falseStartAt)
      if (wrecked()) return end('wreck', drive.activeTime)
      if (drive.engineFailed) return end('engine', drive.activeTime)
      while (splits.length < drive.checkpointTimes.length) {
        const crossing = drive.checkpointTimes[splits.length]
        if (crossing > deadline + tolerance) return end('timeout', deadline)
        splits.push(Math.max(0, crossing - signal))
        if (!unlimited) deadline += budgets[splits.length]
      }
      if (drive.finishedAt !== undefined && drive.finishedAt <= deadline + tolerance) return end('finish', drive.finishedAt)
      if (drive.activeTime >= deadline - tolerance) end('timeout', deadline)
    },
    frame(): RaceFrame {
      const now = drive.activeTime
      const left = signal - now
      const elapsed = result?.elapsed ?? Math.max(0, -left)
      return {
        point: drive.point, heading: drive.heading, elapsed,
        remaining: Math.max(0, deadline - signal - elapsed),
        budget: Math.max(0, deadline - signal - (splits.at(-1) ?? 0)), checkpoint: splits.length,
        countdown: left > tolerance ? Math.ceil(left - tolerance) : elapsed < .85 ? 0 : undefined,
      }
    },
  }
}

// Simulation time slows during a crash. Give the player real seconds to read the report.
const reportSeconds = 10

export function afterRace(outcome: RaceResult['outcome']) {
  const playOut = outcome === 'wreck' || outcome === 'engine'
  let pistonPending = outcome === 'engine'
  let age = 0, shownAt = playOut ? undefined : 0
  return {
    playOut,
    quiet: outcome === 'timeout' || outcome === 'falseStart',
    takeBrokenShift(drive: Drive) {
      // A false alarm can precede the real blast. The HUD follows the effects clock.
      if (!pistonPending || drive.held) return false
      pistonPending = false
      return drive.failureCause === 'forced'
    },
    step(drive: Drive, seconds: number) {
      age += seconds
      if (outcome === 'finish') {
        return drive.finishDrift || drive.flight.flying && !drive.flight.asleep ? 'report' : 'home'
      }
      if (shownAt === undefined) {
        const pendingFailure = outcome === 'engine' && (drive.held || drive.failureAge < 3)
        if (age < 3 || age < 12 && (pendingFailure || drive.wreck.live || drive.wreck.fuse > 0)) return 'watch'
        shownAt = age
      }
      return age - shownAt + tolerance < reportSeconds ? 'report' : 'reset'
    },
  }
}
