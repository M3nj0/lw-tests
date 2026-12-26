import { parkedRallyCar } from './parked-car.ts'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { streetBands } from './corridor-catalog.ts'
import { createCorridorFrontage, removeSourceBuildings, type CorridorBlocks } from './corridor-frontage.ts'
import { createCorridorMesh, createStreetDetails } from './corridor-mesh.ts'
import type { Barrier, CorridorSurvey, Footprint, Frontage, Kerb } from './corridor-profile.ts'
import { removeOverlappingRoadFurniture, type Bollard, type Fixture, type FixtureAnimation } from './corridor-furniture.ts'
import { applyCorridorSurfaceLayers, createCorridorSurfaceLayer, isCorridorTreeZone, remainingRoadPaint, surfaceOverlapsTile, type CorridorSurfaces } from './corridor-surfaces.ts'
import { createTreeLayer, type PlantedTree } from './features.ts'
import { createLocationLookup } from './location.ts'
import { createRoadIndex, type Point, type ReadJson } from './roads.ts'
import { coversTree, lampColors, lampFootOf, readFurniture, readTrees, type GardenWall, type TileLamp, type TileTree } from './standing.ts'
import { createStreetHighlight } from './street-highlight.ts'
import { createTerrain, mapBounds, tileCoordinates, tileOrigin, tileSize } from './terrain.ts'

type TileCatalog = { terrain: string[]; objects: string[] }
type Lighting = {
  fog: string; sun: string; sunIntensity: number; sunDirection: number[]
  sky: string; ground: string; ambientIntensity: number
}
type Tile = { model: THREE.Group | null; trees: THREE.InstancedMesh[] }
type StreetFrontage = { axis: Point; fronts: Frontage[]; tiles: CorridorBlocks; trees: PlantedTree[] }
type MapAssets = (path: string, signal: AbortSignal) => Promise<Response>

const baseUrl = import.meta.env.BASE_URL
const exportDir = 'map-details'
const detailRadius = 1600
const maxRequests = 6

async function unpack(bytes: ArrayBuffer) {
  const tag = new Uint8Array(bytes, 0, 2)
  return tag[0] === 0x1f && tag[1] === 0x8b
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : bytes
}

async function readModel(bytes: ArrayBuffer, loader: GLTFLoader, signal: AbortSignal) {
  const data = await unpack(bytes)
  signal.throwIfAborted()
  const model = (await loader.parseAsync(data, '')).scene
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    const markings = object.name === 'RoadMarkings'
    object.castShadow = !markings
    object.receiveShadow = true
    if (markings) {
      object.material.polygonOffset = true
      object.material.polygonOffsetFactor = -1
      object.material.polygonOffsetUnits = -2
    }
  })
  return model
}

function disposeModel(model: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.MeshStandardMaterial>()
  model.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return
    if (object instanceof THREE.InstancedMesh) object.dispose()
    geometries.add(object.geometry)
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material)
    }
  })
  for (const geometry of geometries) geometry.dispose()
  const textures = new Set([...materials].map(material => material.map).filter(texture => texture !== null))
  for (const texture of textures) {
    texture.dispose()
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close()
  }
  for (const material of materials) material.dispose()
}

export async function loadMap(signal: AbortSignal, anisotropy: number, maxTextureSize: number, { assets, showParkedCar = true }: { assets?: MapAssets; showParkedCar?: boolean } = {}) {
  const loader = new THREE.TextureLoader()
  const gltf = new GLTFLoader()
  async function request(path: string) {
    const response = assets ? await assets(path, signal) : await fetch(baseUrl + path, { signal })
    if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`)
    return response
  }
  async function json<T>(path: string): Promise<T> {
    return (await request(path)).json()
  }
  async function bytes(path: string) {
    return (await request(path)).arrayBuffer()
  }
  async function image(path: string) {
    const url = assets ? URL.createObjectURL(await (await request(path)).blob()) : baseUrl + path
    try {
      signal.throwIfAborted()
      const texture = await loader.loadAsync(url)
      if (signal.aborted) texture.dispose()
      signal.throwIfAborted()
      texture.colorSpace = THREE.SRGBColorSpace
      return texture
    } finally {
      if (assets) URL.revokeObjectURL(url)
    }
  }
  const initialTextures: THREE.Texture[] = []
  let initialLoadFailed = false
  async function initialImage(path: string) {
    const texture = await image(path)
    if (initialLoadFailed) texture.dispose()
    else initialTextures.push(texture)
    return texture
  }
  const [catalog, elevations, lighting, trees, groundImage, sky, waterImage, canopy,
    corridorSurvey, corridorSurfaces, blocks, bandData] = await Promise.all([
    json<TileCatalog>(`${exportDir}/index.json`),
    bytes(`${exportDir}/elevations.bin`),
    json<Lighting>(`${exportDir}/lighting.json`),
    json<string[]>('trees/index.json').then(ids => new Set(ids)),
    initialImage(`${exportDir}/overview.webp`),
    initialImage(`${exportDir}/sky.webp`),
    initialImage(`${exportDir}/water.webp`),
    initialImage(`${exportDir}/tree-canopy.png`),
    json<CorridorSurvey>(`${exportDir}/corridors/nacedero.json`),
    json<CorridorSurfaces>(`${exportDir}/corridors/nacedero-surfaces.json`),
    json<CorridorBlocks>(`${exportDir}/corridors/nacedero-blocks.json`),
    Promise.all(streetBands.map(async ([id, name]) => {
      const [surfaces, frontage] = await Promise.all([
        json<CorridorSurfaces>(`${exportDir}/corridors/${id}-surfaces.json`),
        json<StreetFrontage>(`${exportDir}/corridors/${id}-frontage.json`),
      ])
      return { name, surfaces, frontage }
    })),
  ]).then(results => {
    signal.throwIfAborted()
    return results
  }).catch(error => {
    initialLoadFailed = true
    for (const texture of initialTextures) texture.dispose()
    throw error
  })
  const bands = bandData.map(band => ({
    ...band,
    layer: createCorridorSurfaceLayer(band.surfaces, undefined, band.frontage.axis, Math.min(8, anisotropy), maxTextureSize),
  }))
  groundImage.anisotropy = waterImage.anisotropy = canopy.anisotropy = Math.min(8, anisotropy)

  const scene = new THREE.Scene()
  sky.mapping = THREE.EquirectangularReflectionMapping
  scene.background = sky
  const fog = new THREE.FogExp2(lighting.fog, .00135)
  scene.fog = fog
  const sun = new THREE.DirectionalLight(lighting.sun, lighting.sunIntensity)
  const sunDirection = new THREE.Vector3().fromArray(lighting.sunDirection)
  scene.add(sun, sun.target, new THREE.HemisphereLight(lighting.sky, lighting.ground, lighting.ambientIntensity))
  sun.castShadow = true
  sun.shadow.autoUpdate = false
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = .22
  sun.shadow.bias = -.00012
  const shadowRadius = 345
  Object.assign(sun.shadow.camera, {
    left: -shadowRadius, right: shadowRadius, top: shadowRadius, bottom: -shadowRadius,
    near: 10, far: 1750,
  })
  sun.shadow.camera.updateProjectionMatrix()

  const [startX, startZ] = corridorSurvey.roads[0][0].point
  const [endX, endZ] = corridorSurvey.roads.at(-1)!.at(-1)!.point
  const paintClearings = bands.flatMap(band => band.surfaces.oldPaintClear ?? [])
  const nacederoSurfaces = { ...corridorSurfaces, paint: remainingRoadPaint(corridorSurfaces.paint, paintClearings) }
  const streetSurface = createCorridorSurfaceLayer(nacederoSurfaces, corridorSurvey.bridge, [endX - startX, endZ - startZ], Math.min(8, anisotropy), maxTextureSize)
  const surfaceLayers = [streetSurface, ...bands.map(band => band.layer)]
  const terrain = createTerrain(elevations, catalog.terrain, groundImage, corridorSurvey.bridge, surfaceLayers)
  const kerbs: Kerb[] = [], barriers: Barrier[] = [], footprints: Footprint[] = [], fixtures: Fixture[] = []
  const corridor = createCorridorMesh(corridorSurvey, terrain.ground, nacederoSurfaces, streetSurface,
    bands.flatMap(band => band.surfaces.oldKerbClear ?? []), kerbs, barriers, fixtures)
  const frontage = createCorridorFrontage('Nacedero blocks', corridorSurvey.fronts, blocks, terrain.ground, footprints)
  const fixtureAnimations: FixtureAnimation[] = []
  const bollards: Bollard[] = []
  const streetDetails = bands.flatMap(({ name, surfaces, frontage }) => {
    const posts: Omit<Bollard, 'corridor'>[] = []
    const details = createStreetDetails(name, surfaces, terrain.ground, fixtureAnimations, posts, kerbs, barriers, fixtures)
    for (const post of posts) bollards.push({ corridor: name, ...post })
    return [createCorridorFrontage(`${name} blocks`, frontage.fronts, frontage.tiles, terrain.ground, footprints), details]
  })
  const readJson: ReadJson = path => json(path)
  const roads = createRoadIndex(readJson)
  const locate = createLocationLookup(readJson, terrain.ground, roads)
  const highlight = createStreetHighlight(scene, corridor.surface)
  const rallyCar = showParkedCar ? parkedRallyCar(terrain.ground) : undefined
  if (rallyCar) scene.add(rallyCar)
  scene.add(terrain.group, corridor.group, frontage, ...streetDetails)
  const width = mapBounds.max - mapBounds.min
  const center = (mapBounds.min + mapBounds.max) / 2
  const water = new THREE.Mesh(new THREE.PlaneGeometry(width, width), new THREE.MeshBasicMaterial({ map: waterImage }))
  water.rotation.x = -Math.PI / 2
  water.position.set(center, 0, center)
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000), new THREE.MeshBasicMaterial({ color: 0x223f62 }))
  ocean.rotation.x = -Math.PI / 2
  ocean.position.y = -.5
  scene.add(ocean, water)

  // What the corridors have put in the place of the exported furniture and trees.
  const corridors = { nacedero: corridorSurfaces, roundabout: corridorSurvey.roundabout.center, bands: bands.map(band => band.surfaces) }
  const treesLayer = createTreeLayer(canopy)
  const plantedTrees = treesLayer.plant(bands.flatMap(band => band.frontage.trees), terrain.ground)
  scene.add(...plantedTrees)
  const objects = new Set(catalog.objects)
  const origins = new Map(catalog.terrain.map(id => [id, tileOrigin(id)]))
  const resident = new Map<string, Tile>()
  const pending = new Set<string>()
  const failed = new Set<string>()
  const readinessChecks = new Set<() => void>()
  let disposed = false
  let wanted = new Map<string, number>()
  let previousCol = Infinity
  let previousRow = Infinity

  function release(id: string, tile: Tile) {
    terrain.removeDetail(id)
    if (tile.model) {
      scene.remove(tile.model)
      disposeModel(tile.model)
    }
    for (const tree of tile.trees) {
      scene.remove(tree)
      tree.dispose()
    }
  }

  async function loadTile(id: string) {
    const [ground, model, vegetation] = await Promise.allSettled([
      image(`${exportDir}/terrain/${id}.webp`),
      objects.has(id) ? bytes(`${exportDir}/objects/${id}.glb.gz`).then(data => readModel(data, gltf, signal)) : null,
      trees.has(id) ? bytes(`trees/${id}.bin`) : null,
    ])
    if (disposed || signal.aborted || !wanted.has(id) || ground.status === 'rejected' || model.status === 'rejected' || vegetation.status === 'rejected') {
      if (ground.status === 'fulfilled') ground.value.dispose()
      if (model.status === 'fulfilled' && model.value) disposeModel(model.value)
      if (ground.status === 'rejected') throw ground.reason
      if (model.status === 'rejected') throw model.reason
      if (vegetation.status === 'rejected') throw vegetation.reason
      return
    }

    const [x, z] = tileOrigin(id)
    const inCorridor = surfaceOverlapsTile(streetSurface.bounds, x, z, tileSize)
    const tileBands = bands.filter(band => surfaceOverlapsTile(band.layer.bounds, x, z, tileSize))
    const blockReplacements = [blocks[id], ...bands.map(band => band.frontage.tiles[id])].filter(Boolean)
    if (model.value && blockReplacements.length) {
      try {
        removeSourceBuildings(model.value, ...blockReplacements)
      } catch (error) {
        ground.value.dispose()
        disposeModel(model.value)
        throw error
      }
    }
    const tile = {
      model: model.value,
      trees: vegetation.value ? treesLayer.tile(id, vegetation.value, terrain.ground, (x, z) =>
        coversTree({ ...corridors, nacedero: inCorridor ? corridorSurfaces : undefined, bands: tileBands.map(band => band.surfaces) }, x, z), (x, z) => tileBands.some(({ surfaces }) => isCorridorTreeZone(surfaces, x, z))) : [],
    }
    terrain.addDetail(id, ground.value)
    if (tile.model) {
      if (inCorridor || tileBands.length) {
        const layers = tileBands.map(band => band.layer)
        if (inCorridor) layers.unshift(streetSurface)
        tile.model.traverse(object => {
          if (object instanceof THREE.Mesh && object.name === 'RoadMarkings') {
            applyCorridorSurfaceLayers(object.material, layers, 'hide replaced road paint', 'if (streetSurface.a > 0.3) discard;')
          }
        })
        removeOverlappingRoadFurniture(tile.model, inCorridor ? corridorSurfaces : undefined, corridorSurvey.roundabout.center,
          tileBands.map(band => band.surfaces))
      }
      scene.add(tile.model)
    }
    for (const tree of tile.trees) scene.add(tree)
    resident.set(id, tile)
    for (const [mesh, index] of lifted.flatMap(spot => spot.tile === id ? drawnAt(spot) : [])) hide(mesh, index)
    sun.shadow.needsUpdate = true
  }

  function schedule() {
    if (disposed || signal.aborted) return
    for (const id of wanted.keys()) {
      if (pending.size >= maxRequests) break
      if (resident.has(id) || pending.has(id) || failed.has(id)) continue
      pending.add(id)
      loadTile(id).catch(error => {
        if (disposed || signal.aborted || !wanted.has(id)) return
        failed.add(id)
        console.warn(`Could not load map tile ${id}`, error)
      }).finally(() => {
        pending.delete(id)
        schedule()
        for (const check of readinessChecks) check()
      })
    }
  }

  function update(x: number, y: number, z: number) {
    if (disposed || signal.aborted) return
    const seconds = performance.now() / 1000
    for (const animate of fixtureAnimations) animate(seconds)
    const [col, row] = tileCoordinates(x, z)
    const aboveGround = y - terrain.ground(x, z)
    fog.density = .00135 / Math.pow(1 + Math.max(0, aboveGround - 85) / 370, 1.15)
    if (Math.hypot(sun.target.position.x - x, sun.target.position.z - z) > 75 || previousCol === Infinity) {
      sun.target.position.set(x, terrain.ground(x, z), z)
      sun.position.copy(sun.target.position).addScaledVector(sunDirection, 860)
      sun.shadow.needsUpdate = true
    }
    if (col === previousCol && row === previousRow) return
    previousCol = col
    previousRow = row
    const nearby: { id: string; distance: number }[] = []
    for (const [id, [left, top]] of origins) {
      const distance = Math.hypot(left + tileSize / 2 - x, top + tileSize / 2 - z)
      if (distance < detailRadius) nearby.push({ id, distance })
    }
    nearby.sort((a, b) => a.distance - b.distance)
    wanted = new Map(nearby.map(({ id, distance }) => [id, distance]))
    for (const [id, tile] of resident) {
      if (wanted.has(id)) continue
      release(id, tile)
      resident.delete(id)
    }
    for (const id of failed) {
      if (!wanted.has(id)) failed.delete(id)
    }
    schedule()
    for (const check of readinessChecks) check()
  }

  function whenReady(radius = detailRadius) {
    return new Promise<void>((resolve, reject) => {
      function check() {
        let error: unknown
        let incomplete = false
        if (signal.aborted) error = signal.reason
        else if (disposed) error = new DOMException('The map was disposed', 'AbortError')
        else {
          for (const [id, distance] of wanted) {
            if (distance >= radius) break
            if (failed.has(id)) {
              error = new Error(`Required map tile ${id} failed to load`)
              break
            }
            if (!resident.has(id)) incomplete = true
          }
          if (!error && incomplete) return
        }
        readinessChecks.delete(check)
        signal.removeEventListener('abort', check)
        if (error) reject(error)
        else resolve()
      }
      readinessChecks.add(check)
      signal.addEventListener('abort', check, { once: true })
      check()
    })
  }

  function dispose() {
    if (disposed) return
    disposed = true
    for (const check of readinessChecks) check()
    for (const [id, tile] of resident) release(id, tile)
    resident.clear()
    terrain.dispose()
    for (const layer of surfaceLayers) layer.texture.dispose()
    for (const tree of plantedTrees) tree.dispose()
    treesLayer.dispose()
    highlight.dispose()
    disposeModel(corridor.group)
    if (rallyCar) disposeModel(rallyCar)
    disposeModel(frontage)
    for (const detail of streetDetails) disposeModel(detail)
    for (const surface of [water, ocean]) {
      surface.geometry.dispose()
      surface.material.dispose()
    }
    sun.shadow.dispose()
    for (const texture of [groundImage, sky, waterImage, canopy]) texture.dispose()
  }

  function terrainAt(raycaster: THREE.Raycaster) {
    const point = raycaster.intersectObjects([terrain.group, corridor.roadway])[0]?.point
    return point && point.y >= 0 ? point : undefined
  }

  // One thing that is drawn as instances: a street lamp or a tree. Without a tile a corridor has planted it.
  type Spot = { what: 'lamp' | 'tree'; point: Point; tile?: string }
  const lifted: Spot[] = []
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)

  function drawnAt({ what, point: [x, z], tile }: Spot) {
    const { model, trees = plantedTrees } = (tile ? resident.get(tile) : undefined) ?? {}, found: [THREE.InstancedMesh, number][] = []
    const matrix = new THREE.Matrix4(), color = new THREE.Color()
    const look = (mesh: THREE.InstancedMesh, footOf: (index: number) => Point | undefined) => {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix)
        const foot = footOf(i)
        if (foot && Math.hypot(foot[0] - x, foot[1] - z) < .05) found.push([mesh, i])
      }
    }
    if (what === 'tree') for (const mesh of trees) look(mesh, () => [matrix.elements[12], matrix.elements[14]])
    else model?.traverse(mesh => {
      if (mesh instanceof THREE.InstancedMesh && mesh.instanceColor) look(mesh, i => {
        mesh.getColorAt(i, color)
        return lampColors.has(color.getHex()) ? lampFootOf(color.getHex(), matrix.elements) : undefined
      })
    })
    return found
  }

  function hide(mesh: THREE.InstancedMesh, index: number) {
    mesh.setMatrixAt(index, nowhere)
    mesh.instanceMatrix.needsUpdate = true
  }

  // Take a lamp or a tree out of the instances and give it a model of its own that can move, with its foot at the origin.
  function lift(spot: Spot, base: number) {
    const parts = drawnAt(spot)
    if (!parts.length) return
    const model = new THREE.Group(), matrix = new THREE.Matrix4(), color = new THREE.Color()
    model.name = spot.what
    model.position.set(spot.point[0], base, spot.point[1])
    for (const [mesh, index] of parts) {
      // An instanced mesh of one shares the shape and the material, and keeps its own colour.
      const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, 1)
      mesh.getMatrixAt(index, matrix)
      matrix.elements[12] -= spot.point[0]
      matrix.elements[13] -= base
      matrix.elements[14] -= spot.point[1]
      matrix.decompose(part.position, part.quaternion, part.scale)
      part.setMatrixAt(0, new THREE.Matrix4())
      mesh.getColorAt(index, color)
      part.setColorAt(0, color)
      const offset = spot.what === 'lamp' ? lampColors.get(color.getHex()) : 0
      part.userData.part = offset ? offset > .4 ? 'glass' : 'head' : undefined
      part.castShadow = part.receiveShadow = true
      model.add(part)
      hide(mesh, index)
    }
    scene.add(model)
    lifted.push(spot)
    refreshShadows()
    return model
  }

  // Every lamp, garden wall and tree of the exported tiles, and the trees that the corridors planted.
  async function standing(tiles: readonly string[]) {
    const lamps: (TileLamp & { tile: string })[] = [], walls: GardenWall[] = [], planted: (Omit<TileTree, 'offset'> & { tile?: string })[] = []
    await Promise.all(tiles.map(async tile => {
      if (objects.has(tile)) {
        const furniture = readFurniture(await unpack(await bytes(`${exportDir}/objects/${tile}.glb.gz`)), corridors)
        lamps.push(...furniture.lamps.map(lamp => ({ ...lamp, tile })))
        walls.push(...furniture.walls)
      }
      if (trees.has(tile)) planted.push(...readTrees(tile, await bytes(`trees/${tile}.bin`)).filter(({ x, z }) => !coversTree(corridors, x, z)).map(tree => ({ ...tree, tile })))
    }))
    // The order in which the files arrive must not change the numbers of the obstacles.
    const order = (a: { tile?: string }, b: { tile?: string }) => (a.tile ?? '') < (b.tile ?? '') ? -1 : a.tile === b.tile ? 0 : 1
    walls.sort((a, b) => a.from[0] - b.from[0] || a.from[1] - b.from[1])
    return {
      lamps: lamps.sort(order), walls,
      trees: [...planted.sort(order), ...bands.flatMap(band => band.frontage.trees).map(({ point: [x, z], height, species }) => ({ x, z, height, species, tile: undefined }))],
    }
  }

  // The shadow map is drawn once and kept. Ask for a new one after moving something that casts a shadow.
  function refreshShadows() { sun.shadow.needsUpdate = true }

  // Every traced surface, in the order in which one covers another.
  const surfaces = [corridorSurfaces, ...bands.map(band => band.surfaces)]

  // The exported buildings that a corridor has replaced with its own.
  const replaced = new Set([blocks, ...bands.map(band => band.frontage.tiles)].flatMap(tiles => Object.values(tiles)).flatMap(({ buildings }) => buildings.map(({ id }) => id)))

  return { scene, bollards, fixtures, standing, lift, tree: treesLayer.single, surfaces, kerbs, barriers, footprints, replaced, refreshShadows, ground: corridor.surface, rallyCar, roads, locate, highlight: highlight.show, terrainAt, readJson, update, whenReady, dispose }
}
