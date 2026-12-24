// Whatever stands upright in the exported tiles: street lamps, garden walls and trees. The rules that decide what the map draws
// are here too, so that the obstacles of the game agree with the picture. No three.js scene is needed to read any of it.
import * as THREE from 'three'
import { clearsCorridorFurniture, corridorSurfaceAt, type CorridorSurfaces } from './corridor-surfaces.ts'
import type { Point } from './roads.ts'
import { tileOrigin } from './terrain.ts'

// The colours of the four parts of a street lamp, and how far each stands from the pole along its own x axis.
export const lampColors = new Map([[0x40474a, 0], [0x31383a, 0], [0x343d3a, .33], [0xffeed3, .47]])
export const lampPole = 0x40474a, lampFoot = 0x31383a, lampGlass = 0xffeed3
const curbstoneColor = 0xbfb9aa
// The masonry of the garden walls and of the planters, and the hedge that some of them carry.
const gardenColors = new Set([0xb69b87, 0xb7ac9f, 0xb08a6b])

type Corridors = { nacedero?: CorridorSurfaces; roundabout: Point; bands: readonly CorridorSurfaces[] }

// Where the lamp stands that a part belongs to.
export function lampFootOf(tint: number, elements: ArrayLike<number>): Point {
  const alongX = Math.hypot(elements[0], elements[2]) || 1, offset = lampColors.get(tint) ?? 0
  return [elements[12] + offset * elements[0] / alongX, elements[14] + offset * elements[2] / alongX]
}

// Whether an exported piece of street furniture stays, or a corridor has taken its place.
export function keepsFurniture({ nacedero, roundabout, bands }: Corridors, tint: number, elements: ArrayLike<number>) {
  // Only the Nacedero block uses this garden in 2_0. Its new gate faces the parking bays.
  if ((tint === 0xb69b87 || tint === 0x495931) &&
    elements[12] > 800 && elements[12] < 895 && elements[14] > 54 && elements[14] < 154) return false
  const lamp = lampColors.has(tint), [x, z] = lampFootOf(tint, elements)
  if (bands.some(corridor => clearsCorridorFurniture(corridor, x, z))) return false
  if (!lamp && tint !== curbstoneColor) return true
  const under = nacedero && corridorSurfaceAt(nacedero, x, z)
  const surface = bands.reduce((finish, corridor) => corridorSurfaceAt(corridor, x, z) || finish, under)
  if (lamp) return !(surface === 'asphalt' || under === 'island' || Math.hypot(x - roundabout[0], z - roundabout[1]) < 22 && surface === 'paving')
  return !surface
}

// Whether a road or a pavement of a corridor covers the place of an exported tree.
export function coversTree({ nacedero, roundabout: [cx, cz], bands }: Corridors, x: number, z: number) {
  if (bands.some(surfaces => {
    const surface = corridorSurfaceAt(surfaces, x, z)
    return surface === 'asphalt' || surface === 'paving' || surface === 'shoulder'
  })) return true
  if (!nacedero) return false
  const surface = corridorSurfaceAt(nacedero, x, z)
  return surface === 'asphalt' || surface === 'paving' || (x > 864 && x < 894 && z > 55 && z < 94) || surface === 'island' && Math.hypot(x - cx, z - cz) < 6.5
}

export type TileTree = { offset: number; x: number; z: number; height: number; species: number }

export function readTrees(id: string, data: ArrayBuffer): TileTree[] {
  const [x0, z0] = tileOrigin(id), bytes = new DataView(data)
  if (bytes.byteLength % 6 !== 0) throw new Error(`Invalid tree tile ${id}`)
  return Array.from({ length: bytes.byteLength / 6 }, (_, i) => {
    const offset = 6 * i, selector = (i * 17 + bytes.getInt16(offset, true)) % 20
    return {
      offset, x: x0 + bytes.getInt16(offset, true) / 10, z: z0 + bytes.getInt16(offset + 2, true) / 10, height: bytes.getInt16(offset + 4, true) / 10,
      species: selector < 8 ? 0 : selector < 15 ? 1 : selector < 17 ? 2 : 3,
    }
  })
}

// Half the width of the crown that the map draws, in metres. Species 2 is a fir and 4 a cypress.
export const crownWidth = (height: number, species: number) => Math.min(7, height * (species === 4 ? .14 : species === 2 ? .23 : .45))
// The drawn stem tapers. This is its radius at the height of a bumper.
export const trunkRadius = (height: number, species: number) => Math.max(.07, .06 * crownWidth(height, species))

// Every instanced piece of an exported tile, read straight from the file.
export function readInstances(glb: ArrayBuffer) {
  const view = new DataView(glb), head = view.getUint32(12, true)
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, head))), binary = 28 + head
  const read = (index: number) => {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index], { byteOffset: start = 0 } = gltf.bufferViews[bufferView]
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type as 'VEC3'], at = binary + start + byteOffset
    if (componentType !== 5126 && componentType !== 5121) throw new Error(`Unexpected instance data ${componentType}`)
    const data = componentType === 5126 ? new Float32Array(glb.slice(at, at + 4 * width * count)) : new Uint8Array(glb, at, width * count)
    return { data, width, count, scale: componentType === 5126 ? 1 : 1 / 255 }
  }
  const pieces: { tint: number; matrix: THREE.Matrix4; size: THREE.Vector3 }[] = []
  const place = new THREE.Vector3(), turn = new THREE.Quaternion(), color = new THREE.Color()
  for (const node of gltf.nodes) {
    const attributes = node.extensions?.EXT_mesh_gpu_instancing?.attributes
    if (!attributes?._COLOR_0) continue
    const at = read(attributes.TRANSLATION), turned = read(attributes.ROTATION), sized = read(attributes.SCALE), tinted = read(attributes._COLOR_0)
    for (let i = 0; i < at.count; i++) {
      const size = new THREE.Vector3().fromArray(sized.data, 3 * i)
      const [r, g, b] = [0, 1, 2].map(k => tinted.data[tinted.width * i + k] * tinted.scale)
      pieces.push({ tint: color.setRGB(r, g, b).getHex(), size, matrix: new THREE.Matrix4().compose(place.fromArray(at.data, 3 * i), turn.fromArray(turned.data, 4 * i), size) })
    }
  }
  return pieces
}

export type TileLamp = { point: Point; base: number; height: number; radius: number }
export type GardenWall = { from: Point; to: Point; width: number; bottom: number; top: number }

// The street lamps and the garden walls of a tile that a corridor has not replaced.
export function readFurniture(glb: ArrayBuffer, corridors: Corridors) {
  const lamps: TileLamp[] = [], walls: GardenWall[] = []
  for (const { tint, matrix: { elements }, size } of readInstances(glb)) {
    if (!lampColors.has(tint) && !gardenColors.has(tint) || !keepsFurniture(corridors, tint, elements)) continue
    const x = elements[12], y = elements[13], z = elements[14]
    // The foot is wider than the pole, and it is what a bumper meets.
    if (tint === lampPole) lamps.push({ point: [x, z], base: y - size.y / 2, height: size.y, radius: .12 })
    else if (gardenColors.has(tint)) {
      const long = Math.hypot(elements[0], elements[2]) || 1, half = Math.max(0, size.x / 2 - size.z / 2)
      const dx = elements[0] / long * half, dz = elements[2] / long * half
      walls.push({ from: [x - dx, z - dz], to: [x + dx, z + dz], width: size.z, bottom: y - size.y / 2, top: y + size.y / 2 })
    }
  }
  return { lamps, walls }
}
