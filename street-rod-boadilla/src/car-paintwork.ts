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

// A patch that slid along something on any side of the car, the roof included.
export type Graze = {
  x: number; y: number; z: number         // its middle
  normalX: number; normalY: number; normalZ: number // out of the car
  wayX: number; wayY: number; wayZ: number // unit direction of the lines, along the panel
  long: number; wide: number              // half its length and half its width
  depth: number; seed: number             // as above
}

// Under the paint lie the primer, then the bare metal, and the deepest lines are full of dirt.
const layers = [0x7b7772, 0xc6ccd2, 0x33343a].map(color => new THREE.Color(color))
// The height up to which something can scrape the sides, and how close to the outline a panel has to be.
const skirt = { low: .14, high: .78, side: .8, end: 1.88 }
// Dents reach further up, to the belt line.
const belt = .93
const finest = .07
// What looks up and can lie on the road: the bonnet and the tops of the wings, the wing at the back and the roof.
const lid = (y: number, z: number) => y > 1.2 || y > .86 && z < -.98

// Cut the lower outside of the car and everything on top of it finely enough for a scratch to be drawn on its vertices.
// Everything else keeps its few triangles, and the shape does not change.
export function refine(geometry: THREE.BufferGeometry, home = new THREE.Vector3()) {
  // All of them have three numbers per vertex.
  const names = ['position', 'normal', 'color', 'tag'].filter(name => geometry.attributes[name])
  const source = names.map(name => geometry.attributes[name].array)
  const out: number[][] = names.map(() => [])
  type Corner = number[]                  // position, normal, colour and the rest in a row
  const outside = (corners: Corner[]) => {
    const x = corners.map(c => c[0] + home.x), y = corners.map(c => c[1] + home.y), z = corners.map(c => c[2] + home.z)
    if (corners[0][4] > .7 && lid(Math.max(...y), Math.max(...z))) return true
    if (Math.max(...y) < skirt.low || Math.min(...y) > belt) return false
    const [, , , nx, , nz] = corners[0]
    return Math.max(...x) > skirt.side && nx > .3 || Math.min(...x) < -skirt.side && nx < -.3
      || Math.max(...z) > skirt.end && nz > .3 || Math.min(...z) < -skirt.end && nz < -.3
  }
  // Scratches run level, so a triangle may be twice as long as it is high.
  const size = (a: Corner, b: Corner) => Math.hypot(a[0] - b[0], 2 * (a[1] - b[1]), a[2] - b[2]) * (a[4] > .7 ? .6 : 1)
  function cut(corners: Corner[], level: number) {
    let longest = 0, edge = 0
    for (let i = 0; i < 3; i++) {
      const length = size(corners[i], corners[(i + 1) % 3])
      if (length > longest) [longest, edge] = [length, i]
    }
    // Between the skirt and the belt a dent needs less than a scratch.
    if (corners.every(c => c[1] + home.y > .74 && c[4] < .7)) longest *= .4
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

// The colours of the panels. Scratches replace the paint for good, soot darkens whatever is there, and so do the folds of a dent.
// `rests` says where each vertex was before any dent, because that is where a scratch looks for it.
export function paintwork(meshes: readonly THREE.Mesh[], rests: readonly Float32Array[]) {
  const panels = meshes.map((mesh, p) => {
    const { color, normal } = mesh.geometry.attributes, rest = rests[p]
    const reachable: number[] = [], tops: number[] = []
    for (let i = 0; i < color.count; i++) {
      const x = Math.abs(rest[3 * i]), y = rest[3 * i + 1], z = Math.abs(rest[3 * i + 2])
      if (y > skirt.low - .02 && y < skirt.high + .05 && (x > skirt.side - .08 || z > skirt.end - .08)) reachable.push(i)
      else if (normal.getY(i) > .7 && lid(y, rest[3 * i + 2])) tops.push(i)
    }
    const clean = color.array.slice()
    return { mesh, color, rest, normal, clean, paint: clean.slice(), dark: new Float32Array(color.count), wear: new Uint8Array(color.count), reachable, tops }
  })
  let soot: SootArea = 'none'
  // How far the car is burnt, over the nose and all over, 0 to 1.
  const burnt = { nose: 0, all: 0 }

  function show({ color, rest, paint, dark }: typeof panels[number], i: number) {
    const z = rest[3 * i + 2]
    const front = soot === 'front' || soot === 'all' ? THREE.MathUtils.smoothstep(-z, .5, 1.6) : 0
    const rear = soot === 'rear' || soot === 'all' ? THREE.MathUtils.smoothstep(z, .6, 1.7) : 0
    const shade = (1 - .84 * Math.max(front, rear)) * (1 - .68 * dark[i])
    const fire = Math.max(burnt.all, burnt.nose * THREE.MathUtils.smoothstep(-z, .1, 1.5))
    if (!fire) return void color.setXYZ(i, paint[3 * i] * shade, paint[3 * i + 1] * shade, paint[3 * i + 2] * shade)
    // The paint goes in patches, and leaves grey ash and some rust on black metal.
    const fleck = hash(i, 11), gone = Math.min(1, Math.max(0, 1.7 * fire - .7 * fleck)), ash = .016 + .045 * fleck * fleck, rust = hash(i, 23) > .8 ? .035 : 0
    color.setXYZ(i, THREE.MathUtils.lerp(paint[3 * i] * shade, ash + rust, gone), THREE.MathUtils.lerp(paint[3 * i + 1] * shade, ash + .35 * rust, gone), THREE.MathUtils.lerp(paint[3 * i + 2] * shade, ash, gone))
  }

  // Take the paint off one vertex, down to `level`. It never comes back.
  function wound(panel: typeof panels[number], i: number, level: number, dull: number) {
    if (level <= panel.wear[i]) return 0
    panel.wear[i] = level
    const tint = layers[level - 1]
    panel.paint[3 * i] = tint.r * dull
    panel.paint[3 * i + 1] = tint.g * dull
    panel.paint[3 * i + 2] = tint.b * dull
    show(panel, i)
    return 1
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
    // Burn the paint off the nose, or off the whole car.
    char(nose: number, all: number) {
      if (burnt.nose === nose && burnt.all === all) return
      Object.assign(burnt, { nose, all })
      repaint()
    },
    scratch({ x, z, normalX, normalZ, from, to, low, high, spread, depth, seed }: Scratch, attached = (_: THREE.Object3D) => true) {
      const start = Math.min(from, to), end = Math.max(from, to)
      let marked = 0
      for (const panel of panels) {
        if (!attached(panel.mesh)) continue
        const { rest, reachable, color } = panel
        const before = marked
        for (const i of reachable) {
          const height = rest[3 * i + 1]
          if (height < low - .03 || height > high + .03) continue
          const dx = rest[3 * i] - x, dz = rest[3 * i + 2] - z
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
          marked += wound(panel, i, level, .75 + .4 * hash(row, seed))
        }
        if (marked > before) color.needsUpdate = true
      }
      return marked
    },
    graze({ x, y, z, normalX, normalY, normalZ, wayX, wayY, wayZ, long, wide, depth, seed }: Graze, attached = (_: THREE.Object3D) => true) {
      // Across the lines, in the plane of the patch.
      const acrossX = normalY * wayZ - normalZ * wayY, acrossY = normalZ * wayX - normalX * wayZ, acrossZ = normalX * wayY - normalY * wayX
      let marked = 0
      for (const panel of panels) {
        if (!attached(panel.mesh)) continue
        const { rest, normal, color } = panel
        const before = marked
        for (const list of [panel.reachable, panel.tops]) for (const i of list) {
          if (normal.getX(i) * normalX + normal.getY(i) * normalY + normal.getZ(i) * normalZ < .45) continue
          const dx = rest[3 * i] - x, dy = rest[3 * i + 1] - y, dz = rest[3 * i + 2] - z
          const across = dx * acrossX + dy * acrossY + dz * acrossZ
          if (Math.abs(across) > wide) continue
          const out = dx * normalX + dy * normalY + dz * normalZ
          if (out > .14 || out < -.26) continue
          const along = dx * wayX + dy * wayY + dz * wayZ, row = Math.round(across / .036), reach = long * (.6 + .4 * hash(row, seed + 3))
          if (Math.abs(along) > reach) continue
          const force = Math.min(.78, depth * (.95 - .5 * (along / reach) ** 2) * Math.min(1, (wide - Math.abs(across)) / .05 + .3))
          const rough = grain(along, across, seed)
          if (rough > force) continue
          marked += wound(panel, i, rough > .72 * force ? 1 : hash(row, seed + 5) < .18 * depth ? 3 : 2, .75 + .4 * hash(row, seed))
        }
        if (marked > before) color.needsUpdate = true
      }
      return marked
    },
    // How dark the folds of the metal are at a vertex, 0 to 1.
    shade(p: number, i: number, dark: number) {
      const panel = panels[p]
      if (panel.dark[i] === dark) return
      panel.dark[i] = dark
      show(panel, i)
      panel.color.needsUpdate = true
    },
    // Give the car its paint back.
    polish() {
      for (const { clean, paint, wear } of panels) {
        paint.set(clean)
        wear.fill(0)
      }
      burnt.nose = burnt.all = 0
      repaint()
    },
  }
}
