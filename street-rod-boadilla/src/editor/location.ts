import { createRoadIndex, type Point, type ReadJson } from './roads.ts'
import { tileCoordinates } from './terrain.ts'

type Place = { name: string; x: number; z: number; radius?: number }
type PlaceIndex = { areas: Place[]; landmarks: Place[] }
export type LocationDetails = { street: string; area: string; landmark: string }

const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const streetRadius = 85

export function describePosition(x: number, z: number, yaw: number) {
  const [col, row] = tileCoordinates(x, z)
  const degrees = Math.round(-yaw * 180 / Math.PI)
  const bearing = ((degrees % 360) + 360) % 360
  return { chunk: `${col}_${row}`, direction: compass[Math.round(bearing / 45) % compass.length], bearing }
}

function nearestPlace(places: Place[], x: number, z: number, radius: number) {
  let nearest = Infinity
  let name = ''
  for (const place of places) {
    const distance = (x - place.x) ** 2 + (z - place.z) ** 2
    if (distance < nearest && distance <= (place.radius ?? radius) ** 2) {
      nearest = distance
      name = place.name
    }
  }
  return name
}

function insideBoundary(ring: Point[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]
    const [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside
  }
  return inside
}

export function createLocationLookup(readJson: ReadJson, ground: (x: number, z: number) => number, roads = createRoadIndex(readJson)) {
  let metadata: Promise<[PlaceIndex, Point[]]> | undefined

  return async (x: number, z: number): Promise<LocationDetails> => {
    if (ground(x, z) < 0) return { street: '', area: 'Open water', landmark: '' }
    metadata ??= Promise.all([
      readJson<PlaceIndex>('geo/places.json'),
      readJson<Point[]>('geo/boundary.json'),
    ]).catch(error => {
      metadata = undefined
      throw error
    })
    const [[places, boundary], street] = await Promise.all([
      metadata, roads.nearestNamed(x, z, streetRadius).catch(() => ''),
    ])
    return {
      street,
      area: nearestPlace(places.areas, x, z, 1350) || (insideBoundary(boundary, x, z) ? 'Boadilla del Monte' : ''),
      landmark: nearestPlace(places.landmarks, x, z, 150),
    }
  }
}
