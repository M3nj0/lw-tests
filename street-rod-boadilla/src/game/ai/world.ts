// What the client builds for the simulation when the game loads, without a screen: the course, the ground, the surfaces and every obstacle.
// It calls the same builders in the same order as the map and the client, so that the obstacles get the same numbers. The models that some
// of them draw on the way are thrown away.
import { streetBands } from '../../editor/corridor-catalog.ts'
import { createCorridorFrontage, type CorridorBlocks } from '../../editor/corridor-frontage.ts'
import { bollardSize, type Bollard, type Fixture } from '../../editor/corridor-furniture.ts'
import { createCorridorMesh, createStreetDetails } from '../../editor/corridor-mesh.ts'
import type { Barrier, CorridorSurvey, Footprint, Frontage, Kerb } from '../../editor/corridor-profile.ts'
import { createCorridorSurfaceLayer, remainingRoadPaint, type CorridorSurfaces } from '../../editor/corridor-surfaces.ts'
import type { PlantedTree } from '../../editor/features.ts'
import type { Point } from '../../editor/roads.ts'
import { coversTree, readFurniture, readTrees } from '../../editor/standing.ts'
import { createTerrain, tileCoordinates } from '../../editor/terrain.ts'
import * as THREE from 'three'
import { createTrack } from '../../track.ts'
import { createObstacles } from '../collision.ts'
import { createCourse } from '../course.ts'
import { createDrivingGround } from '../ground.ts'
import { addPosts, type Standing } from '../posts.ts'
import { createTerrainMap } from '../surfaces.ts'
import { addBarriers, addBuildings, centreline, sourceFootprints, tilesAlong, type SourceBuilding } from '../walls.ts'

// Where the files of `public/` come from. `bytes` returns them unpacked.
export type WorldFiles = {
  json<T>(path: string): Promise<T>
  bytes(path: string): Promise<ArrayBuffer>
}

type StreetFrontage = { axis: Point; fronts: Frontage[]; tiles: CorridorBlocks; trees: PlantedTree[] }
const details = 'map-details', corridorDir = `${details}/corridors`

// Some builders paint textures next to the obstacles. Nobody looks at them here, so they paint on nothing.
function unseen<T>(build: () => T): T {
  if (typeof document !== 'undefined') return build()
  const context = new Proxy({}, { get: () => () => context, set: () => true }), host = globalThis as { document?: unknown }
  host.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) }
  try {
    return build()
  } finally {
    delete host.document
  }
}

export async function createWorld({ json, bytes }: WorldFiles, trackId = 'track-1-v1-draft') {
  const [catalog, elevations, treeTiles, survey, nacedero, blocks, bands, tracks, buildingTiles] = await Promise.all([
    json<{ terrain: string[]; objects: string[] }>(`${details}/index.json`),
    bytes(`${details}/elevations.bin`),
    json<string[]>('trees/index.json'),
    json<CorridorSurvey>(`${corridorDir}/nacedero.json`),
    json<CorridorSurfaces>(`${corridorDir}/nacedero-surfaces.json`),
    json<CorridorBlocks>(`${corridorDir}/nacedero-blocks.json`),
    Promise.all(streetBands.map(async ([id, name]) => {
      const [surfaces, frontage] = await Promise.all([
        json<CorridorSurfaces>(`${corridorDir}/${id}-surfaces.json`), json<StreetFrontage>(`${corridorDir}/${id}-frontage.json`),
      ])
      return { name, surfaces, frontage }
    })),
    json<{ tracks: { id: string }[] }>('tracks/index.json').then(({ tracks }) => Promise.all(
      tracks.map(async ({ id }) => ({ id, track: createTrack(await json<unknown>(`tracks/${id}.json`)) })),
    )),
    json<string[]>('buildings/index.json'),
  ])
  const track = tracks.find(row => row.id === trackId)?.track
  if (!track) throw new Error('Unknown track: ' + trackId)
  const course = createCourse(track)
  // Use the same collision tiles and street clearances as the shared browser map.
  const road = centreline(tracks.flatMap(row => row.track.legs)), tiles = tilesAlong(road)

  // The part of `loadMap` that makes something solid.
  // Track 1's historical policies use a constant deck lift. For Track 2 reproduce the
  // client's ray samples from the road mesh and the terrain beneath the bridge.
  const renderedDeck = trackId === 'track-2'
  const deckTile = tileCoordinates(...survey.bridge.start).join('_')
  const { ground: bare, group } = createTerrain(elevations, renderedDeck ? [deckTile] : [], new THREE.Texture(), survey.bridge)
  const kerbs: Kerb[] = [], barriers: Barrier[] = [], footprints: Footprint[] = [], fixtures: Fixture[] = [], bollards: Omit<Bollard, 'corridor'>[] = []
  const { surface: mapGround, roadway } = unseen(() => {
    const [startX, startZ] = survey.roads[0][0].point, [endX, endZ] = survey.roads.at(-1)!.at(-1)!.point
    const surfaces = { ...nacedero, paint: remainingRoadPaint(nacedero.paint, bands.flatMap(band => band.surfaces.oldPaintClear ?? [])) }
    const layer = createCorridorSurfaceLayer(surfaces, survey.bridge, [endX - startX, endZ - startZ], 1, 1024)
    const corridor = createCorridorMesh(survey, bare, surfaces, layer, bands.flatMap(band => band.surfaces.oldKerbClear ?? []), kerbs, barriers, fixtures)
    createCorridorFrontage('Nacedero blocks', survey.fronts, blocks, bare, footprints)
    for (const { name, surfaces, frontage } of bands) {
      createStreetDetails(name, surfaces, bare, [], bollards, kerbs, barriers, fixtures)
      createCorridorFrontage(`${name} blocks`, frontage.fronts, frontage.tiles, bare, footprints)
    }
    return corridor
  })
  const corridors = { nacedero, roundabout: survey.roundabout.center, bands: bands.map(band => band.surfaces) }
  const replaced = new Set([blocks, ...bands.map(band => band.frontage.tiles)]
    .flatMap(tiles => Object.values(tiles)).flatMap(({ buildings }) => buildings.map(({ id }) => id)))
  // The order of `standing` in the map: tile by tile, then what the corridors planted.
  const lamps: Standing['lamps'][number][] = [], walls: Standing['walls'][number][] = [], trees: Standing['trees'][number][] = []
  const withObjects = new Set(catalog.objects), withTrees = new Set(treeTiles)
  for (const { tile, furniture, planted } of await Promise.all(tiles.map(async tile => ({
    tile,
    furniture: withObjects.has(tile) ? readFurniture(await bytes(`${details}/objects/${tile}.glb.gz`), corridors) : undefined,
    planted: withTrees.has(tile) ? readTrees(tile, await bytes(`trees/${tile}.bin`)) : [],
  })))) {
    lamps.push(...(furniture?.lamps ?? []).map(lamp => ({ ...lamp, tile })))
    walls.push(...furniture?.walls ?? [])
    trees.push(...planted.filter(({ x, z }) => !coversTree(corridors, x, z)).map(tree => ({ ...tree, tile })))
  }
  walls.sort((a, b) => a.from[0] - b.from[0] || a.from[1] - b.from[1])
  trees.push(...bands.flatMap(band => band.frontage.trees).map(({ point: [x, z], height, species }) => ({ x, z, height, species })))

  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1.3)
  const ground = createDrivingGround(mapGround, catalog.terrain, survey.bridge, renderedDeck ? (x, z) => {
    const y = mapGround(x, z)
    ray.ray.origin.set(x, y + .5, z)
    return ray.intersectObjects([group, roadway])[0]?.point.y ?? y
  } : undefined)
  const terrain = createTerrainMap([nacedero, ...bands.map(band => band.surfaces)], kerbs)
  const built = new Set(buildingTiles)
  const houses = (await Promise.all(tiles.filter(id => built.has(id)).map(id => json<SourceBuilding[]>(`buildings/${id}.json`)))).flat()
  const obstacles = createObstacles(), onTheRoad: string[] = []
  for (const { model: { position: { x, y, z } } } of bollards) {
    obstacles.add({ kind: 'bollard', at: [x, z], radius: bollardSize.radius, base: y, bottom: 0, top: bollardSize.height })
  }
  addBuildings(obstacles, [...footprints, ...sourceFootprints(houses, replaced, mapGround)], road, building => onTheRoad.push(building))
  addBarriers(obstacles, barriers, ground)
  addPosts(obstacles, { fixtures, lamps, walls, trees }, road, ground)
  return { trackId, track, course, ground, terrain, obstacles, bridge: survey.bridge, onTheRoad }
}
export type World = Awaited<ReturnType<typeof createWorld>>

// Every obstacle in the order of its number.
export function listObstacles({ obstacles }: Pick<World, 'obstacles'>) {
  const list = []
  for (let id = 1; list.length < obstacles.size; id++) {
    const obstacle = obstacles.get(id)
    if (obstacle) list.push(obstacle)
  }
  return list
}
