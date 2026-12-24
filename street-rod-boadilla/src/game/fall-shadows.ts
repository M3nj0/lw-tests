import * as THREE from 'three'

const vertexShader = `
  attribute float strength;
  varying vec2 disc;
  varying float dark;
  void main() {
    disc = position.xz;
    dark = strength;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // The road is not flat. Test the depth a little closer to the camera, so it does not cut the shadow.
    mv.z += min(0.3, -mv.z * 0.2);
    vec4 front = projectionMatrix * mv;
    gl_Position.z = front.z / front.w * gl_Position.w;
  }`

const fragmentShader = `
  varying vec2 disc;
  varying float dark;
  void main() {
    float opacity = dark * (1.0 - smoothstep(0.35, 1.0, length(disc)));
    if (opacity < 0.004) discard;
    gl_FragColor = vec4(0.05, 0.035, 0.05, opacity);
  }`

const missing = -50
const up = new THREE.Vector3(0, 1, 0)

// Soft spots under whatever flies or rolls. The shadow map of the world is drawn once, so it cannot follow a moving piece.
export function createFallShadows(ground: (x: number, z: number) => number, capacity = 16) {
  const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const strength = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('strength', strength)
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, fog: false })
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = 'Fall shadows'
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.count = 0
  mesh.visible = false
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), scale = new THREE.Vector3()
  const normal = new THREE.Vector3(), tilt = new THREE.Quaternion(), turn = new THREE.Quaternion()

  return {
    mesh,
    // Begin a frame without shadows.
    clear() {
      mesh.count = 0
      mesh.visible = false
    },
    // The shadow of a piece of `length` by `width` metres (half sizes) at height `y`. Higher up it is wider and fainter.
    cast(x: number, y: number, z: number, heading: number, length: number, width: number) {
      const floor = ground(x, z)
      if (mesh.count === capacity || !Number.isFinite(floor) || floor === missing) return
      const east = ground(x + .3, z), south = ground(x, z + .3), height = Math.max(0, y - floor)
      normal.set(east === missing ? 0 : (floor - east) / .3 || 0, 1, south === missing ? 0 : (floor - south) / .3 || 0).normalize()
      tilt.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, -heading))
      const blur = 1.35 + .13 * height
      mesh.setMatrixAt(mesh.count, matrix.compose(place.set(x, floor + .025, z), tilt, scale.set(length * blur + .04 * height, 1, width * blur + .04 * height)))
      strength.setX(mesh.count, Math.max(.2, .62 - .06 * height))
      mesh.count++
      mesh.visible = mesh.instanceMatrix.needsUpdate = strength.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}
export type FallShadows = ReturnType<typeof createFallShadows>
