import * as THREE from 'three'

export type Chunk = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  size: number                    // metres across
  stretch?: number                // length over width
  r: number; g: number; b: number
  spin?: number                   // rad/s
  life?: number                   // seconds
}

// Outside the loaded map the ground answers -50 or NaN.
const missing = -50

// A box with its corners knocked about, so a piece does not read as a cube.
function chunkGeometry() {
  const geometry = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()
  const position = geometry.attributes.position
  const knock = [[.12, -.05, .08], [-.15, .1, .02], [.04, .13, -.11], [-.08, -.12, .14],
    [.15, .03, -.06], [-.02, -.14, -.1], [-.1, .06, .15], [.07, .11, .05]]
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const [dx, dy, dz] = knock[(x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)]
    position.setXYZ(i, x + dx, y + dy, z + dz)
  }
  geometry.computeVertexNormals()
  return geometry
}

// Loose parts that fall, bounce and come to rest. The pool is fixed, and a full one reuses its oldest piece.
export function createDebris(ground: (x: number, z: number) => number, capacity = 96) {
  const mesh = new THREE.InstancedMesh(chunkGeometry(), new THREE.MeshStandardMaterial({ flatShading: true }), capacity)
  mesh.name = 'Debris'
  mesh.frustumCulled = false
  const position = new Float32Array(capacity * 3), velocity = new Float32Array(capacity * 3), axis = new Float32Array(capacity * 3)
  const size = new Float32Array(capacity), stretch = new Float32Array(capacity), floor = new Float32Array(capacity)
  const angle = new Float32Array(capacity), spin = new Float32Array(capacity)
  const life = new Float32Array(capacity), age = new Float32Array(capacity)
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3()
  const about = new THREE.Vector3(), color = new THREE.Color()
  let live = 0

  function sample(i: number) {
    const height = ground(position[i * 3], position[i * 3 + 2])
    if (Number.isFinite(height) && height !== missing) floor[i] = height + size[i] / 2
  }

  function draw(i: number) {
    const shrink = Math.max(0, Math.min(1, life[i] - age[i]))
    place.fromArray(position, i * 3)
    turn.setFromAxisAngle(about.fromArray(axis, i * 3), angle[i])
    scale.set(size[i], size[i], size[i] * stretch[i]).multiplyScalar(shrink)
    mesh.setMatrixAt(i, matrix.compose(place, turn, scale))
  }

  function step(i: number, dt: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) {
    const x = i * 3, y = x + 1, z = x + 2
    velocity[y] -= 9.81 * dt
    const drag = 1 - .15 * dt
    for (let k = x; k <= z; k++) {
      velocity[k] *= drag
      position[k] += velocity[k] * dt
    }
    angle[i] += spin[i] * dt
    sample(i)
    if (position[y] > floor[i]) return
    position[y] = floor[i]
    if (velocity[y] >= 0) return
    const speed = -velocity[y]
    if (speed > 1.2) {
      velocity[x] *= .7
      velocity[y] = .35 * speed
      velocity[z] *= .7
      spin[i] *= .6
      onBounce?.(position[x], position[y], position[z], speed)
    } else {
      const slide = Math.max(0, 1 - 4 * dt)
      velocity[x] *= slide
      velocity[y] = 0
      velocity[z] *= slide
      spin[i] *= Math.max(0, 1 - 5 * dt)
    }
  }

  function clear() {
    live = 0
    life.fill(0)
    age.fill(0)
    mesh.visible = false
    for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0))
    mesh.instanceMatrix.needsUpdate = true
  }
  clear()

  return {
    mesh, clear,
    throw(chunk: Chunk) {
      let slot = 0
      for (let i = 0; i < capacity; i++) {
        if (!life[i]) {
          slot = i
          break
        }
        if (age[i] > age[slot]) slot = i
      }
      if (!life[slot]) live++
      const at = slot * 3
      position[at] = chunk.x
      position[at + 1] = chunk.y
      position[at + 2] = chunk.z
      velocity[at] = chunk.vx
      velocity[at + 1] = chunk.vy
      velocity[at + 2] = chunk.vz
      about.randomDirection().toArray(axis, at)
      size[slot] = chunk.size
      stretch[slot] = chunk.stretch ?? 1
      spin[slot] = chunk.spin ?? 10
      life[slot] = chunk.life ?? 8
      angle[slot] = age[slot] = 0
      floor[slot] = -Infinity
      sample(slot)
      mesh.setColorAt(slot, color.setRGB(chunk.r, chunk.g, chunk.b))
      mesh.instanceColor!.needsUpdate = true
      draw(slot)
      mesh.instanceMatrix.needsUpdate = true
      mesh.visible = true
    },
    update(seconds: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) {
      if (!live || seconds <= 0) return
      const steps = Math.ceil(seconds * 30)
      for (let i = 0; i < capacity; i++) {
        if (!life[i]) continue
        for (let n = 0; n < steps; n++) step(i, seconds / steps, onBounce)
        age[i] += seconds
        draw(i)
        if (age[i] < life[i]) continue
        life[i] = 0
        live--
      }
      mesh.instanceMatrix.needsUpdate = true
      mesh.visible = live > 0
    },
    stats() { return { capacity, live } },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    },
  }
}

export type Debris = ReturnType<typeof createDebris>
