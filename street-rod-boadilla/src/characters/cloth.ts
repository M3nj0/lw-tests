import * as THREE from 'three'
import { createVerlet } from './verlet.ts'

export type Garment = {
  size: readonly [width: number, length: number]
  grid: readonly [columns: number, rows: number]
  grip: readonly number[]                       // columns of the collar held in the hand
  sleeve: { width: number; length: number; rows: number }
  colors: { outside: number; inside: number; trim: number }
  tone: number
}
// The same garment for a taller or shorter character.
export const sized = (garment: Garment, scale: number): Garment => ({
  ...garment, size: [garment.size[0] * scale, garment.size[1] * scale],
  sleeve: { ...garment.sleeve, width: garment.sleeve.width * scale, length: garment.sleeve.length * scale },
})
export type Capsule = { x: number; z: number; low: number; high: number; radius: number }

// A jacket held by its collar: a body panel and two sleeves that hang free.
export function createGarment({ size: [width, length], grid: [columns, rows], grip, sleeve, colors, tone }: Garment) {
  const links: [number, number, number][] = [], quads: [number, number, number, number, 'cloth' | 'trim'][] = []
  const rest: [number, number][] = []
  function panel(cols: number, count: number, w: number, h: number, x: number, y: number, index: (c: number, r: number) => number, trims: (r: number) => boolean) {
    const dx = w / (cols - 1), dy = h / (count - 1)
    for (let r = 0; r < count; r++) for (let c = 0; c < cols; c++) {
      const i = index(c, r)
      rest[i] ??= [x + c * dx, y + r * dy]
      const join = (cc: number, rr: number) => {
        if (cc < 0 || cc >= cols || rr >= count) return
        const j = index(cc, rr)
        links.push([i, j, Math.hypot((cc - c) * dx, (rr - r) * dy)])
      }
      join(c + 1, r)
      join(c, r + 1)
      join(c + 1, r + 1)
      join(c - 1, r + 1)
      if (c + 1 < cols && r + 1 < count) quads.push([i, index(c + 1, r), index(c + 1, r + 1), index(c, r + 1), trims(r) ? 'trim' : 'cloth'])
    }
  }
  panel(columns, rows, width, length, -width / 2, 0, (c, r) => r * columns + c, r => r === 0 || r === rows - 2)
  let count = columns * rows
  for (const side of [0, 1]) {
    const first = count, edge = side ? columns - 2 : 0
    // The top of a sleeve is two points of the shoulder.
    const index = (c: number, r: number) => r === 0 ? columns + edge + c : first + (r - 1) * 2 + c
    panel(2, sleeve.rows, sleeve.width, sleeve.length, side ? width / 2 - sleeve.width : -width / 2, length / (rows - 1), index, r => r === sleeve.rows - 2)
    count += (sleeve.rows - 1) * 2
  }

  const cloth = createVerlet(count, links, { drag: .97, rounds: 4 })
  const pins = grip.map(column => {
    const pin = new THREE.Vector3()
    cloth.pins.set(column, pin)
    return pin
  })
  const geometry = new THREE.BufferGeometry()
  const positions = new THREE.BufferAttribute(new Float32Array(quads.length * 36), 3)
  positions.setUsage(THREE.DynamicDrawUsage)
  const tint = new THREE.BufferAttribute(new Float32Array(quads.length * 36), 3)
  const paint = (hex: number) => new THREE.Color(hex).multiplyScalar(tone)
  const outside = paint(colors.outside), inside = paint(colors.inside), trim = paint(colors.trim)
  // Each quad twice, so the lining has its own colour.
  const corners = quads.flatMap(([a, b, c, d]) => [a, d, c, c, b, a, a, b, c, c, d, a])
  quads.forEach(([, , , , kind], q) => {
    for (let i = 0; i < 12; i++) {
      const { r, g, b } = kind === 'trim' ? trim : i < 6 ? outside : inside
      tint.setXYZ(q * 12 + i, r, g, b)
    }
  })
  const normals = new THREE.BufferAttribute(new Float32Array(quads.length * 36), 3)
  normals.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('normal', normals)
  geometry.setAttribute('color', tint)
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }))
  mesh.name = 'Jacket'
  mesh.frustumCulled = false

  let seated = false, time = 0
  // Every point shares one normal between its quads, so the folds look soft.
  const facing = rest.map(() => new THREE.Vector3())
  const one = new THREE.Vector3(), two = new THREE.Vector3()
  function draw() {
    const { at } = cloth
    for (const normal of facing) normal.set(0, 0, 0)
    for (const [a, b, c, d] of quads) {
      one.set(at[3 * c] - at[3 * a], at[3 * c + 1] - at[3 * a + 1], at[3 * c + 2] - at[3 * a + 2])
      two.set(at[3 * b] - at[3 * d], at[3 * b + 1] - at[3 * d + 1], at[3 * b + 2] - at[3 * d + 2])
      one.cross(two)
      for (const point of [a, b, c, d]) facing[point].add(one)
    }
    for (const normal of facing) normal.normalize()
    corners.forEach((point, i) => {
      const { x, y, z } = facing[point], side = i % 12 < 6 ? 1 : -1
      positions.setXYZ(i, at[3 * point], at[3 * point + 1], at[3 * point + 2])
      normals.setXYZ(i, side * x, side * y, side * z)
    })
    positions.needsUpdate = normals.needsUpdate = true
  }
  const last = new THREE.Vector3()
  return {
    mesh, triangles: corners.length / 3,
    reset() { seated = false },
    // Hangs from `hand`, spread along `across`. The figure pushes it away.
    update(seconds: number, hand: THREE.Vector3, across: THREE.Vector3, breeze: THREE.Vector3, ground: number, capsules: readonly Capsule[]) {
      if (seated && last.distanceTo(hand) > 1) seated = false
      last.copy(hand)
      pins.forEach((pin, i) => pin.copy(hand).addScaledVector(across, (i - (pins.length - 1) / 2) * .035))
      const settle = !seated
      if (settle) {
        // Start gathered in the hand with a little depth, so the folds fall both ways.
        cloth.seat(i => {
          const [x, y] = rest[i]
          const fold = .03 * Math.sin(i * 2.4)
          return [hand.x + across.x * x * .5 - across.z * fold, hand.y - y, hand.z + across.z * x * .5 + across.x * fold]
        })
        seated = true
      }
      const wind = (i: number) => {
        const gust = 1 + .6 * Math.sin(1.7 * time + i * .35) + .3 * Math.sin(4.1 * time + i)
        return [breeze.x * gust, breeze.y * gust, breeze.z * gust] as const
      }
      const collide = (at: Float32Array, i: number) => {
        const x = 3 * i, y = x + 1, z = x + 2
        at[y] = Math.max(at[y], ground + .012)
        for (const { x: cx, z: cz, low, high, radius } of capsules) {
          if (at[y] < low || at[y] > high) continue
          const dx = at[x] - cx, dz = at[z] - cz, gap = Math.hypot(dx, dz)
          if (gap >= radius || gap < 1e-6) continue
          at[x] = cx + dx * radius / gap
          at[z] = cz + dz * radius / gap
        }
      }
      for (let i = settle ? 240 : 1; i--;) {
        const slice = settle ? 1 / 120 : seconds
        time += slice
        cloth.advance(slice, wind, collide)
      }
      draw()
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      mesh.material.dispose()
    },
  }
}
