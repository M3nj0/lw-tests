import * as THREE from 'three'
import { assembly } from '../rally-car.ts'

const stone = 0xb39c80, broken = 0xd0bda0, earth = 0x1d1511, soil = 0x3b2a1e

// A pit where a bollard stood, with the paving around it broken and pushed up.
function hole() {
  const { box, disc, panel, finish } = assembly()
  disc(soil, [0, .012, 0], .43, .006, 'y', 11)
  disc(earth, [.02, .017, 0], .3, .006, 'y', 9)
  for (let i = 0; i < 9; i++) {
    const a = i * 2 * Math.PI / 9 + .25 * Math.sin(i * 5), r = .46 + .07 * Math.sin(i * 3.7), c = Math.cos(a), s = Math.sin(a)
    const w = .13 + .05 * Math.sin(i * 2.3), d = .1 + .035 * Math.cos(i * 4.1), h = .05 + .035 * Math.abs(Math.sin(i * 1.9))
    // A slab with a raised inner edge.
    const at = (out: number, across: number, y: number): [number, number, number] =>
      [(r + out) * c - across * s, y, (r + out) * s + across * c]
    const tint = i % 3 ? stone : broken
    panel(tint, at(-d, -w, h + .05), at(-d * .8, w, h + .03), at(d, w * .8, .014), at(d * 1.1, -w * .9, .014))
    panel(soil, at(-d, -w, .014), at(-d * .8, w, .014), at(-d * .8, w, h + .03), at(-d, -w, h + .05))
    if (i % 2) box(tint, at(.27, .1, .03), [.09, .05, .07], 0, a)
  }
  return finish()
}

// Cracks that run out from the foot of a bollard that was pushed over.
function crack() {
  const { panel, finish } = assembly()
  for (let i = 0; i < 7; i++) {
    let a = i * 2 * Math.PI / 7 + .3 * Math.sin(i * 7), r = .14
    for (let j = 0; j < 3; j++) {
      const next = a + .35 * Math.sin(i * 3 + j * 5), end = r + .14 + .05 * Math.sin(i * 2 + j)
      const w = .028 * (1 - j / 3), v = .028 * (1 - (j + 1) / 3)
      const at = (radius: number, angle: number, across: number): [number, number, number] =>
        [radius * Math.cos(angle) - across * Math.sin(angle), .013, radius * Math.sin(angle) + across * Math.cos(angle)]
      panel(earth, at(r, a, -w), at(r, a, w), at(end, next, v), at(end, next, -v))
      a = next
      r = end
    }
  }
  // The gap that the foot has left on the side of the blow, and the slab it has lifted on the other.
  panel(earth, [-.27, .015, -.13], [-.27, .015, .13], [-.08, .015, .17], [-.08, .015, -.17])
  panel(broken, [.13, .06, -.19], [.13, .07, .17], [.37, .014, .14], [.36, .014, -.17])
  panel(soil, [.13, .013, -.19], [.13, .013, .17], [.13, .07, .17], [.13, .06, -.19])
  return finish()
}

const shapes = { hole, crack }
export type Scar = keyof typeof shapes

// Marks that a crash leaves in the pavement for the rest of the drive.
export function createGroundScars(ground: (x: number, z: number) => number, capacity = 40) {
  const group = new THREE.Group()
  group.name = 'Ground scars'
  function instances(name: Scar) {
    const { geometry, material } = shapes[name]()
    Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
    const mesh = new THREE.InstancedMesh(geometry, material, capacity)
    mesh.name = name
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const meshes = { hole: instances('hole'), crack: instances('crack') }
  const used = { hole: 0, crack: 0 }
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), scale = new THREE.Vector3()
  const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), turn = new THREE.Quaternion(), tilt = new THREE.Quaternion()

  return {
    group,
    // `heading` is the way of the blow. A full set reuses its oldest scar.
    mark(kind: Scar, x: number, z: number, heading: number, size = 1) {
      const y = ground(x, z)
      if (!Number.isFinite(y) || y === -50) return
      const slope = (dx: number, dz: number) => (ground(x + dx, z + dz) - ground(x - dx, z - dz)) || 0
      normal.set(-slope(.5, 0), 1, -slope(0, .5)).normalize()
      tilt.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, -heading))
      const mesh = meshes[kind]
      mesh.setMatrixAt(used[kind]++ % capacity, matrix.compose(place.set(x, y, z), tilt, scale.setScalar(size)))
      mesh.count = Math.min(capacity, used[kind])
      mesh.instanceMatrix.needsUpdate = true
    },
    clear() {
      used.hole = used.crack = meshes.hole.count = meshes.crack.count = 0
    },
    get counts() { return { hole: meshes.hole.count, crack: meshes.crack.count } },
    dispose() {
      group.removeFromParent()
      for (const mesh of Object.values(meshes)) {
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.dispose()
      }
    },
  }
}
export type GroundScars = ReturnType<typeof createGroundScars>
