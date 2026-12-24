import * as THREE from 'three'

// Safety glass breaks into small lumps. They fly, bounce on the road, glitter in the sun and stay where they stop.
// One draw call for all of them. A full pool takes the oldest ones again.
export function createGlassPebbles(ground: (x: number, z: number) => number, capacity = 420) {
  const geometry = new THREE.BoxGeometry(1, .8, .9)
  const material = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 90, specular: 0xffffff })
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = 'Glass pebbles'
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.visible = false
  const at = new Float32Array(3 * capacity), speed = new Float32Array(3 * capacity), turn = new Float32Array(capacity), spin = new Float32Array(capacity), size = new Float32Array(capacity)
  const moving = new Uint8Array(capacity)
  const axis = new THREE.Vector3(1, .6, -.4).normalize(), matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), place = new THREE.Vector3(), quaternion = new THREE.Quaternion()
  const tints = [0xf4fbf4, 0xcfe4da, 0xaccbc4, 0xffffff].map(color => new THREE.Color(color))
  for (let i = 0; i < capacity; i++) mesh.setColorAt(i, tints[i % tints.length])
  let next = 0, awake = 0

  function draw(i: number) {
    place.fromArray(at, 3 * i)
    mesh.setMatrixAt(i, matrix.compose(place, quaternion.setFromAxisAngle(axis, turn[i]), scale.setScalar(size[i])))
  }

  return {
    mesh,
    throw(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
      const i = next, k = 3 * i
      next = (next + 1) % capacity
      mesh.count = Math.max(mesh.count, i + 1)
      mesh.visible = true
      if (!moving[i]) awake++
      moving[i] = 1
      at[k] = x
      at[k + 1] = y
      at[k + 2] = z
      speed[k] = vx
      speed[k + 1] = vy
      speed[k + 2] = vz
      turn[i] = 6 * Math.random()
      spin[i] = 24 * (Math.random() - .5)
      // Larger than life, or nobody would see them.
      size[i] = .022 + .028 * Math.random()
      draw(i)
      mesh.instanceMatrix.needsUpdate = true
    },
    update(seconds: number) {
      if (!awake || seconds <= 0) return
      for (let i = 0; i < mesh.count; i++) {
        if (!moving[i]) continue
        const k = 3 * i, slow = 1 - .5 * seconds
        speed[k + 1] -= 9.81 * seconds
        at[k] += speed[k] * seconds
        at[k + 1] += speed[k + 1] * seconds
        at[k + 2] += speed[k + 2] * seconds
        speed[k] *= slow
        speed[k + 2] *= slow
        turn[i] += spin[i] * seconds
        const height = ground(at[k], at[k + 2])
        const floor = (Number.isFinite(height) && height !== -50 ? height : at[k + 1] - 1) + .35 * size[i]
        if (at[k + 1] < floor) {
          at[k + 1] = floor
          speed[k] *= .55
          speed[k + 2] *= .55
          spin[i] *= .6
          speed[k + 1] = speed[k + 1] < -.8 ? -.32 * speed[k + 1] : 0
          if (!speed[k + 1] && Math.hypot(speed[k], speed[k + 2]) < .15) {
            moving[i] = 0
            awake--
          }
        }
        draw(i)
      }
      mesh.instanceMatrix.needsUpdate = true
    },
    clear() {
      next = awake = 0
      moving.fill(0)
      mesh.count = 0
      mesh.visible = false
    },
    get live() { return mesh.count },
    dispose() {
      mesh.removeFromParent()
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

export type GlassPebbles = ReturnType<typeof createGlassPebbles>
