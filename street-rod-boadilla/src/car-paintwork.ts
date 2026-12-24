import * as THREE from 'three'

export type SootArea = 'none' | 'front' | 'rear' | 'all'

// Where something scraped the car, in car space: x to the right, y up, the nose along -z.
export type Scratch = {
  x: number; z: number                    // the point on the outline
  normalX: number; normalZ: number        // out of the car
  from: number; to: number                // metres along the outline, on the axis (-normalZ, normalX)
  low: number; high: number               // heights
  spread: number                          // half the width of what pressed on it
  depth: number                           // 0 a faint line, 1 down to the metal
  seed: number
}

// Under the paint lie the primer, then the bare metal, and the deepest lines are full of dirt.
const layers = [0x7b7772, 0xc6ccd2, 0x33343a].map(color => new THREE.Color(color))
// The height up to which something can scrape the sides, and how close to the outline a panel has to be.
const skirt = { low: .14, high: .78, side: .8, end: 1.88 }
const finest = .07

// Cut the lower outside of the car finely enough for a scratch to be drawn on its vertices.
// Everything else keeps its few triangles, and the shape does not change.
export function refine(geometry: THREE.BufferGeometry, home = new THREE.Vector3()) {
  const names = ['position', 'normal', 'color'] as const
  const source = names.map(name => geometry.attributes[name].array)
  const out: number[][] = [[], [], []]
  type Corner = number[]                  // position, normal and colour in a row
  const outside = (corners: Corner[]) => {
    const x = corners.map(c => c[0] + home.x), y = corners.map(c => c[1] + home.y), z = corners.map(c => c[2] + home.z)
    if (Math.max(...y) < skirt.low || Math.min(...y) > skirt.high) return false
    const [, , , nx, , nz] = corners[0]
    return Math.max(...x) > skirt.side && nx > .3 || Math.min(...x) < -skirt.side && nx < -.3
      || Math.max(...z) > skirt.end && nz > .3 || Math.min(...z) < -skirt.end && nz < -.3
  }
  // Scratches run level, so a triangle may be twice as long as it is high.
  const size = (a: Corner, b: Corner) => Math.hypot(a[0] - b[0], 2 * (a[1] - b[1]), a[2] - b[2])
  function cut(corners: Corner[], level: number) {
    let longest = 0, edge = 0
    for (let i = 0; i < 3; i++) {
      const length = size(corners[i], corners[(i + 1) % 3])
      if (length > longest) [longest, edge] = [length, i]
    }
    if (longest < finest || level > 18 || !outside(corners)) {
      for (const corner of corners) corner.forEach((value, i) => out[Math.floor(i / 3)].push(value))
      return
    }
    const a = corners[edge], b = corners[(edge + 1) % 3], c = corners[(edge + 2) % 3]
    const middle = a.map((value, i) => (value + b[i]) / 2)
    cut([a, middle, c], level + 1)
    cut([middle, b, c], level + 1)
  }
  for (let i = 0; i < source[0].length; i += 9) {
    cut([0, 3, 6].map(k => source.flatMap(array => [array[i + k], array[i + k + 1], array[i + k + 2]])), 0)
  }
  const fine = new THREE.BufferGeometry()
  names.forEach((name, i) => fine.setAttribute(name, new THREE.Float32BufferAttribute(out[i], 3)))
  geometry.dispose()
  return fine
}

const fract = (value: number) => value - Math.floor(value)
const hash = (a: number, b: number) => fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453)

// Rough lines along the scratch, broken here and there. 0 to 1.
function grain(along: number, height: number, seed: number) {
  const row = height / .034, i = Math.floor(row), t = row - i
  const line = (k: number) => {
    const u = along / .3 + 7 * hash(k, seed), j = Math.floor(u), f = u - j
    return hash(k, seed + 1) * .65 + (hash(k * 57 + j, seed) * (1 - f) + hash(k * 57 + j + 1, seed) * f) * .35
  }
  return line(i) * (1 - t) + line(i + 1) * t
}

// The colours of the panels. Scratches replace the paint for good, and soot darkens whatever is there.
export function paintwork(meshes: readonly THREE.Mesh[]) {
  const panels = meshes.map(mesh => {
    const { color, position } = mesh.geometry.attributes
    const reachable: number[] = [], home = mesh.position.clone()
    for (let i = 0; i < position.count; i++) {
      const x = Math.abs(position.getX(i) + home.x), y = position.getY(i) + home.y, z = Math.abs(position.getZ(i) + home.z)
      if (y > skirt.low - .02 && y < skirt.high + .05 && (x > skirt.side - .08 || z > skirt.end - .08)) reachable.push(i)
    }
    const clean = color.array.slice()
    return { mesh, color, position, home, clean, paint: clean.slice(), wear: new Uint8Array(color.count), reachable }
  })
  let soot: SootArea = 'none'

  function show({ color, position, home, paint }: typeof panels[number], i: number) {
    const z = position.getZ(i) + home.z
    const front = soot === 'front' || soot === 'all' ? THREE.MathUtils.smoothstep(-z, .5, 1.6) : 0
    const rear = soot === 'rear' || soot === 'all' ? THREE.MathUtils.smoothstep(z, .6, 1.7) : 0
    const shade = 1 - .84 * Math.max(front, rear)
    color.setXYZ(i, paint[3 * i] * shade, paint[3 * i + 1] * shade, paint[3 * i + 2] * shade)
  }

  function repaint() {
    for (const panel of panels) {
      for (let i = 0; i < panel.color.count; i++) show(panel, i)
      panel.color.needsUpdate = true
    }
  }

  return {
    setSoot(area: SootArea) {
      soot = area
      repaint()
    },
    scratch({ x, z, normalX, normalZ, from, to, low, high, spread, depth, seed }: Scratch, attached = (_: THREE.Object3D) => true) {
      const start = Math.min(from, to), end = Math.max(from, to)
      let marked = 0
      for (const panel of panels) {
        if (!attached(panel.mesh)) continue
        const { position, home, paint, wear, reachable, color } = panel
        const before = marked
        for (const i of reachable) {
          const height = position.getY(i) + home.y
          if (height < low - .03 || height > high + .03) continue
          const dx = position.getX(i) + home.x - x, dz = position.getZ(i) + home.z - z
          const inward = -(dx * normalX + dz * normalZ), along = dz * normalX - dx * normalZ
          const past = Math.max(start - along, along - end, 0)
          if (inward > .26 || inward < -.12) continue
          // Every line has its own length, so the ends fray.
          const row = Math.round(height / .036), reach = spread * (.55 + .75 * hash(row, seed + 3))
          if (past > reach) continue
          // It fades towards the ends and the edges.
          const edge = Math.min(1, (height - low + .03) / .06, (high + .03 - height) / .06)
          const force = Math.min(.78, depth * (.95 - .6 * (past / reach) ** 2) * edge)
          const rough = grain(along, height, seed)
          const level = rough > force ? 0 : rough > .72 * force ? 1 : hash(row, seed + 5) < .18 * depth ? 3 : 2
          if (level <= wear[i]) continue
          wear[i] = level
          const tint = layers[level - 1], dull = .75 + .4 * hash(row, seed)
          paint[3 * i] = tint.r * dull
          paint[3 * i + 1] = tint.g * dull
          paint[3 * i + 2] = tint.b * dull
          show(panel, i)
          marked++
        }
        if (marked > before) color.needsUpdate = true
      }
      return marked
    },
    // Give the car its paint back.
    polish() {
      for (const { clean, paint, wear } of panels) {
        paint.set(clean)
        wear.fill(0)
      }
      repaint()
    },
  }
}
