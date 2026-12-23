import { tileCoordinates, tileSize } from './terrain.ts'

export type Point = [number, number]
export type ReadJson = <T>(path: string) => Promise<T>
type Road = { p: Point[]; n?: string; t: string; w: number }
export type RoadSection = {
  tile: string
  roadIndex: number
  segmentIndex: number
  partIndex: number
  name: string | null
  highway: string
  widthMeters: number
  points: [Point, Point]
}

const pickRadius = 24
const sectionLength = 32

export function sectionKey(section: RoadSection) {
  return `${section.tile}:${section.roadIndex}:${section.segmentIndex}:${section.partIndex}`
}

function subdivide(tile: string, tileRoads: Road[]) {
  const sections: RoadSection[] = []
  for (const [roadIndex, road] of tileRoads.entries()) {
    for (let segmentIndex = 0; segmentIndex < road.p.length - 1; segmentIndex++) {
      const [x, z] = road.p[segmentIndex]
      const [endX, endZ] = road.p[segmentIndex + 1]
      const dx = endX - x
      const dz = endZ - z
      const count = Math.ceil(Math.hypot(dx, dz) / sectionLength)
      for (let partIndex = 0; partIndex < count; partIndex++) {
        sections.push({
          tile, roadIndex, segmentIndex, partIndex,
          name: road.n || null, highway: road.t, widthMeters: road.w,
          points: [
            [x + dx * (partIndex / count), z + dz * (partIndex / count)],
            [x + dx * ((partIndex + 1) / count), z + dz * ((partIndex + 1) / count)],
          ],
        })
      }
    }
  }
  return sections
}

function nearest(sections: RoadSection[], x: number, z: number, limit: (section: RoadSection) => number) {
  let best: RoadSection | undefined
  let bestDistance = Infinity
  for (const section of sections) {
    const [[ax, az], [bx, bz]] = section.points
    const dx = bx - ax
    const dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    const distance = (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2
    if (distance < bestDistance && distance <= limit(section) ** 2) {
      best = section
      bestDistance = distance
    }
  }
  return best
}

function pointKey([x, z]: Point) {
  return `${Math.round(x * 10)},${Math.round(z * 10)}`
}

function connectedSections(start: RoadSection, end: RoadSection, sections: RoadSection[]) {
  type Edge = { to: string; section: RoadSection; length: number }
  const graph = new Map<string, Edge[]>()
  for (const section of sections) {
    const [a, b] = section.points.map(pointKey)
    const [[ax, az], [bx, bz]] = section.points
    const length = Math.hypot(bx - ax, bz - az)
    if (!graph.has(a)) graph.set(a, [])
    if (!graph.has(b)) graph.set(b, [])
    graph.get(a)!.push({ to: b, section, length })
    graph.get(b)!.push({ to: a, section, length })
  }

  const entries = start.points.map(pointKey)
  const goals = new Set(end.points.map(pointKey))
  const pending = new Map(entries.map(key => [key, 0]))
  const distances = new Map(pending)
  const previous = new Map<string, { from: string; section: RoadSection }>()
  while (pending.size) {
    let key = ''
    let distance = Infinity
    for (const [candidate, length] of pending) {
      if (length >= distance) continue
      key = candidate
      distance = length
    }
    pending.delete(key)
    if (goals.has(key)) {
      const route: RoadSection[] = []
      for (let edge = previous.get(key); edge; edge = previous.get(edge.from)) route.push(edge.section)
      return [...route.reverse(), end]
    }
    for (const edge of graph.get(key) ?? []) {
      const length = distance + edge.length
      if (length >= (distances.get(edge.to) ?? Infinity)) continue
      previous.set(edge.to, { from: key, section: edge.section })
      distances.set(edge.to, length)
      pending.set(edge.to, length)
    }
  }
}

export function createRoadIndex(readJson: ReadJson) {
  let tileIndex: Promise<Set<string>> | undefined
  const sectionsByTile = new Map<string, Promise<RoadSection[]>>()

  function readSections(tile: string) {
    let sections = sectionsByTile.get(tile)
    if (!sections) {
      sections = readJson<{ roads: Road[] }>(`geo/${tile}.json`).then(data => subdivide(tile, data.roads)).catch(error => {
        sectionsByTile.delete(tile)
        throw error
      })
      sectionsByTile.set(tile, sections)
    }
    return sections
  }

  async function sectionsWithin(minX: number, minZ: number, maxX: number, maxZ: number) {
    tileIndex ??= readJson<string[]>('geo/index.json').then(tiles => new Set(tiles)).catch(error => {
      tileIndex = undefined
      throw error
    })
    const index = await tileIndex
    const [left, top] = tileCoordinates(minX, minZ)
    const [right, bottom] = tileCoordinates(maxX, maxZ)
    const requests = []
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const tile = `${col}_${row}`
        if (index.has(tile)) requests.push(readSections(tile))
      }
    }
    return (await Promise.all(requests)).flat()
  }

  async function pick(x: number, z: number) {
    const sections = await sectionsWithin(x - pickRadius, z - pickRadius, x + pickRadius, z + pickRadius)
    return nearest(sections, x, z, section => section.widthMeters / 2 + 5)
  }

  async function nearestNamed(x: number, z: number, radius: number) {
    const sections = await sectionsWithin(x - radius, z - radius, x + radius, z + radius)
    return nearest(sections.filter(section => section.name), x, z, () => radius)?.name ?? ''
  }

  async function extend(start: RoadSection, end: RoadSection) {
    if (sectionKey(start) === sectionKey(end)) return [end]

    const points = [...start.points, ...end.points]
    const x = points.map(point => point[0])
    const z = points.map(point => point[1])
    const nearby = await sectionsWithin(
      Math.min(...x) - tileSize, Math.min(...z) - tileSize,
      Math.max(...x) + tileSize, Math.max(...z) + tileSize,
    )
    if (start.name === end.name && (start.name || start.highway === end.highway)) {
      const sameStreet = nearby.filter(section => section.name === start.name && (start.name || section.highway === start.highway))
      const route = connectedSections(start, end, sameStreet)
      if (route) return route
    }
    return connectedSections(start, end, nearby) ?? [end]
  }

  return { pick, extend, nearestNamed }
}
