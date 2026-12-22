export type Point = [number, number]
export type Road = { p: Point[], t: string, w: number, n?: string }
export type Area = { p: Point[], t: string, h?: Point[][] }
export type Geography = { roads: Road[], areas: Area[], trees?: Point[], crossings?: Point[], rails?: Point[][] }
export const TILE = 400
export const ORIGIN = -6400
export const SPAN = 11200
export const STEP = 10
export const SIDE = SPAN / STEP + 1
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

export function tileAt(x: number, z: number) {
  return `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`
}

export function tileCorner(key: string): Point {
  const [i, j] = key.split('_').map(Number)
  return [i * TILE, j * TILE]
}

export type Detail = 'close' | 'middle' | 'far'

export function desiredTiles(keys: Set<string>, x: number, z: number, altitude: number) {
  const tiles = new Map<string, Detail>()
  if (altitude > 2100) return tiles
  const nearby: [string, number][] = []
  const radius = 1580 + Math.min(380, altitude * 0.6)
  for (const key of keys) {
    const [left, top] = tileCorner(key)
    const distance = Math.hypot(left + TILE / 2 - x, top + TILE / 2 - z)
    if (distance < radius) nearby.push([key, distance])
  }
  for (const [key, distance] of nearby.sort((a, b) => a[1] - b[1])) {
    const d = Math.hypot(distance, altitude * 0.8)
    tiles.set(key, d < 595 ? 'close' : d < 1020 ? 'middle' : 'far')
  }
  return tiles
}

export function segmentDistance(x: number, z: number, [ax, az]: Point, [bx, bz]: Point) {
  const dx = bx - ax, dz = bz - az
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return Math.hypot(x - ax - t * dx, z - az - t * dz)
}

export function closestStreet(roads: Road[], x: number, z: number) {
  let nearest = 85, name = ''
  for (const road of roads) {
    if (!road.n) continue
    for (let k = 1; k < road.p.length; k++) {
      const distance = segmentDistance(x, z, road.p[k - 1], road.p[k])
      if (distance < nearest) {
        nearest = distance
        name = road.n
      }
    }
  }
  return name
}

export function streetKey(value: string) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

// Only the coastal band needs exact distances. A scanline supplies the sign inland.
function municipalDistances(ring: Point[]) {
  const distances = new Float32Array(SIDE ** 2).fill(550)
  const crossings: number[][] = Array.from({ length: SIDE }, () => [])
  const first = (v: number) => Math.max(0, Math.floor((v - ORIGIN - 550) / STEP))
  const last = (v: number) => Math.min(SIDE - 1, Math.ceil((v - ORIGIN + 550) / STEP))
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const x0 = first(Math.min(a[0], b[0])), x1 = last(Math.max(a[0], b[0]))
    const y0 = first(Math.min(a[1], b[1])), y1 = last(Math.max(a[1], b[1]))
    for (let row = y0; row <= y1; row++) {
      const z = ORIGIN + row * STEP
      if ((a[1] > z) !== (b[1] > z)) {
        crossings[row].push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]))
      }
      for (let col = x0; col <= x1; col++) {
        const index = row * SIDE + col
        distances[index] = Math.min(distances[index], segmentDistance(ORIGIN + col * STEP, z, a, b))
      }
    }
  }
  crossings.forEach((xs, row) => {
    xs.sort((a, b) => a - b)
    let k = 0
    for (let col = 0; col < SIDE; col++) {
      while (xs[k] <= ORIGIN + col * STEP) k++
      if (k % 2 === 0) distances[row * SIDE + col] *= -1
    }
  })
  return distances
}

export type Terminus = { x: number, z: number, angle: number, w: number }

// A fragment whose tip lands on the municipal ring was cut by the boundary clip.
export function clippedEnds(roads: Road[], ring: Point[]): Terminus[] {
  const ends = new Map<string, Terminus>()
  for (const road of roads) {
    if (road.p.length < 2) continue
    const tips = [road.p[0], road.p[road.p.length - 1]]
    const neighbours = [road.p[1], road.p[road.p.length - 2]]
    for (const [i, tip] of tips.entries()) {
      const other = neighbours[i]
      const clipped = ring.some((a, k) => segmentDistance(tip[0], tip[1], a, ring[(k + 1) % ring.length]) < 1.5)
      if (!clipped) continue
      const key = `${Math.round(tip[0])}_${Math.round(tip[1])}`
      if (ends.has(key)) continue
      ends.set(key, { x: tip[0], z: tip[1], angle: Math.atan2(tip[1] - other[1], tip[0] - other[0]), w: road.w })
    }
  }
  return [...ends.values()]
}

export class Island {
  elevation = new Float32Array(SIDE ** 2)
  shore = new Float32Array(SIDE ** 2)
  ring: Point[]

  constructor(raw: Int16Array, ring: Point[]) {
    if (raw.length !== SIDE ** 2) throw new Error('La cuadrícula de alturas está incompleta.')
    this.ring = ring
    const distances = municipalDistances(ring)
    for (let i = 0; i < distances.length; i++) {
      const x = (i % SIDE) * STEP, z = Math.floor(i / SIDE) * STEP
      const edge = distances[i] + 285 + 21 * Math.sin(x / 113 + z / 97) + 10 * Math.cos(x / 39 - z / 66)
      const t = clamp((edge - 64) / 315, 0, 1)
      const coast = Math.min(5.4, edge * 0.073)
      this.shore[i] = edge + Math.min(0, distances[i] + 395) * 2
      this.elevation[i] = coast + (raw[i] / 10 - 562 - coast) * t * t * (3 - 2 * t)
    }
  }

  private interpolate(grid: Float32Array, x: number, z: number) {
    const col = (x - ORIGIN) / STEP, row = (z - ORIGIN) / STEP
    const ix = Math.floor(col), iz = Math.floor(row)
    if (ix < 0 || iz < 0 || ix >= SIDE - 1 || iz >= SIDE - 1) return -50
    const u = (x - ORIGIN - ix * STEP) / STEP, v = (z - ORIGIN - iz * STEP) / STEP
    const i = iz * SIDE + ix
    // Use the NE–SW diagonal of the rendered height field, including at the tile edges.
    if (u + v <= 1) return grid[i] + (grid[i + 1] - grid[i]) * u + (grid[i + SIDE] - grid[i]) * v
    return grid[i + SIDE + 1] * (u + v - 1) + grid[i + 1] * (1 - v) + grid[i + SIDE] * (1 - u)
  }

  ground = (x: number, z: number) => this.interpolate(this.elevation, x, z)
  beach = (x: number, z: number) => this.interpolate(this.shore, x, z)
}

// A crossing may also be a node of a footpath, which runs across the traffic.
export function crossingLane([x,z]: Point, roads: Road[]) {
  let nearest = 3
  let lane: {width: number, angle: number} | undefined
  for (const {p,w,t} of roads) {
    if (w < 3 || ['pedestrian','footway','path','cycleway','steps','track'].includes(t)) continue
    for (let i=1; i<p.length; i++) {
      const a = p[i-1], b = p[i]
      const d = segmentDistance(x,z,a,b)
      if (d >= nearest) continue
      nearest = d
      lane = {width: w, angle: Math.atan2(b[1]-a[1],b[0]-a[0])}
    }
  }
  return lane
}
