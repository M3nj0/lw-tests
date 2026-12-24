import { footprint, type CrashTier, type LineOfSight, type Obstacle, type Side } from '../collision.ts'
import type { Stunt } from '../chassis.ts'
import type { TrackPoint } from '../../track.ts'

// Closing speeds in km/h that stand for each tier.
export const stageSpeeds: Record<CrashTier, number> = { tap: 4, scrape: 14, hit: 32, crash: 90, wreck: 150 }

const slide = 1.1

// How the car has to move, and where a bollard has to stand in car space, for the car to hit it with a zone at a closing speed.
// The middle of each zone on the outline of the car, for damage without a crash.
export function placeOf(zone: Side) {
  const right = zone.endsWith('right') ? 1 : zone.endsWith('left') ? -1 : 0
  if (zone === 'left' || zone === 'right') return { ahead: .2, right: right * footprint.width }
  return { ahead: (zone.startsWith('front') ? 1 : -1) * (right ? 1.7 : footprint.length), right: right * .85 }
}

export function stageImpact(zone: Side, kmh: number, radius: number) {
  const closing = kmh / 3.6
  if (zone === 'left' || zone === 'right') {
    // The car slides sideways into the stone.
    const side = zone === 'right' ? 1 : -1, speed = closing / Math.sin(slide), lead = .05
    return {
      speed, sideslip: side * slide, reverse: false,
      ahead: .35 + speed * Math.cos(slide) * lead, right: side * (footprint.width + radius + closing * lead),
    }
  }
  const reverse = zone.startsWith('rear'), lead = reverse ? .1 : .25
  const right = zone.endsWith('right') ? .76 : zone.endsWith('left') ? -.76 : .12
  return { speed: closing, sideslip: 0, reverse, ahead: (reverse ? -1 : 1) * (footprint.length + radius + closing * lead), right }
}

// A blow that sets each stunt off.
export const stuntStages: Record<Stunt, { zone: Side; kmh: number }> = {
  barrel: { zone: 'front-right', kmh: 130 }, flip: { zone: 'front', kmh: 140 }, corkscrew: { zone: 'front-left', kmh: 140 },
  side: { zone: 'front-right', kmh: 110 }, roof: { zone: 'front', kmh: 130 },
  hero: { zone: 'front-right', kmh: 130 }, teeter: { zone: 'front-left', kmh: 90 },
}

// Six bollards in a row down the middle of the way, as far apart as those at the palace.
export function stageRow(kmh: number, radius: number, count = 6) {
  return Array.from({ length: count }, (_, i) => ({ ahead: footprint.length + radius + .25 * kmh / 3.6 + i * 1.8, right: .12 }))
}

// The place on the last leg of the track that lies `before` metres ahead of its first bollard, and the way the track runs there.
export function approach(legs: readonly { lengthMeters: number; sample(distance: number): { point: TrackPoint; direction: TrackPoint } }[],
  bollards: readonly { point: readonly [number, number] }[], before = 60) {
  const leg = legs[legs.length - 1]
  for (let along = 0; along < leg.lengthMeters; along++) {
    const { point: [x, z] } = leg.sample(along)
    if (bollards.some(({ point }) => Math.hypot(point[0] - x, point[1] - z) < 8)) return leg.sample(Math.max(0, along - before))
  }
}

// Angles in degrees and speeds in km/h of the grid of hits on a wall.
export const wallAngles = [5, 15, 30, 60, 90] as const, wallSpeeds = [30, 60, 100, 160] as const

export type Face = { from: TrackPoint; way: TrackPoint; out: TrackPoint; long: number } // unit vectors along a wall and out of it
type Terrain = { surfaceAt(x: number, z: number): number }

// The longest wall of its kind near the track with firm, open ground in front of it, seen from the side of the road.
// `behind` metres have to be free on the other side as well, for a car that goes through.
export function openWall(walls: readonly Pick<Obstacle, 'ax' | 'az' | 'bx' | 'bz'>[], terrain: Terrain, road: readonly TrackPoint[], sight: LineOfSight, near: TrackPoint, deep = 13, behind = 0): Face | undefined {
  let best: Face | undefined, most = -Infinity
  for (const { ax, az, bx, bz } of walls) {
    const dx = bx - ax, dz = bz - az, long = Math.hypot(dx, dz), mx = (ax + bx) / 2, mz = (az + bz) / 2
    if (long < 3 || !road.some(([x, z]) => Math.hypot(x - mx, z - mz) < 30)) continue
    const score = Math.min(long, 30) - .02 * Math.hypot(mx - near[0], mz - near[1])
    if (score <= most) continue
    for (const side of [1, -1]) {
      const way: TrackPoint = [side * dx / long, side * dz / long], out: TrackPoint = [-way[1], way[0]], from: TrackPoint = side > 0 ? [ax, az] : [bx, bz]
      // The way in, and the length of the wall itself, with room for the car.
      const at = (along: number, away: number): [number, number, number] => [from[0] + along * way[0] + away * out[0], 0, from[1] + along * way[1] + away * out[1]]
      let clear = [.7, 2.4].every(away => sight(...at(-14, away), ...at(long + 6, away)) === 1) && sight(...at(-14, 5), ...at(2, .7)) === 1
      for (let along = 1; along < long && clear; along += 2) {
        const x = from[0] + along * way[0], z = from[1] + along * way[1]
        for (let away = 4; away <= deep && clear; away += 3) clear = [1, 2, 3].includes(terrain.surfaceAt(x + away * out[0], z + away * out[1]))
        clear &&= sight(x + .6 * out[0], 0, z + .6 * out[1], x + deep * out[0], 0, z + deep * out[1]) === 1
      }
      if (behind && clear) clear = [.3, .5, .7].every(t => sight(...at(long * t, 1), ...at(long * t, -behind)) === 1)
      if (!clear) continue
      most = score
      best = { from, way, out, long }
      break
    }
  }
  return best
}

// Where the car has to start, and which way it has to go, to meet a wall at an angle after a moment of driving.
export function stageWall({ from, way, out, long }: Face, degrees: number, kmh: number, radius: number, lead = .3) {
  const angle = degrees * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle), run = Math.max(1, kmh / 3.6 * lead)
  // At a flat angle it needs the length of the wall ahead of it.
  const at = long * (degrees > 45 ? .5 : .25)
  const direction: TrackPoint = [cos * way[0] - sin * out[0], cos * way[1] - sin * out[1]]
  const away = footprint.length * sin + footprint.width * cos + radius + run * sin
  const back = at - run * cos - footprint.length * cos
  return { point: [from[0] + back * way[0] + away * out[0], from[1] + back * way[1] + away * out[1]] as TrackPoint, direction }
}

// The posts that a lab button can plant next to the car, with the measures of the ones on the map.
export type PostKind = 'bollard' | 'sign' | 'lamppost' | 'tallLamp' | 'tree' | 'youngTree'
export const postKinds: readonly PostKind[] = ['bollard', 'sign', 'lamppost', 'tallLamp', 'tree', 'youngTree']
// Metres, and the species that the map draws.
export const stageTrees = { tree: { height: 8.4, species: 0 }, youngTree: { height: 4.4, species: 1 } }

// The spot on the road from which the car can drive straight into the nearest post of its kind, `before` metres ahead.
export function facingPost(posts: readonly Pick<Obstacle, 'ax' | 'az'>[], road: readonly TrackPoint[], sight: LineOfSight, near: TrackPoint, before = 25) {
  let best: { point: TrackPoint; direction: TrackPoint } | undefined, least = Infinity
  for (const { ax, az } of posts) {
    let index = 0, beside = Infinity
    road.forEach(([x, z], i) => {
      const away = Math.hypot(x - ax, z - az)
      if (away < beside) [beside, index] = [away, i]
    })
    const far = beside + .05 * Math.hypot(ax - near[0], az - near[1])
    if (beside > 14 || far >= least) continue
    let from = index
    while (from > 0 && Math.hypot(road[from][0] - ax, road[from][1] - az) < before) from--
    const point = road[from], long = Math.hypot(ax - point[0], az - point[1])
    if (long < .8 * before || long > 2 * before || sight(point[0], 0, point[1], ax, 0, az) < 1) continue
    least = far
    best = { point: [...point], direction: [(ax - point[0]) / long, (az - point[1]) / long] }
  }
  return best
}
