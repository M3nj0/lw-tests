import * as THREE from 'three'

// The pieces of the merged shell that can break, move or leave on their own. Every vertex carries the number of its piece,
// and the vertex shader moves each piece with a matrix of its own, so the shell stays one draw call.
export const pieces = [
  'body', 'headLeft', 'headRight', 'tailLeft', 'tailRight', 'spotLeft', 'spotRight',
  'windscreen', 'rearWindow', 'leftFront', 'leftRear', 'rightFront', 'rightRear',
  'frontBumper', 'grille', 'plate', 'tailgate', 'spoiler', 'doorLeft', 'doorRight', 'mirrorLeft', 'mirrorRight',
  // The skin of the roof, the frame of the window over each door, what stands inside the cabin, and the wheel that the driver turns.
  'roof', 'frameLeft', 'frameRight', 'interior', 'steeringWheel',
] as const
export type Piece = typeof pieces[number]
export const pieceIndex = Object.fromEntries(pieces.map((name, i) => [name, i])) as Record<Piece, number>
const firstPane = pieceIndex.windscreen, lastPane = pieceIndex.rightRear

// The look of a piece is a vec4. A pane: 0 whole, up to 1 cracked all over, and 2 burst, with the place where the cracks start in z and w,
// in the plane of the pane. A lamp: how cracked its lens is, how dark it is, and where the crack starts.

const vertexHead = `
attribute vec3 tag;
uniform mat4 pose[${pieces.length}];
varying vec3 vTag;
varying vec3 vSpot;
`
const fragmentHead = `
uniform vec4 look[${pieces.length}];
varying vec3 vTag;
varying vec3 vSpot;
float dice(float n) { return fract(sin(n * 127.1) * 43758.5453); }
// Glass is a tint. The samples of a pixel that it leaves out show what is behind it, so it needs no pass of its own.
const float tinted = .42;
// Spokes that run out from the blow, crooked and of different lengths, and rings between them.
float cracks(vec2 p, float reach, float spokes) {
  float r = length(p), turn = (atan(p.y, p.x) + 3.14159265) / 6.2831853;
  float bent = turn * spokes + .22 * sin(r * 17. + 6. * turn) + .12 * sin(r * 41.);
  float sector = floor(bent), side = abs(fract(bent) - .5);
  float width = .5 - side;
  float spoke = 1. - smoothstep(.0, .013, width * 6.2831853 * max(r, .02) / spokes);
  spoke *= step(r, reach * (.55 + .45 * dice(sector)));
  float along = r / .085 + .7 * dice(sector + 9.), ring = min(fract(along), 1. - fract(along)) * .085;
  float rings = (1. - smoothstep(.0, .009, ring)) * step(r, reach * .8) * step(.45, dice(sector + 31. * floor(along)));
  return max(max(spoke, rings), 1. - smoothstep(.02, .05, r));
}
`
const fragmentLook = `
{
  int piece = int(vTag.z + .5);
  vec4 state = look[piece];
  if (piece >= ${firstPane} && piece <= ${lastPane}) {
    vec2 plane = piece < ${firstPane + 2} ? vSpot.xy : vSpot.zy;
    if (state.x > 1.5) {
      // Burst. Only a jagged rim is left in the frame.
      float edge = min(min(vTag.x, 1. - vTag.x) * 1.1, min(vTag.y, 1. - vTag.y) * .5);
      float walk = atan(vTag.y - .5, vTag.x - .5) * 7.;
      float tooth = abs(fract(walk) - .5) * 2.;
      if (edge > (.02 + .1 * dice(floor(walk)) * tooth)) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .74, .74), .7);
    } else if (state.x > 0.) {
      float line = cracks(plane - state.zw, 1.7 * state.x, 11.);
      // The glass turns milky as it breaks up.
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .52, .55), .35 * state.x);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .93, .93), line);
      diffuseColor.a = min(1., tinted + .4 * state.x + line);
    } else diffuseColor.a = tinted;
  } else if (piece > 0 && piece < ${firstPane}) {
    diffuseColor.rgb *= 1. - .9 * state.y;
    if (state.x > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.97, .93, .86), .85 * cracks((vSpot.xy - state.zw) * 1.6, .35, 7.));
  }
}
`

// The material of the shell, with the matrices and the looks of its pieces.
export function pieceMaterial(material: THREE.MeshStandardMaterial) {
  const poses = pieces.map(() => new THREE.Matrix4()), looks = pieces.map(() => new THREE.Vector4())
  material.alphaToCoverage = true
  material.onBeforeCompile = shader => {
    shader.uniforms.pose = { value: poses }
    shader.uniforms.look = { value: looks }
    shader.vertexShader = vertexHead + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTag = tag;
      vSpot = position;
      transformed = (pose[int(tag.z + .5)] * vec4(transformed, 1.)).xyz;`)
    shader.fragmentShader = fragmentHead + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${fragmentLook}`)
  }
  material.customProgramCacheKey = () => 'car-pieces'
  return { poses, looks }
}

// Put the triangles of each piece next to each other, and say where each piece lies.
export function sortPieces(geometry: THREE.BufferGeometry) {
  const { tag } = geometry.attributes, order: number[][] = pieces.map(() => [])
  for (let i = 0; i < tag.count; i += 3) order[Math.round(tag.getZ(i))].push(i)
  const ranges = [] as { start: number; count: number }[]
  let start = 0
  for (const list of order) {
    ranges.push({ start, count: 3 * list.length })
    start += 3 * list.length
  }
  const triangles = order.flat()
  for (const name of Object.keys(geometry.attributes)) {
    const { array, itemSize } = geometry.attributes[name], size = 3 * itemSize, sorted = new Float32Array(array.length)
    triangles.forEach((from, to) => { for (let k = 0; k < size; k++) sorted[to * size + k] = array[from * itemSize + k] })
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(sorted, itemSize))
  }
  return ranges
}

type Range = readonly [from: number, to: number]
export type Cut = {
  x: Range; y: Range; z: Range
  faces(nx: number, nz: number, x: number): boolean  // whether a triangle with this normal and this middle belongs to it
  piece?: Piece                                       // what it becomes
  color?: number
  open?: boolean                                      // it leaves a hole
}

// Cut a stretch of sheet out of the merged shell along straight lines, and give it a piece or a colour of its own.
// The triangles outside it and the shape of the car stay as they are.
export function carve(geometry: THREE.BufferGeometry, cuts: readonly Cut[]) {
  const names = Object.keys(geometry.attributes), sizes = names.map(name => geometry.attributes[name].itemSize)
  const offset = (name: string) => names.slice(0, names.indexOf(name)).reduce((sum, _, i) => sum + sizes[i], 0)
  const at = offset('position'), normal = offset('normal'), color = offset('color'), tag = offset('tag')
  type Corner = number[]
  let triangles: Corner[][] = []
  for (let i = 0; i < geometry.attributes.position.count; i += 3) {
    triangles.push([0, 1, 2].map(k => names.flatMap((name, n) => Array.from({ length: sizes[n] }, (_, j) => geometry.attributes[name].array[(i + k) * sizes[n] + j]))))
  }
  // The two sides of a triangle that a plane crosses.
  function split(corners: Corner[], axis: number, value: number): Corner[][] {
    const sides = corners.map(corner => Math.sign(Math.round((corner[at + axis] - value) * 1e6)))
    if (!sides.includes(1) || !sides.includes(-1)) return [corners]
    return [1, -1].flatMap(side => {
      const ring: Corner[] = []
      corners.forEach((a, i) => {
        const next = (i + 1) % 3, b = corners[next]
        if (sides[i] !== -side) ring.push(a)
        if (sides[i] * sides[next] < 0) {
          const t = (value - a[at + axis]) / (b[at + axis] - a[at + axis])
          ring.push(a.map((from, k) => from + (b[k] - from) * t))
        }
      })
      return ring.slice(2).map((corner, i) => [ring[0], ring[i + 1], corner])
    })
  }
  for (const { x, y, z, faces, piece, color: tint, open } of cuts) {
    const limits = [x, y, z], middle = (corners: Corner[], axis: number) => corners.reduce((sum, corner) => sum + corner[at + axis], 0) / 3
    triangles = triangles.flatMap(corners => {
      if (corners[0][tag + 2] !== pieceIndex.body || !faces(corners[0][normal], corners[0][normal + 2], middle(corners, 0))) return [corners]
      if (limits.some(([from, to], axis) => corners.every(c => c[at + axis] <= from) || corners.every(c => c[at + axis] >= to))) return [corners]
      let bits = [corners]
      limits.forEach(([from, to], axis) => { bits = bits.flatMap(bit => split(bit, axis, from)).flatMap(bit => split(bit, axis, to)) })
      return bits.flatMap(bit => {
        if (limits.some(([from, to], axis) => middle(bit, axis) < from || middle(bit, axis) > to)) return [bit]
        if (open) return []
        const paint = tint === undefined ? undefined : new THREE.Color(tint)
        return [bit.map(corner => {
          const next = corner.slice()
          if (piece) next[tag + 2] = pieceIndex[piece]
          if (paint) paint.toArray(next, color)
          return next
        })]
      })
    })
  }
  const corners = triangles.flat()
  let from = 0
  names.forEach((name, n) => {
    const start = from
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(corners.flatMap(corner => corner.slice(start, start + sizes[n])), sizes[n]))
    from += sizes[n]
  })
}
