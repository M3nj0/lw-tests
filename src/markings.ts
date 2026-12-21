import * as THREE from 'three'
import { crossingLane, STEP, type Geography, type Island, type Point } from './map.ts'

const paint = new THREE.MeshLambertMaterial({
  color: 0xede9dc, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
})

// Subdivide each strip on the grid lines and the NE–SW terrain diagonals.
// Every resulting triangle then lies entirely on one terrain face.
const axes = [(p: Point) => p[0], (p: Point) => p[1], (p: Point) => p[0] + p[1]]

function partition(ring: Point[], project: (p: Point) => number) {
  const values = ring.map(project)
  const end = Math.max(...values)
  const pieces: Point[][] = []
  for (let line = (Math.floor(Math.min(...values) / STEP) + 1) * STEP; line < end; line += STEP) {
    const low: Point[] = [], high: Point[] = []
    let a = ring[ring.length - 1]
    for (const b of ring) {
      const u = project(a) - line, v = project(b) - line
      if (u * v < 0) {
        const f = u / (u - v)
        const point: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
        low.push(point)
        high.push(point)
      }
      if (v <= 0) low.push(b)
      if (v >= 0) high.push(b)
      a = b
    }
    pieces.push(low)
    ring = high
  }
  pieces.push(ring)
  return pieces
}

export function roadPaint(field: Island, data: Geography) {
  const vertices: number[] = []
  function strip(x: number, z: number, dx: number, dz: number, length: number, width: number) {
    const a = dx * length / 2, b = dz * length / 2, c = dz * width / 2, d = dx * width / 2
    let rings: Point[][] = [[
      [x-a+c, z-b-d], [x-a-c, z-b+d], [x+a-c, z+b+d], [x+a+c, z+b-d],
    ]]
    for (const axis of axes) rings = rings.flatMap(ring => partition(ring, axis))
    for (const ring of rings) {
      for (let i = 2; i < ring.length; i++) {
        for (const [px, pz] of [ring[0], ring[i-1], ring[i]]) {
          vertices.push(px, field.ground(px, pz), pz)
        }
      }
    }
  }

  const crossings = data.crossings ?? []
  for (const { p, w, t, n } of data.roads) {
    if (w < 3 || (w < 5.85 && !n?.startsWith('Avenida'))) continue
    if (['pedestrian','service','track','path','footway','steps','bridleway','cycleway'].includes(t)) continue
    let travelled = 0
    for (let i = 1; i < p.length; i++) {
      const [x,z] = p[i-1], [ex,ez] = p[i]
      const length = Math.hypot(ex-x, ez-z)
      if (!length) continue
      const dx = (ex-x) / length, dz = (ez-z) / length
      for (let start = -(travelled % 8); start < length; start += 8) {
        const left = Math.max(0, start), right = Math.min(start + 3.5, length)
        if (right <= left) continue
        const mid = (left + right) * .5
        const cx = x + dx * mid, cz = z + dz * mid
        if (crossings.some(([px,pz]) => (px-cx)**2 + (pz-cz)**2 < 16)) continue
        strip(cx, cz, dx, dz, right-left, .17)
      }
      travelled += length
      if (!['primary','secondary','trunk','motorway'].includes(t)) continue
      const edge = w * .5 - .32
      for (const offset of [-edge, edge]) {
        strip((x+ex)/2 - dz*offset, (z+ez)/2 + dx*offset, dx, dz, length, .14)
      }
    }
  }
  for (const pt of crossings) {
    const lane = crossingLane(pt, data.roads)
    if (!lane) continue
    const dx = Math.cos(lane.angle), dz = Math.sin(lane.angle)
    const stripes = Math.floor(lane.width / .95)
    for (let i = 0; i < stripes; i++) {
      const offset = (i - (stripes-1)/2) * .95
      strip(pt[0]-dz*offset, pt[1]+dx*offset, dx, dz, 3.5, .5)
    }
  }
  if (!vertices.length) return
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, paint)
  mesh.receiveShadow = true
  return mesh
}
