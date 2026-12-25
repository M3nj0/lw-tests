// The record of a trained drive: its commands, so that the game can play it back, and what the car did at each metre, to compare a player with it.
import type { Gear } from '../course.ts'
import type { DriverConfig } from './config.ts'
import { runEpisode } from './episode.ts'
import type { Policy } from './policy.ts'
import type { Route } from './route.ts'
import type { Frame } from './session.ts'
import type { World } from './world.ts'

export type Span = Frame & { ticks: number }
export type Check = { tick: number; x: number; z: number; heading: number; speed: number; rpm: number; gear: Gear }
export type LapShift = { metre: number; from: Gear; to: Gear; rpm: number; speed: number }

export const lapColumns = ['metre', 'time', 'speed', 'gear', 'rpm', 'offset', 'throttle', 'brake', 'handbrake'] as const
const checkEvery = 600
const round = (value: number) => Math.round(value * 1000) / 1000
const same = (a: Frame, b: Frame) => a.steer === b.steer && a.throttle === b.throttle && a.brake === b.brake && a.handbrake === b.handbrake && a.clutch === b.clutch

export function recordLap(world: World, route: Route, policy: Policy, seed: number, config: DriverConfig, identity: { simulation: string; runtime: string }) {
  const frames: Span[] = [], checks: Check[] = [], shifts: LapShift[] = [], metres: number[][] = []
  let tick = 0, gear: Gear = 0, rpm = 900, speed = 0, branch = 0, last: Check | undefined, startedAt: number | undefined, finishedAt: number | undefined
  const ran = runEpisode(world, route, policy, seed, config, (drive, frame, place) => {
    tick++
    const span = frames[frames.length - 1]
    if (span && frame.shift === undefined && same(span, frame)) span.ticks++
    else frames.push({ ticks: 1, ...frame })
    // The revs and the speed from just before the lever moved.
    if (drive.gear !== gear) shifts.push({ metre: round(place.distance), from: gear, to: drive.gear, rpm: round(rpm), speed: round(speed) })
    ;({ gear, rpm, speed, startedAt, finishedAt } = drive)
    last = { tick, x: drive.point[0], z: drive.point[1], heading: drive.heading, speed, rpm, gear }
    if (tick % checkEvery === 0) checks.push(last)
    branch = place.branch
    while (metres.length <= place.distance) {
      metres.push([metres.length, round(drive.activeTime), round(speed), gear, round(rpm), round(place.offset), +(drive.throttle > 0), +frame.brake, +frame.handbrake])
    }
  })
  if (last && checks[checks.length - 1] !== last) checks.push(last)
  return {
    schema: 1,
    recording: {
      schema: 1, hz: 120, track: world.trackId, mode: 'practice', identity, initial: { seed, signalAt: null }, frames, checks,
      end: { tick, status: ran.ending === 'finished' ? 'finished' : 'stopped', startedAt: startedAt ?? null, finishedAt: finishedAt ?? null },
    },
    result: { ending: ran.ending, score: ran.score, progress: ran.progress, centre: ran.centre, time: ran.time ?? null },
    route: { branch, length: route.branches[branch].length },
    metres: { columns: lapColumns, rows: metres },
    shifts,
  }
}
export type Lap = ReturnType<typeof recordLap>
