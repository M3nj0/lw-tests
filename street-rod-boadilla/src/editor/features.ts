import * as THREE from 'three'
import type { Point } from './roads.ts'
import { tileOrigin } from './terrain.ts'

type Ground = (x: number, z: number) => number
export type PlantedTree = { point: Point; height: number; species: number }

const canopyColors = [0xadb771, 0x9ca548, 0x819451, 0xd6ac61]

function crownGeometry(species: number) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const v = .75 - species * .25
  const addQuad = (points: number[], startU: number) => {
    const index = vertices.length / 3
    vertices.push(...points)
    indices.push(index, index + 1, index + 2, index, index + 2, index + 3)
    uvs.push(startU + .002, v + .002, startU + .498, v + .002, startU + .498, v + .248, startU + .002, v + .248)
  }

  for (const angle of [0, Math.PI / 3, 2 * Math.PI / 3]) {
    const x = Math.cos(angle)
    const z = Math.sin(angle)
    addQuad([-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z], 0)
  }
  addQuad([-1, .65, -1, 1, .65, -1, 1, .65, 1, -1, .65, 1], .5)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return geometry
}

// Tapered, asymmetric rings share one vertex-coloured mesh per species.
function streetTree(species: number) {
  const vertices: number[] = []
  const colors: number[] = []
  const bark = new THREE.Color(0x73533a)
  const leaves = new THREE.Color([0x899f58, 0x69874d, 0x416941, 0xad9b58, 0x4c683c][species])
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) => {
    vertices.push(...a.toArray(), ...b.toArray(), ...c.toArray())
    for (let i = 0; i < 3; i++) colors.push(...color.toArray())
  }
  function stem(x: number, y: number, z: number, radius: number, base: number) {
    const ring = Array.from({ length: 5 }, (_, i) => new THREE.Vector3(Math.cos(i * 1.257), 0, Math.sin(i * 1.257)))
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length]
      const foot = (v: THREE.Vector3) => v.clone().multiplyScalar(radius).add(new THREE.Vector3(0, base, 0))
      const tip = (v: THREE.Vector3) => v.clone().multiplyScalar(radius * .46).add(new THREE.Vector3(x, y, z))
      triangle(foot(a), tip(a), foot(b), bark)
      triangle(foot(b), tip(a), tip(b), bark)
    }
  }
  stem(0, .68, 0, .063, -.025)
  const fir = species === 2
  const cypress = species === 4
  if (!fir && !cypress) {
    stem(.53, .58, .12, .036, .255)
    stem(-.37, .55, -.34, .042, .31)
  }
  function crown(base: number, height: number, width: number, seed: number, x = 0, z = 0, sides = 8) {
    const levels = fir ? [[0, .14], [.12, 1], [1, 0]] : [[0, .19], [.18, .86], [.54, 1], [.87, .65], [1, 0]]
    let previous: THREE.Vector3[] = []
    for (const [level, [y, radius]] of levels.entries()) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const a = i * Math.PI * 2 / sides + seed + level * .26
        const r = width * radius * (.89 + .15 * Math.sin(17 * a + seed))
        return new THREE.Vector3(x + r * Math.cos(a) + y * (fir ? .05 : .16),
          base + height * (y + radius * .086 * Math.cos(a * 3 + seed)), z + r * Math.sin(a))
      })
      if (level) {
        for (const [i, point] of ring.entries()) {
          const next = (i + 1) % ring.length
          const color = leaves.clone().multiplyScalar(.58 + .53 * y + .09 * Math.cos(i * 13 + seed))
          triangle(previous[i], point, previous[next], color)
          if (radius) triangle(previous[next], point, ring[next], color)
        }
      }
      previous = ring
    }
  }
  if (cypress) {
    crown(.09, .94, .94, 1.92)
  } else if (fir) {
    crown(.18, .49, 1, .2)
    crown(.39, .46, .81, .7)
    crown(.6, .43, .6, 1.3)
  } else {
    // Offset two shorter boughs from the leader to break the skyline and expose the fork.
    const narrow = species === 1
    crown(.43, narrow ? .62 : .56, narrow ? .58 : .72, species + .3, -.13, .04)
    crown(.35, narrow ? .44 : .38, .48, .82, .48, .13, 6)
    crown(.39, species === 0 ? .43 : .34, .41, 1.53, -.49, -.31, 6)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function createTreeLayer(atlas: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: .39, side: THREE.DoubleSide })
  const foliage = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  const geometries = [...canopyColors.map((_, i) => crownGeometry(i)), ...canopyColors.map((_, i) => streetTree(i)), streetTree(4)]
  const colors = canopyColors.map(color => new THREE.Color(color))
  const transform = new THREE.Object3D()

  function place(mesh: THREE.InstancedMesh, index: number, ground: Ground, x: number, z: number, height: number, species: number, local: boolean, seed: number) {
    const width = Math.min(7, height * (species === 4 ? .14 : species === 2 ? .23 : .45))
    transform.position.set(x, ground(x, z), z)
    transform.rotation.y = seed * .16
    transform.scale.set(width, height, local ? width * (.88 + .13 * Math.cos(seed)) : width)
    transform.updateMatrix()
    mesh.setMatrixAt(index, transform.matrix)
    mesh.setColorAt(index, local ? new THREE.Color().setScalar(.85 + .22 * Math.sin(seed)) : colors[species])
  }

  function tile(id: string, data: ArrayBuffer, ground: Ground, onRoad: (x: number, z: number) => boolean,
    streetTrees: (x: number, z: number) => boolean) {
    const [x0, z0] = tileOrigin(id)
    const bytes = new DataView(data)
    if (bytes.byteLength % 6 !== 0) throw new Error(`Invalid tree tile ${id}`)
    const offsets = geometries.map(() => [] as number[])
    for (let offset = 0; offset < bytes.byteLength; offset += 6) {
      const x = x0 + bytes.getInt16(offset, true) / 10
      const z = z0 + bytes.getInt16(offset + 2, true) / 10
      if (onRoad(x, z)) continue
      const selector = (offset / 6 * 17 + bytes.getInt16(offset, true)) % 20
      const species = selector < 8 ? 0 : selector < 15 ? 1 : selector < 17 ? 2 : 3
      const local = (x > 500 && x < 1170 && z > -420 && z < 320 && Math.abs(x - z - 865) < 280) || streetTrees(x, z)
      offsets[species + (local ? 4 : 0)].push(offset)
    }

    return offsets.flatMap((entries, variant) => {
      if (!entries.length) return []
      const species = variant % 4
      const local = variant >= 4
      const mesh = new THREE.InstancedMesh(geometries[variant], local ? foliage : material, entries.length)
      for (const [index, offset] of entries.entries()) {
        const x = x0 + bytes.getInt16(offset, true) / 10
        const z = z0 + bytes.getInt16(offset + 2, true) / 10
        const height = bytes.getInt16(offset + 4, true) / 10
        place(mesh, index, ground, x, z, height, species, local, offset)
      }
      mesh.castShadow = true
      return [mesh]
    })
  }

  function plant(trees: PlantedTree[], ground: Ground) {
    return geometries.slice(4).flatMap((geometry, species) => {
      const matching = trees.filter(tree => tree.species === species)
      if (!matching.length) return []
      const mesh = new THREE.InstancedMesh(geometry, foliage, matching.length)
      for (const [index, { point: [x, z], height }] of matching.entries()) {
        place(mesh, index, ground, x, z, height, species, true, x * 2.7 + z * 3.3)
      }
      mesh.castShadow = true
      return [mesh]
    })
  }

  function dispose() {
    for (const geometry of geometries) geometry.dispose()
    material.dispose()
    foliage.dispose()
  }

  return { tile, plant, dispose }
}
