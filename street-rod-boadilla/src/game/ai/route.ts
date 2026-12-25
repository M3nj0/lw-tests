// The centreline of the track as a length in metres, once for each way through its junctions.
import type { Track, TrackPoint } from '../../track.ts'
import { surfaceNumber, type TerrainMap } from '../surfaces.ts'

// Where something is along the route. Passing it back to `locate` keeps the next answer nearby.
export type Hint = { branch: number; distance: number }
export type Place = Hint & {
  offset: number                          // metres off the centreline, positive on the right
  heading: number                         // of the route there, in radians
  halfWidth: number
}

const window = 8                          // metres around the hint in which the car can be a tick later
const settles = 12                        // metres after a junction from which the branch is certain
const widest = 8, typical = 4.5           // metres from the centreline to the edge of the road
const roadway = new Set<number>([surfaceNumber.asphalt, surfaceNumber.stone])

export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

type Leg = Track['legs'][number] & { from?: string; to?: string }

// Every way from the start to the finish, as the legs that it takes.
function waysOf(legs: readonly Leg[]) {
  const ways: Leg[][] = []
  const walk = (way: Leg[]) => {
    const { to } = way[way.length - 1], next = to === undefined ? [] : legs.filter(leg => leg.from === to)
    if (!next.length) ways.push(way)
    for (const leg of next) walk([...way, leg])
  }
  const ends = new Set(legs.map(({ to }) => to))
  for (const leg of legs) if (leg.from === undefined || !ends.has(leg.from)) walk([leg])
  return ways
}

const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]

function measure(way: readonly Leg[], terrain?: TerrainMap) {
  const length = way.reduce((sum, { lengthMeters }) => sum + lengthMeters, 0), count = Math.ceil(length)
  const at = (distance: number): TrackPoint => {
    for (const leg of way) {
      if (distance <= leg.lengthMeters) return leg.sample(distance).point
      distance -= leg.lengthMeters
    }
    const last = way[way.length - 1]
    return last.sample(last.lengthMeters).point
  }
  // One point for each metre, and the end.
  const points = Array.from({ length: count + 1 }, (_, i) => at(Math.min(i, length)))
  const headings = points.map((_, i) => {
    const [ax, az] = points[Math.max(0, i - 3)], [bx, bz] = points[Math.min(count, i + 3)]
    return Math.atan2(bz - az, bx - ax)
  })
  // How far the road goes on each side. A side street or a strip of paving must not widen or end it, so the middle value of 20 m counts.
  const free = points.map(([x, z], i) => [-1, 1].map(side => {
    const nx = -Math.sin(headings[i]) * side, nz = Math.cos(headings[i]) * side
    if (!terrain || !roadway.has(terrain.surfaceAt(x, z))) return
    let edge = 0
    for (let away = .25; away <= widest && away - edge <= 1; away += .25) if (roadway.has(terrain.surfaceAt(x + nx * away, z + nz * away))) edge = away
    return edge
  }))
  const widths = [0, 1].map(side => points.map((_, i) =>
    median(free.slice(Math.max(0, i - 10), i + 11).flatMap(both => both[side] ?? [])) ?? typical))
  return { length, points, headings, left: widths[0], right: widths[1] }
}

export function createRoute(track: Pick<Track, 'legs'>, terrain?: TerrainMap) {
  const ways = waysOf(track.legs), branches = ways.map(way => measure(way, terrain))
  // Up to here two branches are the same road.
  const shared = ways.map(a => ways.map(b => {
    let metres = 0
    for (let i = 0; i < a.length && a[i] === b[i]; i++) metres += a[i].lengthMeters
    return metres
  }))
  let bestAway = 0, bestOffset = 0

  // The nearest place of a branch between two distances.
  function nearest(branch: number, from: number, to: number) {
    const { points, length } = branches[branch], last = points.length - 2
    let found = 0
    bestAway = Infinity
    for (let i = Math.max(0, Math.floor(from)); i <= Math.min(last, Math.floor(to)); i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1], dx = bx - ax, dz = bz - az
      const t = ((spotX - ax) * dx + (spotZ - az) * dz) / (dx * dx + dz * dz), on = Math.max(0, Math.min(1, t))
      const awayX = spotX - ax - on * dx, awayZ = spotZ - az - on * dz, away = Math.hypot(awayX, awayZ)
      if (away >= bestAway) continue
      bestAway = away
      const across = (spotZ - az) * dx - (spotX - ax) * dz
      // Straight ahead of either end the car is not beside the road.
      bestOffset = i === 0 && t < 0 || i === last && t > 1 ? across / Math.hypot(dx, dz) : Math.sign(across) * away
      found = Math.min(length, i + on * Math.min(1, length - i))
    }
    return found
  }
  let spotX = 0, spotZ = 0

  // The value of a list with one entry for each metre, between its entries.
  function between(list: readonly number[], distance: number) {
    const at = Math.max(0, Math.min(list.length - 1, distance)), i = Math.min(list.length - 2, Math.floor(at))
    return list[i] + (list[i + 1] - list[i]) * (at - i)
  }
  function headingAt(branch: number, distance: number) {
    const { headings } = branches[branch], at = Math.max(0, Math.min(headings.length - 1, distance)), i = Math.min(headings.length - 2, Math.floor(at))
    return headings[i] + wrap(headings[i + 1] - headings[i]) * (at - i)
  }

  return {
    branches: branches.map(({ length }) => ({ length })),
    headingAt,
    // Metres of road on the left and on the right of the centreline.
    leftAt: (branch: number, distance: number) => between(branches[branch].left, distance),
    rightAt: (branch: number, distance: number) => between(branches[branch].right, distance),
    // Metres beyond the edge of the road on the side of the car. Asphalt and stone are road however far away they are, such as those of a junction.
    beyondRoad([x, z]: TrackPoint, { branch, distance, offset }: Pick<Place, 'branch' | 'distance' | 'offset'>) {
      const beyond = Math.max(0, offset - between(branches[branch].right, distance), -offset - between(branches[branch].left, distance))
      return beyond && terrain && roadway.has(terrain.surfaceAt(x, z)) ? 0 : beyond
    },
    pointAt(branch: number, distance: number): TrackPoint {
      const { points, length } = branches[branch], at = Math.max(0, Math.min(length, distance)), i = Math.min(points.length - 2, Math.floor(at))
      const t = (at - i) / Math.min(1, length - i), [ax, az] = points[i], [bx, bz] = points[i + 1]
      return [ax + (bx - ax) * t, az + (bz - az) * t]
    },
    // Without a hint it looks at the whole route.
    locate([x, z]: TrackPoint, hint?: Hint): Place {
      spotX = x
      spotZ = z
      const from = hint ? hint.distance - window : 0, to = hint ? hint.distance + window : Infinity
      let branch = hint?.branch ?? 0, distance = nearest(branch, from, to), away = bestAway, offset = bestOffset
      for (let other = 0; other < branches.length; other++) {
        // Past the junction the car stays on its branch.
        if (other === branch || hint && hint.distance > shared[hint.branch][other] + settles) continue
        const there = nearest(other, from, to)
        if (bestAway >= away - 1e-6) continue
        branch = other
        distance = there
        away = bestAway
        offset = bestOffset
      }
      return { branch, distance, offset, heading: headingAt(branch, distance), halfWidth: (between(branches[branch].left, distance) + between(branches[branch].right, distance)) / 2 }
    },
  }
}
export type Route = ReturnType<typeof createRoute>
