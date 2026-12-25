// A whole drive with a driver at the wheel, from the staged car until it finishes or is out.
import type { Drive } from '../course.ts'
import { driverConfig, type DriverConfig } from './config.ts'
import { observationSize, observe } from './observation.ts'
import type { Policy } from './policy.ts'
import type { Place, Route } from './route.ts'
import { scoreOf, watchDrive, type Episode } from './score.ts'
import { createSession, type Frame, type SessionWorld } from './session.ts'

export type Ran = Episode & { score: number; ticks: number }
// Called after every tick, with the frame that the tick consumed.
export type Witness = (drive: Drive, frame: Frame, place: Place) => void

export function runEpisode(world: SessionWorld, route: Route, policy: Policy, seed: number, config: DriverConfig = driverConfig, witness?: Witness): Ran {
  const session = createSession(world, seed), { drive } = session, watch = watchDrive(drive, route, config), seen = new Float32Array(observationSize)
  while (!watch.ending) {
    const frame = policy(observe(drive, route, watch.place, seen), drive.gear), { shift, ...held } = frame
    for (let i = 0; i < config.decisionTicks && !watch.ending; i++) {
      const consumed: Frame = i ? held : frame
      const metres = session.step(consumed)
      watch.observe(metres, i === config.decisionTicks - 1)
      witness?.(drive, consumed, watch.place)
    }
  }
  const episode = watch.result()
  return { ...episode, score: scoreOf(episode, config.score), ticks: session.ticks }
}
