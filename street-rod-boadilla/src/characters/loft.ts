import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export type Point = readonly [number, number, number]
export type Binding = string | readonly (readonly [joint: string, weight: number])[]

// One cross-section of a body part, always level in the bind pose.
export type Ring = {
  at: Point                       // centre
  rx: number                      // half the width
  front: number                   // depth from the centre towards +Z
  back?: number                   // depth towards -Z, the same as the front unless given
  color?: string                  // paints the band up to the next ring, the previous colour unless given
  bones?: Binding                 // the previous binding unless given
  pair?: number                   // extra depth on both sides of the front, for a chest
  square?: number                 // from 0, an ellipse, towards 1, a box with round corners. For a jaw
  legs?: number                   // how far the sides of a skirt follow the thighs, from 0 to 1
}
export type Loft = {
  sides: number
  color: string
  bones: Binding
  rings: readonly Ring[]
  detail?: number                 // rounds the loft with this many times more rings and sides, the figure's detail unless given
  start?: Point | 'flat'          // closes the end in a point or flat. Left open when missing
  end?: Point | 'flat'
}

// A small rigid piece that belongs to one joint.
export type Piece = {
  color: string
  bone: string
  at: Point
  turn?: Point                    // degrees about X, Y and Z
} & (
  | { box: Point; bevel?: number }
  | { plate: readonly (readonly [number, number])[]; depth: number }   // an outline seen from the front, extruded back
  | { hoop: readonly [radius: number, thickness: number]; sides?: number }  // lies flat
)

const degrees = Math.PI / 180

type Section = { at: Point; rx: number; front: number; back: number; pair: number; legs: number; square: number; color: string; bones: Binding }

function mixBindings(a: Binding, b: Binding, k: number): Binding {
  if (a === b) return a
  const sum = new Map<string, number>()
  const pour = (binding: Binding, share: number) => {
    for (const [joint, weight] of typeof binding === 'string' ? [[binding, 1] as const] : binding) sum.set(joint, (sum.get(joint) ?? 0) + weight * share)
  }
  pour(a, 1 - k)
  pour(b, k)
  // A vertex holds four joints.
  const strongest = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 4)
  const total = strongest.reduce((all, [, weight]) => all + weight, 0)
  return strongest.map(([joint, weight]) => [joint, weight / total] as const)
}

// Adds rings along a smooth curve through the drawn ones, which stay where they are with their colours.
function refine(rings: readonly Section[], detail: number): Section[] {
  const between = Math.round(detail)
  if (between < 2) return [...rings]
  const result: Section[] = []
  for (let i = 0; i + 1 < rings.length; i++) {
    const before = rings[Math.max(0, i - 1)], a = rings[i], b = rings[i + 1], after = rings[Math.min(rings.length - 1, i + 2)]
    result.push(a)
    for (let step = 1; step < between; step++) {
      const k = step / between
      const curve = (value: (ring: Section) => number) => {
        const p = value(a), q = value(b), rise = q - p
        // A tangent that changes sign at a peak would overshoot it.
        const slope = (from: number, to: number) => from * to <= 0 ? 0 : 2 * from * to / (from + to)
        const start = slope(p - value(before), rise), end = slope(rise, value(after) - q)
        return p + k * (k * (k * (start + end - 2 * rise) + 3 * rise - 2 * start - end) + start)
      }
      result.push({
        at: [curve(r => r.at[0]), THREE.MathUtils.lerp(a.at[1], b.at[1], k), curve(r => r.at[2])],
        rx: curve(r => r.rx), front: curve(r => r.front), back: curve(r => r.back), pair: curve(r => r.pair), legs: curve(r => r.legs), square: curve(r => r.square),
        color: a.color, bones: mixBindings(a.bones, b.bones, k),
      })
    }
  }
  result.push(rings[rings.length - 1])
  return result
}

// Bakes lofts and pieces into one skinned geometry with a colour per face.
export function skinnedAssembly(joints: readonly string[], paint: (name: string) => THREE.Color, finer = 1) {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], weights: number[] = []

  function bind(binding: Binding) {
    const list = typeof binding === 'string' ? [[binding, 1] as const] : binding
    return [0, 1, 2, 3].flatMap(i => {
      const joint = list[i] ? joints.indexOf(list[i][0]) : 0
      if (joint < 0) throw new Error(`Unknown joint ${list[i][0]}.`)
      return [[joint, list[i]?.[1] ?? 0]]
    })
  }
  function vertex([x, y, z]: Point, color: THREE.Color, binding: Binding) {
    positions.push(x, y, z)
    colors.push(color.r, color.g, color.b)
    for (const [joint, weight] of bind(binding)) {
      indices.push(joint)
      weights.push(weight)
    }
  }

  function loft({ sides: drawn, rings: rough, start, end, detail = finer, ...base }: Loft) {
    let { color, bones } = base
    const sides = detail > 1 ? 2 * Math.round(drawn * (1 + detail) / 4) : drawn
    const rings = refine(rough.map(({ at, rx, front, back = front, pair = 0, legs = 0, square = 0, ...ring }) => {
      color = ring.color ?? color
      bones = ring.bones ?? bones
      return { at, rx, front, back, pair, legs, square, color, bones }
    }), detail)
    const upward = rings[rings.length - 1].at[1] >= rings[0].at[1]
    const rows = rings.map(ring => {
      const { at: [x, y, z], rx, front, back, pair, legs, square, color, bones } = ring
      const corners = Array.from({ length: sides }, (_, k) => {
        const a = 2 * Math.PI * k / sides, power = 1 - .5 * square
        const side = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** power, ahead = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** power
        const angle = Math.min(a, 2 * Math.PI - a)
        // The cloth spans the gap between the two sides instead of following it.
        const swell = Math.exp(-(((angle - .62) / .44) ** 2))
        const extra = pair && pair * (angle < .62 ? .62 + .38 * swell : swell)
        const point: Point = [x + (rx + .35 * extra) * side, y, z + (ahead > 0 ? front : back) * ahead + extra]
        // Front and back share both thighs, so a stride never creases the cloth between them.
        const left = THREE.MathUtils.smoothstep(side, -.55, .55)
        const pull = legs * (.55 + .45 * Math.abs(side))
        const binding: Binding = pull ? [['hips', 1 - pull], ['thighL', pull * left], ['thighR', pull * (1 - left)]] : bones
        return { point, binding }
      })
      return { corners, color: paint(color), bones, centre: ring.at }
    })
    const face = (color: THREE.Color, ...corners: { point: Point; binding: Binding }[]) => {
      if (!upward) corners.reverse()
      for (const { point, binding } of corners) vertex(point, color, binding)
    }
    for (let i = 1; i < rows.length; i++) {
      const low = rows[i - 1], high = rows[i]
      for (let k = 0; k < sides; k++) {
        const next = (k + 1) % sides
        const a = low.corners[k], b = low.corners[next], c = high.corners[next], d = high.corners[k]
        face(low.color, a, b, c)
        face(low.color, c, d, a)
      }
    }
    for (const [cap, row, first] of [[start, rows[0], true], [end, rows[rows.length - 1], false]] as const) {
      if (!cap) continue
      const tip = { point: cap === 'flat' ? row.centre : cap, binding: row.bones }
      const tint = first ? row.color : rows[Math.max(0, rows.length - 2)].color
      for (let k = 0; k < sides; k++) {
        const a = row.corners[k], b = row.corners[(k + 1) % sides]
        if (first) face(tint, b, a, tip)
        else face(tint, a, b, tip)
      }
    }
  }

  function piece(item: Piece) {
    let shape: THREE.BufferGeometry
    if ('box' in item) {
      const [w, h, d] = item.box
      shape = item.bevel ? new RoundedBoxGeometry(w, h, d, 1, item.bevel) : new THREE.BoxGeometry(w, h, d)
    } else if ('plate' in item) {
      shape = new THREE.ExtrudeGeometry(new THREE.Shape(item.plate.map(([x, y]) => new THREE.Vector2(x, y))),
        { depth: item.depth, bevelEnabled: false }).translate(0, 0, -item.depth)
    } else {
      shape = new THREE.TorusGeometry(item.hoop[0], item.hoop[1], 4, item.sides ?? 8).rotateX(Math.PI / 2)
    }
    const flat = shape.index ? shape.toNonIndexed() : shape
    const [x, y, z] = item.turn ?? [0, 0, 0]
    flat.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x * degrees, y * degrees, z * degrees)))
    flat.translate(...item.at)
    const { position } = flat.attributes, color = paint(item.color)
    for (let i = 0; i < position.count; i++) vertex([position.getX(i), position.getY(i), position.getZ(i)], color, item.bone)
    shape.dispose()
    flat.dispose()
  }

  function finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
    // Light flows over the rounded parts, and only edges sharper than this stay crisp.
    // The helper merges points within a centimetre of its units, so it works on an enlarged copy.
    geometry.scale(1000, 1000, 1000)
    toCreasedNormals(geometry, 62 * degrees)
    return geometry.scale(.001, .001, .001)
  }
  return { loft, piece, finish }
}
