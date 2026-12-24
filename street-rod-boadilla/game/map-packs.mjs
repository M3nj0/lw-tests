import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { posix, relative, resolve, sep } from 'node:path'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createTrack } from '../src/track.ts'
import { centreline, tilesAlong } from '../src/game/walls.ts'
import { isAssetPath, manifestPayload, mapSchema, packPath, packUrlPattern, parseMapManifest } from '../src/game/map-manifest.ts'

const packSize = 32
const runtimeDirectories = ['map-details', 'trees', 'tracks', 'buildings']
const immutable = 'public, max-age=31536000, immutable'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

async function indexedPaths(root, directory, ids, extension) {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !/^-?\d+_-?\d+$/.test(id))) {
    throw new Error(`Invalid tile index for ${directory}`)
  }
  const names = new Set(ids.map(id => id + extension))
  const files = (await readdir(resolve(root, directory))).filter(name => name.endsWith(extension))
  if (names.size !== ids.length || names.size !== files.length || files.some(name => !names.has(name))) {
    throw new Error(`Tile index does not match the files in ${directory}`)
  }
  return [...names].map(name => directory + '/' + name)
}

export async function buildMapPacks(publicRoot) {
  const read = path => readFile(resolve(publicRoot, path))
  const json = async path => JSON.parse(await read(path))
  const [detail, trees, tracks, built] = await Promise.all([
    json('map-details/index.json'),
    json('trees/index.json'),
    json('tracks/index.json'),
    json('buildings/index.json'),
  ])
  const trackIds = Array.isArray(tracks.tracks) && tracks.tracks.map(track => track.id)
  if (!trackIds || !trackIds.includes(tracks.active) || trackIds.some(id => typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id))) {
    throw new Error('Invalid game track index')
  }
  // The outlines of the houses along the tracks, which make them solid.
  const near = new Set((await Promise.all(trackIds.map(async id => tilesAlong(centreline(createTrack(await json(`tracks/${id}.json`)).legs))))).flat())
  const paths = [
    'map-details/index.json', 'map-details/elevations.bin', 'map-details/lighting.json',
    'map-details/overview.webp', 'map-details/sky.webp', 'map-details/water.webp', 'map-details/tree-canopy.png',
    'map-details/corridors/nacedero.json', 'map-details/corridors/nacedero-surfaces.json', 'map-details/corridors/nacedero-blocks.json',
    ...streetBands.flatMap(([id]) => [
      `map-details/corridors/${id}-surfaces.json`, `map-details/corridors/${id}-frontage.json`,
    ]),
    'trees/index.json', 'tracks/index.json', 'buildings/index.json', ...trackIds.map(id => `tracks/${id}.json`),
    ...built.filter(id => near.has(id)).map(id => `buildings/${id}.json`),
    ...(await Promise.all([
      indexedPaths(publicRoot, 'map-details/terrain', detail.terrain, '.webp'),
      indexedPaths(publicRoot, 'map-details/objects', detail.objects, '.glb.gz'),
      indexedPaths(publicRoot, 'trees', trees, '.bin'),
    ])).flat(),
  ].sort()
  if (new Set(paths).size !== paths.length || !paths.every(isAssetPath)) throw new Error('Invalid game asset paths')
  const groups = new Map()
  for (const path of paths) {
    const directory = posix.dirname(path)
    if (!groups.has(directory)) groups.set(directory, [])
    groups.get(directory).push(path)
  }

  const packs = new Map()
  const records = []
  let totalBytes = 0
  for (const group of groups.values()) {
    for (let first = 0; first < group.length; first += packSize) {
      const batch = group.slice(first, first + packSize)
      const contents = await Promise.all(batch.map(read))
      const body = Buffer.concat(contents)
      const sha256 = hash(body)
      packs.set(sha256, body)
      records.push({ sha256, bytes: body.length, files: batch.map((path, i) => ({ path, bytes: contents[i].length })) })
      totalBytes += body.length
    }
  }
  const version = hash(manifestPayload(totalBytes, records))
  const manifest = parseMapManifest({ schema: mapSchema, version, totalBytes, packs: records })
  return { manifest, packs }
}

export function gameMapPacks(publicRoot, attributionPath) {
  const notices = new Map([
    ['map-attribution.md', attributionPath],
    ['THREE-LICENSE.txt', resolve(publicRoot, 'THREE-LICENSE.txt')],
  ])
  function routePath(url) {
    return url?.split('?', 1)[0].slice(1) ?? ''
  }

  return {
    name: 'game-map-packs',
    async generateBundle() {
      const { manifest, packs } = await buildMapPacks(publicRoot)
      for (const [hash, source] of packs) {
        this.emitFile({ type: 'asset', fileName: packPath(hash), source })
      }
      this.emitFile({ type: 'asset', fileName: 'map-manifest.json', source: JSON.stringify(manifest) })
      for (const [fileName, path] of notices) {
        this.emitFile({ type: 'asset', fileName, source: await readFile(path) })
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = routePath(request.url)
        if (path === 'map-manifest.json') response.setHeader('Cache-Control', 'no-cache')
        else if (packUrlPattern.test(path)) response.setHeader('Cache-Control', immutable)
        next()
      })
    },
    configureServer(server) {
      let snapshot
      async function currentSnapshot() {
        while (true) {
          const current = snapshot ??= buildMapPacks(publicRoot)
          try {
            const result = await current
            if (current === snapshot) return result
          } catch (error) {
            if (current === snapshot) {
              snapshot = undefined
              throw error
            }
          }
        }
      }

      server.watcher.add(runtimeDirectories.map(path => resolve(publicRoot, path)))
      server.watcher.on('all', (event, file) => {
        const directory = relative(publicRoot, file).split(sep)[0]
        if (!runtimeDirectories.includes(directory) || !['add', 'change', 'unlink'].includes(event)) return
        snapshot = undefined
        server.ws.send({ type: 'full-reload', path: '*' })
      })

      server.middlewares.use(async (request, response, next) => {
        const path = routePath(request.url)
        if (request.method !== 'GET' && request.method !== 'HEAD') return next()
        try {
          let body
          if (path === 'map-manifest.json') {
            const { manifest } = await currentSnapshot()
            body = Buffer.from(JSON.stringify(manifest))
            response.setHeader('Content-Type', 'application/json')
            response.setHeader('Cache-Control', 'no-cache')
          } else if (path.startsWith('map/')) {
            if (packUrlPattern.test(path)) body = (await currentSnapshot()).packs.get(path.slice(4, -4))
            if (!body) {
              response.statusCode = 404
              response.end()
              return
            }
            response.setHeader('Content-Type', 'application/octet-stream')
            response.setHeader('Cache-Control', immutable)
          } else if (notices.has(path)) {
            body = await readFile(notices.get(path))
            response.setHeader('Content-Type', 'text/plain; charset=utf-8')
          } else return next()

          response.setHeader('Content-Length', body.length)
          response.end(request.method === 'HEAD' ? undefined : body)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
