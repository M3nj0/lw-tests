import * as THREE from 'three'
import type { Elevation } from '../editor/corridor-profile.ts'
import type { Track } from '../track.ts'
import { surfaceNumber } from './surfaces.ts'
import type { SurfaceAt } from './track-road-edge.ts'

const lift = .045
const halfDepth = 1.05
const stripeWidth = .4 // metres along the road, excluding the glow
const veilHeight = .46
const edgeReach = 12

const vertexShader = `
  attribute float veil;
  varying vec2 gateUV;
  varying float airborne, distanceFade;
  void main() {
    gateUV = uv;
    airborne = veil;
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    distanceFade = 1.0 - smoothstep(100.0, 170.0, length(eye.xyz));
    gl_Position = projectionMatrix * eye;
  }`

const fragmentShader = `
  uniform float phase, motion, coreHalfWidth;
  varying vec2 gateUV;
  varying float airborne, distanceFade;

  float bell(float amount) { return exp(-amount * amount); }

  void main() {
    float across = gateUV.x;
    float ends = smoothstep(0.0, 0.035, across) * smoothstep(0.0, 0.035, 1.0 - across);
    float head = phase * 1.52 - 0.26;
    float pulse = motion * (bell((across - head) / 0.105) + 0.28 * bell((across - head + 0.13) / 0.19));
    float shimmer = 1.0 + motion * 0.10 * cos(across * 32.0 - phase * 6.2831853);

    vec3 amber = vec3(1.0, 0.47, 0.018);
    vec3 gold = vec3(1.0, 0.78, 0.085);
    vec3 bright = vec3(1.0, 0.95, 0.32);
    vec3 colour;
    float opacity;
    if (airborne > 0.5) {
      float haze = pow(1.0 - gateUV.y, 3.5);
      opacity = haze * (0.32 + pulse * 0.36) * shimmer;
      colour = mix(gold, bright, min(1.0, pulse * 0.7));
    } else {
      float fromLine = abs(2.0 * gateUV.y - 1.0);
      float fade = 1.0 - smoothstep(0.67, 1.0, fromLine);
      float halo = bell(fromLine * 2.45) * (0.30 + 0.25 * pulse);
      float shoulder = bell(fromLine * 5.3) * 0.20;
      float edge = max(0.018, 0.5 * fwidth(fromLine));
      float core = 1.0 - smoothstep(coreHalfWidth - edge, coreHalfWidth + edge, fromLine);
      opacity = fade * shimmer * (halo + shoulder + core * (0.44 + pulse * 0.23));
      colour = mix(mix(amber, gold, shoulder * 4.0), bright, core);
    }
    gl_FragColor = vec4(colour, min(1.0, opacity) * ends * distanceFade);
    #include <colorspace_fragment>
  }`

function roadMaterial(surface: number) {
  return surface === surfaceNumber.asphalt || surface === surfaceNumber.stone
}

function gateGeometry(gate: Track['start'], ground: Elevation, surfaceAt: SurfaceAt) {
  const [x, z] = gate.point, [dx, dz] = gate.direction

  function onRoad(px: number, pz: number) {
    const surface = surfaceAt(px, pz)
    // A transverse join in the road can be paving even though the driving lanes continue on each side.
    return roadMaterial(surface) || surface === surfaceNumber.paving &&
      roadMaterial(surfaceAt(px - .8 * dx, pz - .8 * dz)) && roadMaterial(surfaceAt(px + .8 * dx, pz + .8 * dz))
  }

  function border(cx: number, cz: number, side: number) {
    const contains = (across: number) => onRoad(cx - dz * across * side, cz + dx * across * side)
    let inside = 0
    while (inside < edgeReach && contains(inside + .2)) inside += .2
    if (inside >= edgeReach) return edgeReach
    let outside = inside + .2
    for (let i = 0; i < 7; i++) {
      const middle = (inside + outside) / 2
      if (contains(middle)) inside = middle
      else outside = middle
    }
    return inside
  }

  function span(cx: number, cz: number) {
    if (!onRoad(cx, cz)) return
    return { left: border(cx, cz, -1), right: border(cx, cz, 1) }
  }

  const centreSpan = span(x, z)
  if (!centreSpan || centreSpan.left + centreSpan.right < 1) return
  const centre = centreSpan
  const columns = Math.ceil((centre.left + centre.right) / .25)
  const positions: number[] = [], uvs: number[] = [], layers: number[] = [], indices: number[] = []

  // Both the pool of light and its low haze use samples from the road, including its crown and camber.
  function strip(rows: number, veil: boolean) {
    const start = positions.length / 3
    for (let row = 0; row <= rows; row++) {
      const v = row / rows
      const along = veil ? 0 : (v * 2 - 1) * halfDepth
      const cx = x + dx * along, cz = z + dz * along
      const extent = veil || along === 0 ? centre : span(cx, cz) ?? centre
      const up = lift + (veil ? v * veilHeight : 0)
      for (let column = 0; column <= columns; column++) {
        const u = column / columns
        const across = u * (extent.left + extent.right) - extent.left
        const px = cx - dz * across, pz = cz + dx * across
        const py = ground(px, pz)
        if (!Number.isFinite(py) || py === -50) return false
        positions.push(px, py + up, pz)
        uvs.push(u, v)
        layers.push(veil ? 1 : 0)
        if (row === rows || column === columns) continue
        const index = start + row * (columns + 1) + column
        indices.push(index, index + 1, index + columns + 1, index + 1, index + columns + 2, index + columns + 1)
      }
    }
    return true
  }

  if (!strip(10, false) || !strip(1, true)) return
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('veil', new THREE.Float32BufferAttribute(layers, 1))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}

export function createCheckpointLight(checkpoints: readonly Track['start'][], ground: Elevation, surfaceAt: SurfaceAt) {
  const group = new THREE.Group()
  group.name = 'Checkpoint lights'
  const phase = { value: 0 }, motion = { value: 1 }
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms: { phase, motion, coreHalfWidth: { value: stripeWidth / (2 * halfDepth) } },
    blending: THREE.AdditiveBlending, transparent: true, depthTest: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
  const meshes = checkpoints.map((gate, index) => {
    const geometry = gateGeometry(gate, ground, surfaceAt)
    if (!geometry) return
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = `Checkpoint ${index + 1} halo`
    mesh.visible = false
    mesh.renderOrder = 2
    group.add(mesh)
    return mesh
  })
  let visible: typeof meshes[number]

  return {
    group,
    update(checkpoint: number | undefined, seconds: number, reduced = false) {
      const next = checkpoint === undefined ? undefined : meshes[checkpoint]
      if (next !== visible) {
        if (visible) visible.visible = false
        if (next) next.visible = true
        visible = next
      }
      if (!visible) return
      phase.value = reduced ? 0 : seconds / 1.48 % 1
      motion.value = reduced ? 0 : 1
    },
    dispose() {
      group.removeFromParent()
      for (const mesh of meshes) mesh?.geometry.dispose()
      group.clear()
      material.dispose()
    },
  }
}
