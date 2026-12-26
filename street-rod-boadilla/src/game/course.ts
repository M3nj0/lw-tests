import type { Track, TrackPoint } from '../track.ts'
import { createMotion, lockedRpm, stepMotion, type Motion } from './dynamics.ts'
import type { CarModel } from './car-physics.ts'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { Obstacles } from './collision.ts'
import type { TerrainMap } from './surfaces.ts'

export { blowEngine, canShift, lockedRpm, requestShift } from './dynamics.ts'
export type { Wheel } from './suspension.ts'

type Steer = -1 | 0 | 1
export type Gear = -1 | 0 | 1 | 2 | 3 | 4 | 5
export type DriveInput = { throttle: boolean; brake: boolean; steer: Steer; clutch?: boolean; handbrake?: boolean }
type Gate = Track['start']

const gateHalfWidth = 5.5

export function createCourse(track: Track) {
  const { start, checkpoints, finish } = track
  return { start, checkpoints, finish }
}

export type Course = ReturnType<typeof createCourse>
export type Drive = Motion & {
  activeTime: number
  checkpoint: number
  signalAt?: number // when someone gives the start. Without it, the clock starts at the start crossing
  falseStartAt?: number
  checkpointTimes: number[]
  finishSpeed?: number
  finishDrift?: { age: number; metres: number }
  startedAt?: number
  finishedAt?: number
}

export function engineRpm({ speed, gear, rpm, model }: Pick<Drive, 'speed' | 'gear'> & { rpm?: number; model?: CarModel }) {
  return rpm ?? Math.max(900, lockedRpm(speed, gear, model))
}

export function createDrive(course: Course, ground: Elevation = () => 0, seed = 1, obstacles?: Obstacles,
  terrain?: TerrainMap, model: CarModel = 'hatch'): Drive {
  const { point: [x, z], direction: [dx, dz] } = course.start
  return {
    ...createMotion([x - 4 * dx, z - 4 * dz], Math.atan2(dz, dx), ground, seed, obstacles, terrain, model),
    activeTime: 0, checkpoint: 0, checkpointTimes: [],
  }
}

function along(gate: Gate, [x, z]: TrackPoint) {
  return (x - gate.point[0]) * gate.direction[0] + (z - gate.point[1]) * gate.direction[1]
}

function crossing(gate: Gate, from: TrackPoint, to: TrackPoint) {
  const before = along(gate, from)
  const after = along(gate, to)
  if (before >= 0 || after < 0) return undefined

  const fraction = -before / (after - before)
  const x = from[0] + (to[0] - from[0]) * fraction - gate.point[0]
  const z = from[1] + (to[1] - from[1]) * fraction - gate.point[1]
  if (Math.abs(z * gate.direction[0] - x * gate.direction[1]) <= gateHalfWidth) return fraction
}

export function stepDrive(course: Course, drive: Drive, input: DriveInput, seconds: number) {
  if (drive.finishedAt !== undefined || seconds <= 0) return 0

  const from = drive.point
  const heading = drive.heading
  const travel = stepMotion(drive, input, seconds)
  const to = drive.point
  const time = drive.activeTime
  drive.activeTime += seconds

  let latestCrossing = 0
  if (drive.startedAt === undefined && drive.signalAt !== undefined) {
    if (drive.falseStartAt === undefined) {
      const start = crossing(course.start, from, to)
      if (start !== undefined && time + start * seconds < drive.signalAt - 1e-6) drive.falseStartAt = time + start * seconds
    }
    // The margin absorbs the rounding of hundreds of added ticks.
    if (time >= drive.signalAt - 1e-6) drive.startedAt = drive.signalAt
  } else if (drive.startedAt === undefined) {
    const start = crossing(course.start, from, to)
    if (start === undefined) return travel
    drive.startedAt = time + start * seconds
    latestCrossing = start
  }

  while (drive.checkpoint < course.checkpoints.length) {
    const checkpoint = crossing(course.checkpoints[drive.checkpoint], from, to)
    if (checkpoint === undefined || checkpoint < latestCrossing) return travel
    latestCrossing = checkpoint
    drive.checkpointTimes.push(time + checkpoint * seconds)
    drive.checkpoint++
  }
  if (drive.startedAt === undefined) return travel
  const finish = crossing(course.finish, from, to)
  if (finish === undefined || finish < latestCrossing) return travel

  drive.finishedAt = time + finish * seconds
  drive.finishSpeed = drive.forwardSpeed < 0 ? -drive.speed : drive.speed
  // A car in the air cannot stop at the line. `coastOut` brings it down.
  if (drive.flight.flying) return travel * finish
  drive.point = [from[0] + (to[0] - from[0]) * finish, from[1] + (to[1] - from[1]) * finish]
  drive.heading = heading + (drive.heading - heading) * finish
  if (input.handbrake && drive.rearSlide > .2 && Math.abs(drive.sideslip) > .1 && drive.skid > 0) {
    drive.finishDrift = { age: 0, metres: 0 }
  } else drive.speed = drive.forwardSpeed = drive.vx = drive.vz = drive.yawRate = 0
  return travel * finish
}

const braking: DriveInput = { throttle: false, brake: true, steer: 0 }
const sliding: DriveInput = { throttle: false, brake: false, steer: 0, handbrake: true }

// The clock has stopped. Carry a slide past the line and let the tyres catch
// before the first bend of the return. A flying car still needs to land.
export function coastOut(drive: Drive, seconds: number) {
  const drift = drive.finishDrift
  if (drift) {
    drift.metres += stepMotion(drive, drift.age < .12 ? sliding : braking, seconds)
    drift.age += seconds
    if (drift.age >= .6 || drift.metres >= 9 || drive.speed < 1 || drive.flight.flying) {
      drive.finishDrift = undefined
      drive.finishSpeed = drive.forwardSpeed < 0 ? -drive.speed : drive.speed
    }
    return true
  }
  if (drive.finishedAt === undefined || drive.flight.asleep || !drive.flight.flying && !drive.speed) return false
  stepMotion(drive, braking, seconds)
  return true
}

export function sampleCar(drive: Drive): { point: TrackPoint; forward: TrackPoint } {
  return { point: drive.point, forward: [Math.cos(drive.heading), Math.sin(drive.heading)] }
}

export function visibleClock(drive: Drive) {
  if (drive.startedAt === undefined) return undefined
  if (drive.finishedAt !== undefined) return drive.finishedAt - drive.startedAt
  return drive.activeTime - drive.startedAt
}
