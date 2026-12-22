import * as THREE from 'three'
import { createBuildings, type Building } from './buildings.ts'
import { closestStreet, desiredTiles, Island, tileAt, tileCorner, type Detail, type Geography } from './map.ts'
import { detailGround, overview } from './terrain.ts'
import { coastTrees, details } from './details.ts'
import { roadPaint } from './markings.ts'
import { woodland } from './vegetation.ts'

export async function fetchAsset(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`${url} · HTTP ${response.status}`)
  return response
}

export async function json<T>(url: string, signal?: AbortSignal): Promise<T> {
  return (await fetchAsset(url, signal)).json()
}

const layers = ['geo', 'buildings', 'trees', 'terrain'] as const
type Catalog = Record<(typeof layers)[number], Set<string>>

export async function catalog(): Promise<Catalog> {
  const indices = await Promise.all(layers.map(async name =>
    [name, new Set(await json<string[]>(`/${name}/index.json`))] as const))
  return Object.fromEntries(indices) as Catalog
}

type Payload = {
  key: string, level: Detail, data: Geography,
  buildings: Building[], trees: Int16Array, photo?: ImageBitmap,
}
type Resident = {
  level: Detail, group: THREE.Group, roads: Geography['roads'],
  surface?: ReturnType<typeof detailGround>,
}

async function download(catalog: Catalog, key: string, level: Detail, signal: AbortSignal): Promise<Payload> {
  const near = level !== 'far'
  const [data, buildings, trees, image] = await Promise.all([
    near && catalog.geo.has(key) ? json<Geography>(`/geo/${key}.json`, signal) : { roads: [], areas: [] },
    catalog.buildings.has(key) ? json<Building[]>(`/buildings/${key}.json`, signal) : [],
    catalog.trees.has(key) ? fetchAsset(`/trees/${key}.bin`, signal).then(r => r.arrayBuffer()).then(b => new Int16Array(b)) : new Int16Array(),
    near && catalog.terrain.has(key) ? fetchAsset(`/terrain/${key}.webp`, signal).then(r => r.blob()) : undefined,
  ])
  signal.throwIfAborted()
  const photo = image && await createImageBitmap(image)
  return { key, level, data, buildings, trees, photo }
}

export class StreamingMap {
  private scene: THREE.Scene
  private field: Island
  private catalog: Catalog
  private base: Map<string, THREE.Mesh>
  private resident = new Map<string, Resident>()
  private pending = new Map<string, { controller: AbortController, level: Detail }>()
  private ready: Payload[] = []
  private wanted = new Map<string, Detail>()
  private failures = new Map<string, number>()
  private lastX = Infinity
  private lastZ = Infinity
  private altitude = Infinity
  evicted = 0

  constructor(scene: THREE.Scene, field: Island, base: HTMLImageElement, indices: Catalog) {
    this.scene = scene
    this.field = field
    this.catalog = indices
    this.base = overview(scene, field, base, indices.terrain)
  }

  get count() { return this.resident.size }
  get loading() { return this.pending.size + this.ready.length }
  get problems() { return this.failures.size }
  get centered() {
    return [...this.wanted].every(([key, detail]) => detail !== 'close' || this.resident.has(key) || this.failures.has(key))
  }

  street(x: number, z: number) {
    const current = this.resident.get(tileAt(x, z))
    return current ? closestStreet(current.roads, x, z) : ''
  }

  private release(key: string) {
    const previous = this.resident.get(key)
    if (!previous) return
    this.resident.delete(key)
    this.scene.remove(previous.group)
    previous.group.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose()
        if (obj.material.userData.tileOwned) obj.material.dispose()
      }
      if (obj instanceof THREE.InstancedMesh) obj.dispose()
    })
    if (previous.surface) {
      previous.surface.material.map?.dispose()
      previous.surface.material.dispose()
      this.base.get(key)!.visible = true
    }
    this.evicted++
  }

  private attach({ key, level, photo, data, buildings, trees }: Payload) {
    const close = level === 'close'
    const surface = photo && detailGround(this.field, key, photo, data, close)
    const [x,z] = tileCorner(key)
    const roof = surface?.material.map ? { texture: surface.material.map, x, z } : undefined
    const group = createBuildings(buildings, this.field.ground, close, roof)
    const planted = coastTrees(this.field,key)
    if (planted.length) group.add(woodland(this.field, key, planted, level))
    if (trees.length) group.add(woodland(this.field, key, trees, level))
    if (close) {
      group.add(details(this.field, key, data, buildings))
      const markings = roadPaint(this.field, data)
      if (markings) group.add(markings)
    }
    this.release(key)
    if (surface) {
      group.add(surface)
      this.base.get(key)!.visible = false
    }
    this.scene.add(group)
    this.resident.set(key, { level, group, surface, roads: data.roads })
  }

  private updateTarget(x: number, z: number, altitude: number) {
    this.lastX = x
    this.lastZ = z
    this.altitude = altitude
    this.wanted = desiredTiles(this.catalog.terrain, x, z, altitude)
    for (const key of this.resident.keys()) if (!this.wanted.has(key)) this.release(key)
    for (const key of this.failures.keys()) if (!this.wanted.has(key)) this.failures.delete(key)
    for (const [key, request] of this.pending) {
      if (this.wanted.get(key) !== request.level) {
        request.controller.abort()
        this.pending.delete(key)
      }
    }
    this.ready = this.ready.filter(tile => {
      if (this.wanted.get(tile.key) === tile.level) return true
      tile.photo?.close()
      return false
    })
  }

  private request(key: string, level: Detail) {
    const controller = new AbortController()
    this.pending.set(key, { controller, level })
    download(this.catalog, key, level, controller.signal).then(tile => {
      if (controller.signal.aborted) tile.photo?.close()
      else {
        this.failures.delete(key)
        this.ready.push(tile)
      }
    }).catch(error => {
      if (controller.signal.aborted) return
      console.warn('Tile unavailable', key, error)
      this.failures.set(key, performance.now() + 5000)
    }).finally(() => {
      if (this.pending.get(key)?.controller === controller) this.pending.delete(key)
    })
  }

  update(x: number, z: number, altitude: number) {
    const before = this.evicted
    if (Math.hypot(x-this.lastX,z-this.lastZ,altitude-this.altitude) > 46) this.updateTarget(x,z,altitude)
    const start = performance.now()
    const changed = this.ready.length > 0
    while (this.ready.length && performance.now() - start < 8) this.attach(this.ready.shift()!)
    for (const [key, level] of this.wanted) {
      if (this.loading >= 6) break
      if (this.resident.get(key)?.level === level || this.pending.has(key) || this.ready.some(t => t.key === key)) continue
      if ((this.failures.get(key) ?? 0) <= start) this.request(key, level)
    }
    return changed || this.evicted !== before
  }
}
