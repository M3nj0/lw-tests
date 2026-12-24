import * as THREE from 'three'

// The pieces of the merged shell that can break, move or leave on their own. Every vertex carries the number of its piece,
// and the vertex shader moves each piece with a matrix of its own, so the shell stays one draw call.
export const pieces = [
  'body', 'headLeft', 'headRight', 'tailLeft', 'tailRight', 'spotLeft', 'spotRight',
  'windscreen', 'rearWindow', 'leftFront', 'leftRear', 'rightFront', 'rightRear',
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
    }
  } else if (piece > 0 && piece < ${firstPane}) {
    diffuseColor.rgb *= 1. - .9 * state.y;
    if (state.x > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.97, .93, .86), .85 * cracks((vSpot.xy - state.zw) * 1.6, .35, 7.));
  }
}
`

// The material of the shell, with the matrices and the looks of its pieces.
export function pieceMaterial(material: THREE.MeshStandardMaterial) {
  const poses = pieces.map(() => new THREE.Matrix4()), looks = pieces.map(() => new THREE.Vector4())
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
