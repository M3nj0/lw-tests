// What lies under each wheel. Part of the simulation: it reads no clock and no Math.random, and knows nothing about three.js.
import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { Point } from '../editor/roads.ts'

export type SurfaceId = 'none' | 'asphalt' | 'stone' | 'paving' | 'gravel' | 'grass'

export type Surface = {
  id: SurfaceId
  grip: number                            // share of the hold of asphalt
  drag: number                            // rolling resistance, in times that of asphalt
  slip: number                            // degrees that the tail hangs out in a hard turn, on top of those of asphalt
  answer: number                          // how fast the car follows the steering, 1 like on asphalt
  sink: number                            // metres that a wheel sinks in at most, unevenly
  loose: boolean                          // it gives way under the tyre, so it takes no rubber and does not squeal
}

const row = (id: SurfaceId, grip: number, drag: number, slip = 0, answer = 1, sink = 0): Surface =>
  ({ id, grip, drag, slip, answer, sink, loose: sink > 0 })

// The place in this list is the number that the map and the wheels store. Outside the traced corridors there is no data,
// and the car drives as on asphalt.
export const surfaces: readonly Surface[] = [
  row('none', 1, 1),
  row('asphalt', 1, 1),
  row('stone', .92, 1, 1),
  row('paving', .85, 1, 2),
  row('gravel', .6, 4, 13, .8, .014),
  row('grass', .5, 7, 9, .5, .035),
]
export const surfaceNumber = Object.fromEntries(surfaces.map(({ id }, i) => [id, i])) as Record<SurfaceId, number>

const cellSize = .25
const side = 128                          // cells along a chunk of 32 m
const covered = 0x80
const key = (col: number, row: number) => (col + 32768) * 65536 + row + 32768

type Rings = readonly (readonly Point[])[] | undefined

// Where the wheels stand, painted once into a raster of cells of 25 cm. Each lookup reads one byte.
export function createTerrainMap(corridors: readonly CorridorSurfaces[]) {
  const chunks = new Map<number, Uint8Array>()

  // The cells `from` to `to` of a row, one chunk after the other.
  function span(row: number, from: number, to: number, value: (old: number) => number) {
    const across = Math.floor(row / side), line = (row & side - 1) * side
    for (let col = from; col <= to;) {
      const at = key(Math.floor(col / side), across), end = Math.min(to, col | side - 1)
      let chunk = chunks.get(at)
      if (!chunk) chunks.set(at, chunk = new Uint8Array(side * side))
      for (; col <= end; col++) {
        const i = line + (col & side - 1)
        chunk[i] = value(chunk[i])
      }
    }
  }

  // Every cell whose centre lies inside a ring, row by row.
  function fill(rings: Rings, value: (old: number) => number) {
    for (const ring of rings ?? []) {
      // Where each row of cell centres crosses the ring.
      const crossings = new Map<number, number[]>()
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j], [bx, bz] = ring[i]
        const end = Math.max(az, bz) / cellSize - .5
        for (let row = Math.ceil(Math.min(az, bz) / cellSize - .5); row < end; row++) {
          const x = (bx - ax) * ((row + .5) * cellSize - az) / (bz - az) + ax, cuts = crossings.get(row)
          if (cuts) cuts.push(x)
          else crossings.set(row, [x])
        }
      }
      for (const [row, cuts] of crossings) {
        cuts.sort((a, b) => a - b)
        for (let i = 1; i < cuts.length; i += 2) {
          span(row, Math.ceil(cuts[i - 1] / cellSize - .5), Math.ceil(cuts[i] / cellSize - .5) - 1, value)
        }
      }
    }
  }

  // The same order as on the ground of the map: a later corridor covers an earlier one, and the last layer of a corridor covers the rest.
  for (const layers of corridors) {
    const { grass, gravel, asphalt, stone, paving } = surfaceNumber
    fill(layers.dryVerge, old => old || grass)
    fill(layers.verge, () => grass)
    fill(layers.gravel, () => gravel)
    fill(layers.shoulders, () => gravel)
    fill(layers.asphaltHoles, old => old | covered)
    fill(layers.asphalt, old => old & covered ? old : asphalt)
    fill(layers.blockPaving, old => old & covered ? old : stone)
    fill(layers.asphaltHoles, old => old & ~covered)
    for (const rings of [layers.paving, layers.greenPaving]) fill(rings, () => paving)
    fill(layers.stonePaving, () => stone)
    fill(layers.planters, () => grass)
    fill(layers.islands, () => grass)
  }

  return {
    // The number of the surface at a point.
    surfaceAt(x: number, z: number) {
      const col = Math.floor(x / cellSize), row = Math.floor(z / cellSize)
      const chunk = chunks.get(key(Math.floor(col / side), Math.floor(row / side)))
      return chunk ? chunk[(row & side - 1) * side + (col & side - 1)] : 0
    },
    get chunks() { return chunks.size },
  }
}
export type TerrainMap = ReturnType<typeof createTerrainMap>

// How deep a soft surface lets a wheel sink at a point, 0 to 1. Long waves with a shorter one on top, fixed in the world.
export function softness(x: number, z: number) {
  return .5 + .3 * Math.sin(1.9 * x + .8 * z) * Math.sin(1.7 * z - .7 * x + 1) + .2 * Math.sin(5.3 * x - 3.1 * z) * Math.sin(4.7 * z + 2.9 * x)
}
