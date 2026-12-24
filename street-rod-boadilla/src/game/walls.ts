// Everything built that stands along a track, as obstacles: the walls of the buildings and the low walls of the streets.
// The simulation asks only the obstacles. This turns the map into them, once.
import type { BufferAttribute } from 'three'
import type { Barrier, Drawn, Elevation, Footprint } from '../editor/corridor-profile.ts'
import type { Point } from '../editor/roads.ts'
import { tileSize } from '../editor/terrain.ts'
import type { Obstacles } from './collision.ts'

// Metres on both sides of the centreline within which every building is solid.
export const builtReach = 80
// A car can climb the air above a low roof, and the ground under it would let it fall into the house.
const beyondRoof = 6
// The longest piece of a low wall that shares one height of the ground.
const piece = 4

type Leg = { lengthMeters: number; sample(distance: number): { point: Point } }
// A building of the cadastral tiles, from which the exported meshes were made.
export type SourceBuilding = { id: string; parts: { rings: Point[][]; floors: number; height?: number }[] }

export function centreline(legs: readonly Leg[], step = 2) {
  const points: Point[] = []
  for (const leg of legs) for (let along = 0; along <= leg.lengthMeters; along += step) points.push(leg.sample(along).point)
  return points
}

// The map tiles within reach of a line.
export function tilesAlong(line: readonly Point[], reach = builtReach) {
  const tiles = new Set<string>()
  for (const [x, z] of line) for (const dx of [-reach, reach]) for (const dz of [-reach, reach]) {
    tiles.add(`${Math.floor((x + dx) / tileSize)}_${Math.floor((z + dz) / tileSize)}`)
  }
  return [...tiles].sort()
}

// The outlines of the exported buildings. Their meshes stand on exactly these.
export function sourceFootprints(buildings: readonly SourceBuilding[], replaced: ReadonlySet<string>, ground: Elevation): Footprint[] {
  return buildings.filter(({ id }) => !replaced.has(id)).flatMap(({ id, parts }) => parts.map(({ rings: [ring], floors, height }) => {
    const heights = ring.map(([x, z]) => ground(x, z)), low = Math.min(...heights)
    return {
      building: id, ring, bottom: low - 1, top: Math.max(...heights) + (height ?? floors * 3.2),
      front: 0, plinth: { top: low - 1, front: 0 }, color: '#c9b69a',
    }
  }))
}

export function insideRing([x, z]: Point, ring: readonly Point[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j]
    if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

// Leave out corners that hardly bend, so that a straight wall is one piece.
function straighten(ring: readonly Point[]) {
  return ring.filter(([x, z], i) => {
    const [ax, az] = ring[(i + ring.length - 1) % ring.length], [bx, bz] = ring[(i + 1) % ring.length], long = Math.hypot(bx - ax, bz - az)
    return !long || Math.abs((bx - ax) * (z - az) - (bz - az) * (x - ax)) / long > .015
  })
}

type Box = Footprint & { minX: number; maxX: number; minZ: number; maxZ: number }
const boxed = (footprint: Footprint): Box => {
  const xs = footprint.ring.map(([x]) => x), zs = footprint.ring.map(([, z]) => z)
  return { ...footprint, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}
const holds = ({ ring, minX, maxX, minZ, maxZ }: Box, point: Point) =>
  point[0] >= minX && point[0] <= maxX && point[1] >= minZ && point[1] <= maxZ && insideRing(point, ring)

// Make the buildings solid. A footprint that lies on the road is bad data. It is left out and reported.
// Returns the footprint behind each obstacle, for whatever has to draw on the wall.
export function addBuildings(obstacles: Obstacles, footprints: readonly Footprint[], road: readonly Point[] = [], report: (building: string) => void = () => {}) {
  const wrong = new Set<string>(), boxes = footprints.filter(({ ring }) => ring.length > 2).map(boxed)
  for (const box of boxes) if (!wrong.has(box.building) && road.some(point => holds(box, point))) {
    wrong.add(box.building)
    report(box.building)
  }
  const standing = boxes.filter(({ building }) => !wrong.has(building)), faces = new Map<number, Footprint>(), runs = new Map<string, number>()
  for (const box of standing) {
    const { building, bottom, top, front, plinth } = box, ring = straighten(box.ring)
    if (!runs.has(building)) runs.set(building, obstacles.run())
    const area = ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0)
    const around = standing.filter(other => other !== box && other.minX < box.maxX + .5 && other.maxX > box.minX - .5 && other.minZ < box.maxZ + .5 && other.maxZ > box.minZ - .5)
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % ring.length], dx = to[0] - from[0], dz = to[1] - from[1], long = Math.hypot(dx, dz)
      if (long < .02) return
      // What stands against another part of a building, or against the house next door, cannot be reached.
      const outX = Math.sign(area) * dz / long * .15, outZ = -Math.sign(area) * dx / long * .15
      if ([.08, .3, .5, .7, .92].every(t => around.some(other => holds(other, [from[0] + t * dx + outX, from[1] + t * dz + outZ])))) return
      const id = obstacles.add({
        kind: 'wall', at: from, to, radius: Math.max(.05, front, plinth.front), base: bottom, bottom: 0, top: top - bottom + beyondRoof, eaves: top - bottom, run: runs.get(building),
      })
      faces.set(id, box)
    })
  }
  return faces
}

// Low walls follow the ground, so they stand in short pieces.
export function addBarriers(obstacles: Obstacles, barriers: readonly Barrier[], ground: Elevation) {
  const pieces = new Map<number, Barrier>()
  let run = 0, last: Barrier | undefined
  for (const barrier of barriers) {
    const { kind, from, to, width, height } = barrier, dx = to[0] - from[0], dz = to[1] - from[1]
    if (!last || last.kind !== kind || last.to[0] !== from[0] || last.to[1] !== from[1]) run = obstacles.run()
    last = barrier
    // A hedge gives way block by block. The rest only follows the ground.
    const count = kind === 'hedge' ? barrier.blocks?.length ?? 1 : Math.max(1, Math.ceil(Math.hypot(dx, dz) / piece))
    for (let i = 0; i < count; i++) {
      const at: Point = [from[0] + dx * i / count, from[1] + dz * i / count], end: Point = [from[0] + dx * (i + 1) / count, from[1] + dz * (i + 1) / count]
      const base = (ground(...at) + ground(...end)) / 2
      if (Number.isFinite(base)) pieces.set(obstacles.add({ kind, at, to: end, radius: width / 2, base, bottom: kind === 'hedge' ? 0 : -1, top: height, run }), barrier)
    }
  }
  return pieces
}

// The block of a barrier next to a point, and the middle of it.
export function blockAt({ from, to, blocks }: Barrier, x: number, z: number) {
  const dx = to[0] - from[0], dz = to[1] - from[1], count = blocks?.length ?? 0
  if (!count) return
  const t = ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz || 1), index = Math.max(0, Math.min(count - 1, Math.floor(t * count)))
  return { index, x: from[0] + dx * (index + .5) / count, z: from[1] + dz * (index + .5) / count, long: Math.hypot(dx, dz) / count }
}

// Take pieces out of the drawn map, and put them back.
export function createBreakage() {
  const taken = new Map<Drawn, Float32Array>()
  function write({ mesh, start, count }: Drawn, change: (at: Float32Array) => void) {
    const { position } = mesh!.geometry.attributes as { position: BufferAttribute }
    change((position.array as Float32Array).subarray(3 * start, 3 * (start + count)))
    position.addUpdateRange(3 * start, 3 * count)
    position.needsUpdate = true
  }
  return {
    // Whether anything was still there.
    take(block: readonly Drawn[] | undefined) {
      let any = false
      for (const drawn of block ?? []) if (drawn.mesh && drawn.count && !taken.has(drawn)) {
        any = true
        write(drawn, at => {
          taken.set(drawn, at.slice())
          // All its corners in one place draw nothing.
          for (let i = 3; i < at.length; i++) at[i] = at[i % 3]
        })
      }
      return any
    },
    restore() {
      for (const [drawn, before] of taken) write(drawn, at => at.set(before))
      taken.clear()
    },
    get size() { return taken.size },
  }
}
export type Breakage = ReturnType<typeof createBreakage>
