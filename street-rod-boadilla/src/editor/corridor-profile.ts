import type { Mesh } from 'three'
import type { Point } from './roads.ts'

// Metres across a kerb and above the ground on both sides of it.
export const kerbSize = { width: .21, height: .105 }
export type Kerb = readonly [Point, Point]
// The outer outline of a part of a building, for whatever must not pass through it. Heights are those of the map.
export type Footprint = {
  building: string
  ring: Point[]
  bottom: number; top: number
  front: number                           // metres that the drawn face stands out from the outline
  plinth: { top: number; front: number }  // and the same for its foot
  color: string
}
// A low wall that the corridors draw between two points, with its height above the ground.
// Where a piece of a wall is in the mesh that draws it, in vertices. The mesh is known once the batch is finished.
export type Drawn = { mesh?: Mesh; start: number; count: number }
// `blocks` cuts it into equal lengths from one end to the other, each with what can break off there.
export type Barrier = { kind: 'wall' | 'parapet' | 'railing' | 'hedge'; from: Point; to: Point; width: number; height: number; blocks?: Drawn[][]; bridge?: boolean }
export type Elevation = (x: number, z: number) => number
export type RoadVertex = { point: Point; width: number; street?: string | null }
export type BridgeSurvey = {
  name: string
  osmWay: number
  start: Point
  end: Point
  width: number
  elevation: [number, number]
  approach: number
  footbridge: [Point, Point]
  footbridgeWidth: number
  channel: Point[]
}
export type Frontage = {
  tile: string
  id: string
  color: string
  trim: string
  roofColor?: string
  style: 'residential' | 'stone' | 'church' | 'library' | 'shopfront'
  details?: 'balconies' | 'solid-balconies' | 'glazed-bays' | 'convent' | 'public-building'
}
export type CorridorSurvey = {
  sourceSelection: string
  roads: RoadVertex[][]
  bridge: BridgeSurvey
  roundabout: { center: Point; ring: Point[] }
  walls: { points: Point[]; height: number; width: number }[]
  fronts: Frontage[]
}

export function bridgeCoordinates(bridge: BridgeSurvey) {
  const [x, z] = bridge.start
  const dx = bridge.end[0] - x
  const dz = bridge.end[1] - z
  const length = Math.hypot(dx, dz)
  const alongX = dx / length
  const alongZ = dz / length
  return {
    length,
    project(xWorld: number, zWorld: number) {
      const rx = xWorld - x
      const rz = zWorld - z
      return { distance: rx * alongX + rz * alongZ, offset: rz * alongX - rx * alongZ }
    },
    point(distance: number, offset = 0): Point {
      return [x + alongX * distance - alongZ * offset, z + alongZ * distance + alongX * offset]
    },
    deck(distance: number) {
      const ratio = Math.max(0, Math.min(1, distance / length))
      return bridge.elevation[0] + (bridge.elevation[1] - bridge.elevation[0]) * ratio
    },
  }
}

export function correctedRoadElevation(ground: Elevation, bridge: BridgeSurvey): Elevation {
  const { project, deck, length } = bridgeCoordinates(bridge)
  return (x, z) => {
    const terrain = ground(x, z)
    const { distance, offset } = project(x, z)
    if (Math.abs(offset) > bridge.width / 2 + .35) return terrain
    const outside = Math.max(0, -distance, distance - length)
    if (outside >= bridge.approach) return terrain
    const t = 1 - outside / bridge.approach
    const blend = t * t * (3 - 2 * t)
    return terrain + Math.max(0, deck(distance) - terrain) * blend
  }
}
