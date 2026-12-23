import type { Track, TrackPoint } from '../track.ts'
import { createMotion, lockedRpm, stepMotion, type Motion } from './dynamics.ts'
import type { Elevation } from '../editor/corridor-profile.ts'

export { canShift, lockedRpm, requestShift } from './dynamics.ts'
export type { Wheel } from './suspension.ts'

type Steer = -1 | 0 | 1
export type Gear = -1 | 0 | 1 | 2 | 3 | 4 | 5
export type Mode = 'practice' | 'race'
export type DriveInput = { throttle: boolean; brake: boolean; steer: Steer; clutch?: boolean; handbrake?: boolean }
type Gate = Track['start']

const gateHalfWidth = 5.5
const forkApproach = 35

export function createCourse(track: Track) {
  const { start, checkpoints, finish } = track
  if ('sample' in track) return { start, checkpoints, finish }
  const approach = track.legs.find(leg => track.legs.filter(exit => exit.from === leg.to).length === 2)
  if (!approach) return { start, checkpoints, finish }

  const fork = approach.sample(approach.lengthMeters)
  const exits = track.legs.filter(exit => exit.from === approach.to).map(exit => {
    const { point } = exit.sample(15)
    const x = point[0] - fork.point[0], z = point[1] - fork.point[1]
    return {
      side: x * -fork.direction[1] + z * fork.direction[0],
      alignment: (x * fork.direction[0] + z * fork.direction[1]) / Math.hypot(x, z),
    }
  }).sort((a, b) => a.side - b.side)
  return { start, checkpoints, finish, fork, defaultExit: exits[0].alignment >= exits[1].alignment ? -1 : 1 }
}

export type Course = ReturnType<typeof createCourse>
export type Drive = Motion & {
  forkChoice: Steer
  activeTime: number
  checkpoint: number
  startedAt?: number
  finishedAt?: number
}

export function engineRpm({ speed, gear, rpm }: Pick<Drive, 'speed' | 'gear'> & { rpm?: number }) {
  return rpm ?? Math.max(900, lockedRpm(speed, gear))
}

export function createDrive(course: Course, ground: Elevation = () => 0): Drive {
  const { point: [x, z], direction: [dx, dz] } = course.start
  return {
    ...createMotion([x - 4 * dx, z - 4 * dz], Math.atan2(dz, dx), ground),
    forkChoice: 0, activeTime: 0, checkpoint: 0,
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

export function forkIndicator(course: Course, drive: Drive) {
  const { fork } = course
  if (!fork || along(fork, drive.point) >= 0 ||
      Math.hypot(drive.point[0] - fork.point[0], drive.point[1] - fork.point[1]) > forkApproach) return undefined
  return (drive.forkChoice || course.defaultExit) === -1 ? 'left' : 'right'
}

export function stepDrive(course: Course, drive: Drive, input: DriveInput, seconds: number) {
  if (drive.finishedAt !== undefined || seconds <= 0) return 0
  if (input.steer && forkIndicator(course, drive)) drive.forkChoice = input.steer

  const from = drive.point
  const heading = drive.heading
  const travel = stepMotion(drive, input, seconds)
  const to = drive.point
  const time = drive.activeTime
  drive.activeTime += seconds

  let latestCrossing = 0
  if (drive.startedAt === undefined) {
    const start = crossing(course.start, from, to)
    if (start === undefined) return travel
    drive.startedAt = time + start * seconds
    latestCrossing = start
  }

  while (drive.checkpoint < course.checkpoints.length) {
    const checkpoint = crossing(course.checkpoints[drive.checkpoint], from, to)
    if (checkpoint === undefined || checkpoint < latestCrossing) return travel
    latestCrossing = checkpoint
    drive.checkpoint++
  }
  const finish = crossing(course.finish, from, to)
  if (finish === undefined || finish < latestCrossing) return travel

  drive.finishedAt = time + finish * seconds
  drive.speed = drive.forwardSpeed = drive.vx = drive.vz = drive.yawRate = 0
  drive.point = [from[0] + (to[0] - from[0]) * finish, from[1] + (to[1] - from[1]) * finish]
  drive.heading = heading + (drive.heading - heading) * finish
  return travel * finish
}

export function sampleCar(drive: Drive): { point: TrackPoint; forward: TrackPoint } {
  return { point: drive.point, forward: [Math.cos(drive.heading), Math.sin(drive.heading)] }
}

export function visibleClock(mode: Mode, drive: Drive) {
  if (drive.startedAt === undefined) return undefined
  if (drive.finishedAt !== undefined) return drive.finishedAt - drive.startedAt
  if (mode === 'race') return drive.activeTime - drive.startedAt
}
