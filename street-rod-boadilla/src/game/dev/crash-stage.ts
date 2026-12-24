import { footprint, type CrashTier, type Side } from '../collision.ts'
import type { Stunt } from '../chassis.ts'
import type { TrackPoint } from '../../track.ts'

// Closing speeds in km/h that stand for each tier.
export const stageSpeeds: Record<CrashTier, number> = { tap: 4, scrape: 14, hit: 32, crash: 90, wreck: 150 }

const slide = 1.1

// How the car has to move, and where a bollard has to stand in car space, for the car to hit it with a zone at a closing speed.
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
