import { surfaceNumber, type SurfaceId, type TerrainMap } from '../surfaces.ts'
import type { Kerb } from '../../editor/corridor-profile.ts'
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

// A place on the asphalt `before` metres from a kerb with firm ground behind it, facing it at an angle in degrees.
export function facingKerb(kerbs: readonly Kerb[], terrain: Pick<TerrainMap, 'surfaceAt'>, angle: number, near: TrackPoint, before = 22) {
  const { asphalt, paving, grass } = surfaceNumber
  let best: { point: TrackPoint; direction: TrackPoint } | undefined, closest = Infinity
  for (const [[ax, az], [bx, bz]] of kerbs) {
    const dx = bx - ax, dz = bz - az, long = Math.hypot(dx, dz), x = (ax + bx) / 2, z = (az + bz) / 2
    const distance = Math.hypot(x - near[0], z - near[1])
    if (long < 1 || distance > closest) continue
    for (const side of [1, -1]) {
      const cos = Math.cos(angle * Math.PI / 180) / long, sin = side * Math.sin(angle * Math.PI / 180) / long
      const direction: TrackPoint = [dx * cos - dz * sin, dz * cos + dx * sin]
      const at = (ahead: number) => terrain.surfaceAt(x + ahead * direction[0], z + ahead * direction[1])
      const clear = (from: number, to: number, wanted: number[]) => {
        for (let ahead = from; ahead <= to; ahead++) if (!wanted.includes(at(ahead))) return false
        return true
      }
      if (!clear(-before - 3, -2, [asphalt]) || !clear(2, 5, [paving, grass])) continue
      closest = distance
      best = { point: [x - before * direction[0], z - before * direction[1]], direction }
    }
  }
  return best
}
