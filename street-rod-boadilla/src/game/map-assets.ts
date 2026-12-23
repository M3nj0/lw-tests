import { manifestPayload, mapSchema, packPath, packUrlPattern, parseMapManifest, type MapPack } from './map-manifest.ts'

export type MapAssets = (path: string, signal: AbortSignal) => Promise<Response>

type LoaderOptions = {
  fetch: typeof fetch
  openCache: (name: string) => Promise<Cache>
  warn: (message: string, error?: unknown) => void
}

const mimeTypes = new Map([
  ['json', 'application/json'],
  ['webp', 'image/webp'],
  ['png', 'image/png'],
])

class PackRequestError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`Map pack request failed (${status})`)
    this.status = status
  }
}

function backoff(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function onAbort() {
      clearTimeout(timer)
      reject(signal.reason)
    }

    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function createMapLoader(base: URL, options: Partial<LoaderOptions> = {}) {
  const {
    fetch: request = (...args) => globalThis.fetch(...args),
    openCache = name => globalThis.caches.open(name),
    warn = console.warn,
  } = options
  const subtle = globalThis.crypto?.subtle
  const retained = new Map<string, Blob>()
  let warned = false

  function reportStorageFailure(error?: unknown) {
    if (warned) return
    warned = true
    warn('Persistent map storage is unavailable. The map can still load for this session.', error)
  }

  async function hash(bytes: ArrayBuffer) {
    const digest = new Uint8Array(await subtle!.digest('SHA-256', bytes))
    return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')
  }

  async function verify(response: Response, pack: MapPack) {
    if (response.status !== 200) {
      await response.body?.cancel()
      throw new PackRequestError(response.status)
    }
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength !== pack.bytes || (subtle && await hash(bytes) !== pack.sha256)) {
      throw new Error(`Map pack failed verification: ${pack.sha256}`)
    }
    return new Blob([bytes])
  }

  async function download(url: string, pack: MapPack, signal: AbortSignal) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await verify(await request(url, { signal, cache: 'reload', redirect: 'error' }), pack)
      } catch (error) {
        signal.throwIfAborted()
        const permanent = error instanceof PackRequestError && error.status < 500 &&
          ![408, 425, 429].includes(error.status)
        if (permanent || attempt === 2) throw error
      }
      await backoff(250 * 2 ** attempt, signal)
    }
  }

  async function load(signal: AbortSignal, progress: (ready: number, total: number) => void = () => {}): Promise<MapAssets> {
    signal.throwIfAborted()
    const response = await request(new URL('map-manifest.json', base), { signal, cache: 'no-store', redirect: 'error' })
    if (response.status !== 200) throw new Error(`Could not load map manifest (${response.status})`)
    const { totalBytes, packs, version } = parseMapManifest(await response.json())
    if (subtle && await hash(new TextEncoder().encode(manifestPayload(totalBytes, packs)).buffer) !== version) {
      throw new Error('Map manifest failed verification')
    }
    signal.throwIfAborted()
    progress(0, totalBytes)

    let cache: Cache | undefined
    try {
      if (subtle) cache = await openCache(`srb-map-v${mapSchema}:${base.pathname}`)
      else reportStorageFailure()
    } catch (error) {
      reportStorageFailure(error)
    }
    let canWrite = Boolean(cache)
    const urls = new Set<string>()
    const files = new Map<string, { hash: string; start: number; end: number }>()
    for (const pack of packs) {
      urls.add(new URL(packPath(pack.sha256), base).href)
      let start = 0
      for (const file of pack.files) {
        const end = start + file.bytes
        files.set(file.path, { hash: pack.sha256, start, end })
        start = end
      }
    }

    async function readCache(url: string, pack: MapPack) {
      if (!cache) return
      try {
        const hit = await cache.match(url)
        if (!hit) return
        try {
          return await verify(hit, pack)
        } catch {
          await cache.delete(url)
        }
      } catch (error) {
        canWrite = false
        reportStorageFailure(error)
      }
    }

    signal.throwIfAborted()
    const jobs = new AbortController()
    const cancelJobs = () => jobs.abort(signal.reason)
    signal.addEventListener('abort', cancelJobs, { once: true })
    let next = 0
    let ready = 0

    async function worker() {
      try {
        while (next < packs.length) {
          jobs.signal.throwIfAborted()
          const pack = packs[next++]
          const url = new URL(packPath(pack.sha256), base).href
          const hit = retained.get(pack.sha256) ?? await readCache(url, pack)
          jobs.signal.throwIfAborted()
          const blob = hit ?? await download(url, pack, jobs.signal)
          if (blob.size !== pack.bytes) throw new Error(`Invalid stored map pack length: ${pack.sha256}`)
          jobs.signal.throwIfAborted()
          retained.set(pack.sha256, blob)
          ready += pack.bytes
          progress(ready, totalBytes)
          if (!hit && cache && canWrite) {
            try {
              await cache.put(url, new Response(blob))
            } catch (error) {
              canWrite = false
              reportStorageFailure(error)
            }
          }
        }
      } catch (error) {
        jobs.abort(error)
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(4, packs.length) }, worker))
      jobs.signal.throwIfAborted()
    } finally {
      signal.removeEventListener('abort', cancelJobs)
    }

    if (cache && canWrite) {
      try {
        for (const key of await cache.keys()) {
          signal.throwIfAborted()
          if (key.url.startsWith(base.href) && packUrlPattern.test(key.url.slice(base.href.length)) && !urls.has(key.url)) {
            await cache.delete(key)
          }
        }
      } catch (error) {
        signal.throwIfAborted()
        reportStorageFailure(error)
      }
    }
    signal.throwIfAborted()
    for (const hash of retained.keys()) {
      if (!urls.has(new URL(packPath(hash), base).href)) retained.delete(hash)
    }

    return async (path, readSignal) => {
      readSignal.throwIfAborted()
      const file = files.get(path)
      const pack = file && retained.get(file.hash)
      if (!file || !pack) throw new Error(`Map asset is unavailable: ${path}`)
      const type = mimeTypes.get(path.split('.').at(-1) ?? '') ?? 'application/octet-stream'
      return new Response(pack.slice(file.start, file.end, type))
    }
  }

  return { load, clear: () => retained.clear() }
}
