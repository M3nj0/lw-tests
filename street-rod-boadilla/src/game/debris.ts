import * as THREE from 'three'
import { enginePartShapes, type EnginePart } from './engine-parts.ts'
import { stonePartShapes, type StonePart } from './stone-parts.ts'

export type Chunk = {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  part: EnginePart | StonePart
  spin?: number                   // rad/s
  life?: number                   // seconds
}

// Share of its speed that a part loses to the air per second.
export const debrisDrag = .15

// Outside the loaded map the ground answers -50 or NaN.
const missing = -50

// Loose parts that fall, bounce and come to rest. The pool is fixed, and a full one reuses its oldest piece.
export function createDebris(ground: (x: number, z: number) => number, capacity = 96) {
  const stones = stonePartShapes()
  const shapes: [Chunk['part'], THREE.BufferGeometry][] = [...enginePartShapes(), ...stones]
  const silent = new Set<Chunk['part']>(stones.map(([name]) => name))
  const vertices = shapes.reduce((sum, [, geometry]) => sum + geometry.attributes.position.count, 0)
  // One batch draws every kind of part in one go.
  const mesh = new THREE.BatchedMesh(capacity, vertices, 0,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }))
  mesh.sortObjects = mesh.perObjectFrustumCulled = false
  const kinds = new Map(shapes.map(([name, geometry]) => {
    geometry.computeBoundingBox()
    const kind = { id: mesh.addGeometry(geometry), rest: -geometry.boundingBox!.min.y, silent: silent.has(name) }
    geometry.dispose()
    return [name, kind] as const
  }))
  const first = kinds.get(shapes[0][0])!.id
  for (let i = 0; i < capacity; i++) mesh.addInstance(first)
  mesh.name = 'Debris'
  mesh.frustumCulled = false
  const position = new Float32Array(capacity * 3), velocity = new Float32Array(capacity * 3), axis = new Float32Array(capacity * 3)
  const rest = new Float32Array(capacity), floor = new Float32Array(capacity), yaw = new Float32Array(capacity)
  const angle = new Float32Array(capacity), spin = new Float32Array(capacity)
  const life = new Float32Array(capacity), age = new Float32Array(capacity)
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), scale = new THREE.Vector3()
  const turn = new THREE.Quaternion(), tumble = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  const about = new THREE.Vector3()
  const asleep = new Uint8Array(capacity), quiet = new Uint8Array(capacity)
  let live = 0

  function sample(i: number) {
    const height = ground(position[i * 3], position[i * 3 + 2])
    if (Number.isFinite(height) && height !== missing) floor[i] = height + rest[i]
  }

  function draw(i: number) {
    const shrink = Math.max(0, Math.min(1, life[i] - age[i]))
    place.fromArray(position, i * 3)
    turn.setFromAxisAngle(up, yaw[i]).multiply(tumble.setFromAxisAngle(about.fromArray(axis, i * 3), angle[i]))
    scale.setScalar(shrink)
    mesh.setMatrixAt(i, matrix.compose(place, turn, scale))
  }

  function step(i: number, dt: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) {
    const x = i * 3, y = x + 1, z = x + 2
    velocity[y] -= 9.81 * dt
    const drag = 1 - debrisDrag * dt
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
      // Only metal strikes sparks from the road.
      if (!quiet[i]) onBounce?.(position[x], position[y], position[z], speed)
    } else {
      const slide = Math.max(0, 1 - 4 * dt)
      velocity[x] *= slide
      velocity[y] = 0
      velocity[z] *= slide
      spin[i] *= Math.max(0, 1 - 5 * dt)
      // Settle into the pose in which the part lies flat.
      const flat = Math.round(angle[i] / (2 * Math.PI)) * 2 * Math.PI
      angle[i] += (flat - angle[i]) * (1 - Math.exp(-9 * dt))
      // A piece that lies still needs no more steps.
      if (Math.hypot(velocity[x], velocity[z]) < .05 && Math.abs(spin[i]) < .05 && Math.abs(flat - angle[i]) < .01) {
        asleep[i] = 1
        angle[i] = flat
      }
    }
  }

  function clear() {
    live = 0
    life.fill(0)
    age.fill(0)
    mesh.visible = false
    for (let i = 0; i < capacity; i++) mesh.setVisibleAt(i, false)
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
      const kind = kinds.get(chunk.part)!
      mesh.setGeometryIdAt(slot, kind.id)
      rest[slot] = kind.rest
      quiet[slot] = kind.silent ? 1 : 0
      yaw[slot] = Math.random() * 2 * Math.PI
      spin[slot] = chunk.spin ?? 10
      life[slot] = chunk.life ?? 8
      angle[slot] = age[slot] = 0
      floor[slot] = -Infinity
      asleep[slot] = 0
      sample(slot)
      draw(slot)
      mesh.setVisibleAt(slot, true)
      mesh.visible = true
    },
    update(seconds: number, onBounce?: (x: number, y: number, z: number, speed: number) => void) {
      if (!live || seconds <= 0) return
      const steps = Math.ceil(seconds * 30)
      for (let i = 0; i < capacity; i++) {
        if (!life[i]) continue
        for (let n = 0; n < steps && !asleep[i]; n++) step(i, seconds / steps, onBounce)
        age[i] += seconds
        draw(i)
        if (age[i] < life[i]) continue
        life[i] = 0
        live--
        mesh.setVisibleAt(i, false)
      }
      mesh.visible = live > 0
    },
    stats() { return { capacity, live } },
    dispose() {
      mesh.removeFromParent()
      ;(mesh.material as THREE.Material).dispose()
      mesh.dispose()
    },
  }
}

export type Debris = ReturnType<typeof createDebris>
