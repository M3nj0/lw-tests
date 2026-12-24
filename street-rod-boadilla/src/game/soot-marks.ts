// The soot that a burning car leaves on what stands beside it: a plume up a wall, and a black sleeve round a trunk or a pole.
import * as THREE from 'three'

const vertexShader = `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const fragmentShader = `
  uniform float round_, dark;
  varying vec2 at;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    // Broad and black at the foot. Higher up it narrows, frays and lets the wall through.
    float n = noise(at * vec2(5.0, 3.5)) * 0.6 + noise(at * vec2(13.0, 7.0)) * 0.4;
    float half_ = mix(0.44, 0.26, smoothstep(0.1, 0.9, at.y)) + 0.2 * (n - 0.5);
    float side = round_ > 0.5 ? 1.0 : 1.0 - smoothstep(0.45, 1.0, abs(at.x - 0.5) / half_);
    float up = (1.0 - smoothstep(0.3, 1.0, at.y + 0.5 * (n - 0.5))) * (round_ > 0.5 ? 1.0 : smoothstep(0.0, 0.06, at.y));
    gl_FragColor = vec4(vec3(0.012), dark * side * up * (0.82 + 0.3 * n));
    #include <colorspace_fragment>
  }`

export function createSootMarks() {
  const group = new THREE.Group()
  group.name = 'Soot marks'
  const mark = (geometry: THREE.BufferGeometry, round: number) => {
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { round_: { value: round }, dark: { value: 0 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.renderOrder = 2
    mesh.visible = false
    group.add(mesh)
    return { mesh, material }
  }
  const plume = mark(new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), 0), sleeve = mark(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).translate(0, .5, 0), 1)
  return {
    group,
    // `out` points out of the wall, and `y` is its foot.
    wall(x: number, y: number, z: number, outX: number, outZ: number, wide: number, tall: number) {
      plume.mesh.position.set(x + .012 * outX, y, z + .012 * outZ)
      plume.mesh.rotation.y = Math.atan2(outX, outZ)
      plume.mesh.scale.set(wide, tall, 1)
      plume.mesh.visible = true
    },
    post(x: number, y: number, z: number, radius: number, tall: number) {
      sleeve.mesh.position.set(x, y, z)
      sleeve.mesh.scale.set(radius, tall, radius)
      sleeve.mesh.visible = true
    },
    // How black they are, 0 to 1.
    darken(level: number) { plume.material.uniforms.dark.value = sleeve.material.uniforms.dark.value = level },
    clear() { plume.mesh.visible = sleeve.mesh.visible = false },
    dispose() {
      group.removeFromParent()
      for (const { mesh, material } of [plume, sleeve]) {
        mesh.geometry.dispose()
        material.dispose()
      }
    },
  }
}
export type SootMarks = ReturnType<typeof createSootMarks>
