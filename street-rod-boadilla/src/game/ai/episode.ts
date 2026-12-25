// A whole drive with a driver at the wheel, from the staged car until it finishes or is out.
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { driverConfig, stayOnRoad, type DriverConfig } from './config.ts'
import { observationSize, observe } from './observation.ts'
import type { Policy } from './policy.ts'
import type { Place, Route } from './route.ts'
import { scoreOf, watchDrive, wholeRoute, type Episode } from './score.ts'
import { createSession, type Frame, type SessionWorld } from './session.ts'
import { placeCar, type Trial } from './trial.ts'

export type Ran = Episode & { score: number; ticks: number }
// Called after every tick, with the frame that the tick consumed.
export type Witness = (drive: Drive, frame: Frame, place: Place) => void

export function runEpisode(world: SessionWorld, route: Route, policy: Policy, seed: number, config: DriverConfig = driverConfig, witness?: Witness, { start, scares = [] }: Trial = {}): Ran {
  const session = createSession(world, seed), { drive } = session
  if (start) placeCar(drive, route, world, start)
  const watch = watchDrive(drive, route, config), seen = new Float32Array(observationSize), from = start ? watch.place.distance : 0
  const { afterStart, afterScare } = config.out.stayOnRoad ?? stayOnRoad
  let scared = 0, until = 0, pardoned = start ? Math.round(afterStart / tickSeconds) : 0
  while (!watch.ending) {
    if (session.ticks >= until && scared < scares.length && watch.place.distance >= scares[scared].metre) {
      until = session.ticks + Math.round(scares[scared++].seconds / tickSeconds)
      pardoned = until + Math.round(afterScare / tickSeconds)
    }
    const frame: Frame = session.ticks < until ? scares[scared - 1].held : policy(observe(drive, route, watch.place, seen), drive.gear), { shift, ...held } = frame
    for (let i = 0; i < config.decisionTicks && !watch.ending; i++) {
      const consumed: Frame = i ? held : frame
      const metres = session.step(consumed)
      watch.observe(metres, i === config.decisionTicks - 1, session.ticks <= pardoned)
      witness?.(drive, consumed, watch.place)
    }
  }
  const episode = watch.result()
  return { ...episode, score: scoreOf(start ? wholeRoute(episode, from) : episode, config.score), ticks: session.ticks }
}
