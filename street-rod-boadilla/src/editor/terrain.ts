import * as THREE from 'three'
import { bridgeCoordinates, type BridgeSurvey } from './corridor-profile.ts'
import { applyCorridorSurfaceLayers, surfaceOverlapsTile, type CorridorSurfaceLayer } from './corridor-surfaces.ts'

export const mapBounds = { min: -6400, max: 4800 }
export const tileSize = 400
export const terrainSpacing = 10
const spacing = terrainSpacing
const span = mapBounds.max - mapBounds.min
const side = span / spacing + 1
const cells = tileSize / spacing
const rowSize = cells + 1
const vertices = rowSize ** 2

export function tileCoordinates(x: number, z: number) {
  return [Math.floor(x / tileSize), Math.floor(z / tileSize)] as const
}

export function tileOrigin(id: string) {
  const [col, row] = id.split('_').map(Number)
  return [col * tileSize, row * tileSize] as const
}

function terrainMaterial(texture: THREE.Texture, layers: CorridorSurfaceLayer[], bridge?: BridgeSurvey) {
  const material = new THREE.MeshLambertMaterial({ map: texture })
  applyCorridorSurfaceLayers(material, layers, bridge ? 'terrain street surfaces and bridge' : 'terrain street surfaces')
  if (!bridge) return material
  if (!layers.length) material.customProgramCacheKey = () => 'terrain bridge'

  const [x, z] = bridge.start
  const frame = bridgeCoordinates(bridge)
  const [endX, endZ] = bridge.end
  const compile = material.onBeforeCompile
  material.onBeforeCompile = function (shader, renderer) {
    shader.uniforms.bridgeStart = { value: new THREE.Vector2(x, z) }
    shader.uniforms.bridgeDirection = { value: new THREE.Vector2(endX - x, endZ - z).normalize() }
    shader.uniforms.bridgeSize = { value: new THREE.Vector2(frame.length, bridge.width / 2) }
    shader.vertexShader = `varying vec2 terrainPoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nterrainPoint = position.xz;',
    )}`
    shader.fragmentShader = `
      varying vec2 terrainPoint;
      uniform vec2 bridgeStart;
      uniform vec2 bridgeDirection;
      uniform vec2 bridgeSize;
      ${shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 relativePoint = terrainPoint - bridgeStart;
        float distanceAlong = dot(relativePoint, bridgeDirection);
        float distanceAcross = abs(dot(relativePoint, vec2(-bridgeDirection.y, bridgeDirection.x)));
        float underSpan = smoothstep(-8.0, -3.0, distanceAlong)
          * (1.0 - smoothstep(bridgeSize.x + 3.0, bridgeSize.x + 8.0, distanceAlong));
        float underRoad = underSpan * (1.0 - smoothstep(bridgeSize.y + 0.1, bridgeSize.y + 1.0, distanceAcross));
        float textureVariation = 0.91 + 0.18 * diffuseColor.g;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.155, 0.086) * textureVariation, underRoad);
      `)}
    `
    compile.call(this, shader, renderer)
  }
  return material
}

export function createTerrain(raw: ArrayBuffer, ids: string[], overview: THREE.Texture, bridge?: BridgeSurvey, layers: CorridorSurfaceLayer[] = []) {
  if (raw.byteLength !== side * side * 2) throw new Error('Invalid map elevation grid')
  const heights = new DataView(raw)
  const group = new THREE.Group()
  const meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>>()
  const overviewMaterials = new Map<string, THREE.MeshLambertMaterial>()
  const tileMaterials = new Map<string, { layers: CorridorSurfaceLayer[]; bridge?: BridgeSurvey; overview: THREE.MeshLambertMaterial }>()

  function height(col: number, row: number) {
    if (col < 0 || col >= side || row < 0 || row >= side) return -50
    return heights.getInt16(2 * (row * side + col), true) / 100
  }

  function ground(x: number, z: number) {
    const col = (x - mapBounds.min) / spacing
    const row = (z - mapBounds.min) / spacing
    const ix = Math.floor(col)
    const iz = Math.floor(row)
    const u = col - ix
    const v = row - iz
    if (u + v <= 1) {
      const corner = height(ix, iz)
      return corner + u * (height(ix + 1, iz) - corner) + v * (height(ix, iz + 1) - corner)
    }
    const corner = height(ix + 1, iz + 1)
    return corner + (1 - u) * (height(ix, iz + 1) - corner) + (1 - v) * (height(ix + 1, iz) - corner)
  }

  const indices = []
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const corner = row * rowSize + col
      indices.push(corner, corner + rowSize, corner + 1, corner + 1, corner + rowSize, corner + rowSize + 1)
    }
  }
  const index = new THREE.Uint16BufferAttribute(indices, 1)
  for (const id of ids) {
    const [x0, z0] = tileOrigin(id)
    const tileLayers = layers.filter(layer => surfaceOverlapsTile(layer.bounds, x0, z0, tileSize))
    const tileBridge = !layers.length || tileLayers.includes(layers[0]) ? bridge : undefined
    const key = tileLayers.map(layer => layers.indexOf(layer)).join(',')
    let material = overviewMaterials.get(key)
    if (!material) {
      material = terrainMaterial(overview, tileLayers, tileBridge)
      overviewMaterials.set(key, material)
    }
    tileMaterials.set(id, { layers: tileLayers, bridge: tileBridge, overview: material })
    const positions = new Float32Array(3 * vertices)
    const normals = new Float32Array(3 * vertices)
    const uvs = new Float32Array(2 * vertices)
    for (let row = 0; row <= cells; row++) {
      for (let col = 0; col <= cells; col++) {
        const vertex = row * rowSize + col
        const x = x0 + col * spacing
        const z = z0 + row * spacing
        const ix = (x - mapBounds.min) / spacing
        const iz = (z - mapBounds.min) / spacing
        positions[3 * vertex] = x
        positions[3 * vertex + 1] = height(ix, iz)
        positions[3 * vertex + 2] = z
        const dx = height(ix - 1, iz) - height(ix + 1, iz)
        const dz = height(ix, iz - 1) - height(ix, iz + 1)
        const normalLength = Math.hypot(dx, 2 * spacing, dz)
        normals[3 * vertex] = dx / normalLength
        normals[3 * vertex + 1] = 2 * spacing / normalLength
        normals[3 * vertex + 2] = dz / normalLength
        uvs[2 * vertex] = (x - mapBounds.min) / span
        uvs[2 * vertex + 1] = 1 - (z - mapBounds.min) / span
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geometry.setIndex(index)
    const tile = new THREE.Mesh(geometry, material)
    tile.receiveShadow = true
    meshes.set(id, tile)
    group.add(tile)
  }

  function addDetail(id: string, texture: THREE.Texture) {
    const mesh = meshes.get(id)
    if (!mesh) {
      texture.dispose()
      return
    }
    const [x0, z0] = tileOrigin(id)
    texture.anisotropy = overview.anisotropy
    texture.repeat.set(span / tileSize, span / tileSize)
    texture.offset.set((mapBounds.min - x0) / tileSize, (z0 + tileSize - mapBounds.max) / tileSize)
    const tile = tileMaterials.get(id)!
    mesh.material = terrainMaterial(texture, tile.layers, tile.bridge)
  }

  function removeDetail(id: string) {
    const mesh = meshes.get(id)
    if (!mesh) return
    const material = tileMaterials.get(id)!.overview
    if (mesh.material === material) return
    mesh.material.map?.dispose()
    mesh.material.dispose()
    mesh.material = material
  }

  function dispose() {
    for (const [id, mesh] of meshes) {
      removeDetail(id)
      mesh.geometry.dispose()
    }
    for (const material of overviewMaterials.values()) material.dispose()
  }

  return { group, ground, addDetail, removeDetail, dispose }
}
