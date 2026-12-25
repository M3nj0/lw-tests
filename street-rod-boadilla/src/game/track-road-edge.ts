import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { TrackPoint } from '../track.ts'
import { surfaceNumber } from './surfaces.ts'

type Rings = readonly (readonly TrackPoint[])[] | undefined
type SurfaceAt = (x: number, z: number) => number
type Edge = readonly [TrackPoint, TrackPoint]
const rowAt = (z: number) => Math.floor(z / 4)

function boundedRings(rings: Rings) {
  return (rings ?? []).map(points => {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
    for (const [x, z] of points) {
      minX = Math.min(minX, x)
      minZ = Math.min(minZ, z)
      maxX = Math.max(maxX, x)
      maxZ = Math.max(maxZ, z)
    }
    const rows = new Map<number, Edge[]>()
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[j], b = points[i]
      if (a[1] === b[1]) continue
      const edge: Edge = [a, b], last = rowAt(Math.max(a[1], b[1]))
      for (let row = rowAt(Math.min(a[1], b[1])); row <= last; row++) {
        const edges = rows.get(row)
        if (edges) edges.push(edge)
        else rows.set(row, [edge])
      }
    }
    return { rows, minX, minZ, maxX, maxZ }
  })
}

function contains(rings: ReturnType<typeof boundedRings>, x: number, z: number) {
  const row = rowAt(z)
  for (const { rows, minX, minZ, maxX, maxZ } of rings) {
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue
    const edges = rows.get(row)
    if (!edges) continue
    let inside = false
    for (const [[ax, az], [bx, bz]] of edges) {
      if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
    }
    if (inside) return true
  }
  return false
}

// Read the same overlapping layers as the tyre raster, at their drawn polygon edges.
export function createRoadSurface(corridors: readonly CorridorSurfaces[]): SurfaceAt {
  const { grass, gravel, asphalt, stone, paving, none } = surfaceNumber
  const layers = [...corridors].reverse().map(corridor => ({
    closed: boundedRings([...corridor.islands, ...(corridor.planters ?? [])]),
    stone: boundedRings(corridor.stonePaving),
    paving: boundedRings([...corridor.paving, ...(corridor.greenPaving ?? [])]),
    holes: boundedRings(corridor.asphaltHoles),
    blocks: boundedRings(corridor.blockPaving),
    asphalt: boundedRings(corridor.asphalt),
    verge: boundedRings([...(corridor.verge ?? []), ...(corridor.gravel ?? []), ...(corridor.shoulders ?? [])]),
  }))

  return (x, z) => {
    for (const layer of layers) {
      if (contains(layer.closed, x, z)) return grass
      if (contains(layer.stone, x, z)) return stone
      if (contains(layer.paving, x, z)) return paving
      if (!contains(layer.holes, x, z)) {
        if (contains(layer.blocks, x, z)) return stone
        if (contains(layer.asphalt, x, z)) return asphalt
      }
      if (contains(layer.verge, x, z)) return gravel
    }
    return none
  }
}
