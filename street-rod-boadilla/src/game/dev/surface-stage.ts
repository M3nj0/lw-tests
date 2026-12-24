import { surfaceNumber, type SurfaceId, type TerrainMap } from '../surfaces.ts'
import type { TrackPoint } from '../../track.ts'

type Leg = { lengthMeters: number; sample(distance: number): { point: TrackPoint; direction: TrackPoint } }
const stretch = 20

// A place on the track from which one short move of the wheel leads onto a surface, or straight ahead when the road itself is made of it.
export function besideSurface(legs: readonly Leg[], terrain: Pick<TerrainMap, 'surfaceAt'>, id: SurfaceId) {
  const wanted = surfaceNumber[id]
  const at = ({ point: [x, z], direction: [dx, dz] }: ReturnType<Leg['sample']>, right: number) => terrain.surfaceAt(x - right * dz, z + right * dx)
  // The widest strip first. Some shoulders are only a metre wide.
  for (const width of [3, 1.7, .7]) for (const offset of [0, 3.5, 4, 4.5, 5, 6, 7, 8, 10, 12, 14]) for (const leg of legs) for (let along = 0; along + stretch < leg.lengthMeters; along += 2) {
    for (const side of offset ? [1, -1] : [1]) {
      let all = true
      for (let step = 0; step <= stretch && all; step += 2) {
        const place = leg.sample(along + step)
        all = at(place, side * offset) === wanted && (!offset || at(place, side * (offset + width)) === wanted && at(place, side * (offset - 3)) !== wanted)
      }
      if (!all) continue
      const { point: [x, z], direction } = leg.sample(offset ? along : Math.max(0, along - stretch)), right = offset && side * (offset - 2.6)
      return { point: [x - right * direction[1], z + right * direction[0]] as TrackPoint, direction }
    }
  }
}
