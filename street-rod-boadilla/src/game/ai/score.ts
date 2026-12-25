// What a drive is worth, and when a car is out. It only watches the drive.
import { tickSeconds } from '../clock.ts'
import type { Drive } from '../course.ts'
import { driverConfig, type DriverConfig, type ScoreVersion } from './config.ts'
import type { Place, Route } from './route.ts'

export const endings = ['finished', 'engine', 'wreck', 'stalled', 'backwards', 'offRoad', 'leftRoad', 'timeout', 'shortcut'] as const
export type Ending = typeof endings[number]

// Half widths off the centreline beyond which a metre costs no more.
const dearest: Readonly<Record<ScoreVersion, number>> = { 'score-v1': 1, 'score-v2': 3 }
export const isScoreVersion = (name: unknown): name is ScoreVersion => typeof name === 'string' && Object.hasOwn(dearest, name)

export type Episode = {
  progress: number                        // metres along the route at its furthest point
  length: number                          // of the branch that the car took
  centre: number                          // 0 in the middle of the road all the way, 1 at its edge, and up to 9 beyond it with score-v2
  time?: number                           // seconds from the start crossing to the finish crossing, only after the whole route
  ending?: Ending
}

export function scoreOf({ progress, centre, time }: Pick<Episode, 'progress' | 'centre' | 'time'>, points: DriverConfig['score'] = driverConfig.score) {
  const metres = progress * (1 - points.centre * centre)
  return time === undefined ? metres : metres + points.finish + points.second * (points.par - time)
}

// A drive that began on the way, as if the whole route had been like the part that it had left. The score then counts the way and the par time from there.
export function wholeRoute({ progress, length, centre, time }: Episode, from: number): Pick<Episode, 'progress' | 'centre' | 'time'> {
  const share = (length - from) / length
  return { progress: (progress - from) / share, centre, time: time === undefined ? undefined : time / share }
}

export function watchDrive(drive: Drive, route: Route, { score, out, decisionTicks }: DriverConfig = driverConfig) {
  let place: Place = route.locate(drive.point), best = place.distance, travelled = 0, strayed = 0, offRoadSince: number | undefined, ticksOut = 0
  let ending: Ending | undefined
  const most = dearest[score.version]
  // The distance at each decision of the last few seconds.
  const trail: number[] = [], reach = Math.round(out.stall.seconds / tickSeconds / decisionTicks)

  function judge(): Ending | undefined {
    const { wreck, harm, pilot, activeTime } = drive
    trail.push(place.distance)
    if (trail.length > reach + 1) trail.shift()
    if (drive.engineFailed) return 'engine'
    if (harm.dead || wreck.rest !== undefined || !pilot.aboard) return 'wreck'
    if (best - place.distance > out.lost) return 'backwards'
    if (offRoadSince !== undefined && activeTime - offRoadSince >= out.offRoad.seconds - 1e-6) return 'offRoad'
    if (out.stayOnRoad && ticksOut * tickSeconds > out.stayOnRoad.seconds + 1e-6) return 'leftRoad'
    if (activeTime >= out.stall.grace && trail.length > reach && place.distance - trail[0] < out.stall.metres) return 'stalled'
    if (activeTime >= out.seconds - 1e-6) return 'timeout'
  }

  return {
    get place() { return place },
    get ending() { return ending },
    // After every tick, with the metres it covered. The rules are checked on the ticks of a decision. On a pardoned tick the car may be beside the road.
    observe(metres: number, decision: boolean, pardoned = false) {
      if (ending) return ending
      place = route.locate(drive.point, place)
      best = Math.max(best, place.distance)
      travelled += metres
      strayed += metres * Math.min(most, Math.abs(place.offset) / place.halfWidth) ** 2
      if (Math.abs(place.offset) <= place.halfWidth + out.offRoad.metres) offRoadSince = undefined
      else offRoadSince ??= drive.activeTime
      if (out.stayOnRoad) {
        const { metres: limit, strictMetres = 0 } = out.stayOnRoad, beside = !pardoned && route.beyondRoad(drive.point, place) > limit
        ticksOut = beside ? ticksOut + 1 : 0
        // Near the end the lap would be over before the seconds are. Checked before the finish, so that crossing it beside the road does not count.
        if (beside && strictMetres && place.distance >= route.branches[place.branch].length - strictMetres) return ending = 'leftRoad'
      }
      // The track has no checkpoints, and its end passes close to its beginning. Only a car that has come all the way has finished.
      if (drive.finishedAt !== undefined) ending = best >= route.branches[place.branch].length - score.arrival ? 'finished' : 'shortcut'
      else if (decision) ending = judge()
      return ending
    },
    result(): Episode {
      return {
        progress: best, length: route.branches[place.branch].length, centre: travelled ? strayed / travelled : 0, ending,
        time: ending === 'finished' ? drive.finishedAt! - drive.startedAt! : undefined,
      }
    },
  }
}
