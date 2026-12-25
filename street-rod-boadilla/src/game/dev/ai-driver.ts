// The trained driver at the wheel of the real game. It drives with the code of the trainer in `../ai/`, and what it decides goes through the tick of the player.
// Development only. The client loads it behind import.meta.env.DEV, because its models must stay out of the production build.
import type { Track } from '../../track.ts'
import { decodeModel } from '../ai/model.ts'
import { observationSize, observe } from '../ai/observation.ts'
import { createPolicy, type Policy } from '../ai/policy.ts'
import { createRoute, type Place } from '../ai/route.ts'
import { idleFrame, type Frame } from '../ai/session.ts'
import type { Drive, DriveInput, Gear } from '../course.ts'
import type { TerrainMap } from '../surfaces.ts'

export const aiModels = ['robust', 'clean', 'fast'] as const // the first one drives until the lab picks another
export type AiModel = typeof aiModels[number]

const jump = 5                            // metres that no car covers in a tick, so the lab has moved it

export function createAiDriver(track: Pick<Track, 'legs'>, terrain: TerrainMap, files: Record<AiModel, string>) {
  const models = { robust: decodeModel(files.robust), clean: decodeModel(files.clean), fast: decodeModel(files.fast) }, route = createRoute(track, terrain), seen = new Float32Array(observationSize)
  let on = false, model = models[aiModels[0]], last: number | undefined
  // What it knows of the drive that it is in. A new drive starts without any of it.
  let driven: Drive | undefined, policy: Policy, place: Place, held: Omit<Frame, 'shift'>, ticks = 0, x = 0, z = 0, own = false

  function noteFinish() {
    if (own && driven?.finishedAt !== undefined && driven.startedAt !== undefined) last = driven.finishedAt - driven.startedAt
  }

  return {
    // Whoever drives, the change holds from the next tick.
    enable(wanted: boolean) {
      noteFinish()
      driven = undefined
      on = wanted
    },
    // Another model takes over from the next tick, also in the middle of a drive. The time of the one before does not belong to it.
    pick(name: AiModel) {
      model = models[name]
      driven = undefined
      last = undefined
    },
    // Seconds of the last drive that it brought to the finish.
    get finish() {
      noteFinish()
      return last
    },
    // What the next tick takes. Call it before every tick, with what the player does.
    frame(drive: Drive, input: DriveInput, gear?: Gear): [DriveInput, Gear?] {
      if (!on) return [input, gear]
      if (drive.signalAt !== undefined && drive.activeTime < drive.signalAt - 1e-6) return [idleFrame]
      const { weights, config, layers } = model, [nowX, nowZ] = drive.point
      if (drive !== driven) {
        noteFinish()
        driven = drive
        own = drive.finishedAt === undefined // a drive that was over already is nobody's finish
        policy = createPolicy(weights, config, layers)
        place = route.locate(drive.point)
        ticks = 0
      } else place = route.locate(drive.point, Math.hypot(nowX - x, nowZ - z) > jump ? undefined : place)
      x = nowX
      z = nowZ
      // Like in `runEpisode`, a decision holds for a few ticks and its shift belongs to the first of them.
      if (ticks++ % config.decisionTicks) return [held]
      const { shift, ...rest } = policy(observe(drive, route, place, seen), drive.gear)
      held = rest
      return [held, shift]
    },
  }
}

export async function loadAiDriver(track: Pick<Track, 'legs'>, terrain: TerrainMap) {
  const [{ default: robust }, { default: clean }, { default: fast }] = await Promise.all([
    import('../ai/models/track-1-robust.json?raw'), import('../ai/models/track-1-clean.json?raw'), import('../ai/models/track-1.json?raw'),
  ])
  return createAiDriver(track, terrain, { robust, clean, fast })
}
