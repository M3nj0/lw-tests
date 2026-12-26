// Sector best takes the player's controls from the start signal. The client loads the driver and its model only in development.
import type { Track } from '../../track.ts'
import { createSectorPolicy, type SectorModel } from '../ai/sector-policy.ts'
import { idleFrame } from '../ai/session.ts'
import type { Drive, DriveInput, Gear } from '../course.ts'
import type { TerrainMap } from '../surfaces.ts'

const jump = 5 // metres that a lab move or a rejoin can cover in one tick

export function createAiDriver(track: Pick<Track, 'legs'>, terrain: TerrainMap, model: SectorModel,
  ...variants: (SectorModel & { car: Drive['model'] })[]) {
  const forCar = (car: Drive['model']) => variants.find(row => row.car === car) ?? model
  let on = false, last: number | undefined
  let current: { drive: Drive; policy: ReturnType<typeof createSectorPolicy>; x: number; z: number } | undefined

  function noteFinish() {
    const drive = current?.drive
    if (drive?.finishedAt !== undefined && drive.startedAt !== undefined) last = drive.finishedAt - drive.startedAt
  }

  return {
    ghostCar(car: Drive['model']) { return forCar(car) === model ? 'hatch' as const : car },
    enable(wanted: boolean) {
      noteFinish()
      current = undefined
      on = wanted
    },
    get finish() {
      noteFinish()
      return last
    },
    // Called once per physics tick. The policy owns its progress through each sector.
    frame(drive: Drive, input: DriveInput, gear?: Gear): [DriveInput, Gear?] {
      if (!on) return [input, gear]
      if (drive.finishedAt !== undefined || drive.signalAt !== undefined && drive.activeTime < drive.signalAt - 1e-6) return [idleFrame]
      const [x, z] = drive.point
      if (current?.drive !== drive || Math.hypot(x - current.x, z - current.z) > jump) {
        noteFinish()
        current = { drive, policy: createSectorPolicy(track, terrain, forCar(drive.model)), x, z }
      }
      current.x = x
      current.z = z
      const { shift, ...held } = current.policy(drive)
      return [held, shift]
    },
  }
}

export async function loadAiDriver(track: Pick<Track, 'legs'>, terrain: TerrainMap, id = 'track-1-v1-draft') {
  if (id === 'track-2') {
    const [hatch, mini, torino] = await Promise.all([
      import('../ai/models/track-2-sectors.json?raw'),
      import('../ai/models/track-2-mini.json?raw'),
      import('../ai/models/track-2-torino.json?raw'),
    ])
    return createAiDriver(track, terrain, JSON.parse(hatch.default), JSON.parse(mini.default), JSON.parse(torino.default))
  }
  const { default: encoded } = await import('../ai/models/track-1-sectors.json?raw')
  return createAiDriver(track, terrain, JSON.parse(encoded) as SectorModel)
}
