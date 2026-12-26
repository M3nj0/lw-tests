import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { buildMapPacks } from '../game/map-packs.mjs'
import { createMapLoader } from '../src/game/map-assets.ts'

const base = new URL('https://game.example/play/')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function fixture(contents) {
  const data = new Map()
  const packs = contents.map((content, index) => {
    const body = Buffer.from(content)
    const sha256 = digest(body)
    data.set(new URL(`map/${sha256}.bin`, base).href, body)
    return { sha256, bytes: body.length, files: [{ path: `tiles/${index}.json`, bytes: body.length }] }
  })
  const manifest = { schema: 1, totalBytes: packs.reduce((sum, pack) => sum + pack.bytes, 0), packs }
  return { manifest: { ...manifest, version: digest(JSON.stringify(manifest)) }, data }
}

function environment(initial) {
  let current = initial
  const entries = new Map([['https://game.example/other/map/deadbeef.bin', new Blob(['other'])]])
  const requests = []
  const cache = {
    async match(url) {
      const body = entries.get(url)
      return body && new Response(body)
    },
    async put(url, response) { entries.set(url, await response.blob()) },
    async delete(input) { entries.delete(typeof input === 'string' ? input : input.url) },
    async keys() { return [...entries.keys()].map(url => new Request(url)) },
  }
  const network = {
    async fetch(input, options) {
      const url = String(input)
      options.signal.throwIfAborted()
      if (url.endsWith('map-manifest.json')) {
        assert.equal(options.cache, 'no-store')
        return Response.json(current.manifest)
      }
      requests.push(url)
      const body = current.data.get(url)
      return body ? new Response(body) : new Response(null, { status: 404 })
    },
  }
  return {
    cache, entries, requests, network,
    setFixture(next) { current = next },
    loader(overrides) {
      return createMapLoader(base, {
        fetch: (...args) => network.fetch(...args),
        openCache: async name => {
          assert.equal(name, 'srb-map-v1:/play/')
          return cache
        },
        warn: () => {},
        ...overrides,
      })
    },
  }
}

test('a fresh loader makes no warm pack requests and downloads only a changed pack', async () => {
  const first = fixture(['1', '2'])
  const updated = fixture(['1', '3'])
  assert.equal(first.manifest.totalBytes, updated.manifest.totalBytes)
  assert.notEqual(first.manifest.version, updated.manifest.version)
  const env = environment(first)
  const signal = new AbortController().signal
  const progress = []
  await env.loader().load(signal, (done, total) => progress.push([done, total]))
  assert.deepEqual(progress, [[0, 2], [1, 2], [2, 2]])
  assert.equal(env.requests.length, 2)
  env.requests.length = 0
  const warm = await env.loader().load(signal)
  assert.deepEqual(env.requests, [])
  assert.equal((await warm('tiles/1.json', signal)).headers.get('content-type'), 'application/json')
  assert.equal(await (await warm('tiles/1.json', signal)).json(), 2)
  assert.equal(await (await warm('tiles/1.json', signal)).json(), 2)
  env.setFixture(updated)
  const after = await env.loader().load(signal)
  assert.deepEqual(env.requests, [[...updated.data.keys()][1]])
  assert.equal(await (await after('tiles/1.json', signal)).json(), 3)
  assert.ok(!env.entries.has([...first.data.keys()][1]))
  assert.ok(env.entries.has('https://game.example/other/map/deadbeef.bin'))
})

test('corrupt packs are replaced and local reads survive eviction until the loader is cleared', async () => {
  const map = fixture(['11', '22'])
  const env = environment(map)
  const signal = new AbortController().signal
  await env.loader().load(signal)
  const url = [...map.data.keys()][1]
  env.entries.set(url, new Blob(['00']))
  env.requests.length = 0
  const loader = env.loader()
  const read = await loader.load(signal)
  assert.deepEqual(env.requests, [url])
  env.entries.clear()
  assert.equal(await (await read('tiles/1.json', signal)).json(), 22)
  await assert.rejects(read('unknown.json', signal), /unavailable/)
  loader.clear()
  await assert.rejects(read('tiles/1.json', signal), /unavailable/)
})

test('an invalid manifest fails before requesting any pack', async () => {
  const signal = new AbortController().signal
  for (const change of [
    manifest => { manifest.packs[0].files[0].path = '../outside.json' },
    manifest => { manifest.packs[1].files[0].path = manifest.packs[0].files[0].path },
    manifest => { manifest.packs[0].files[0].bytes += 1 },
    manifest => { manifest.totalBytes = Number.MAX_SAFE_INTEGER + 1 },
    manifest => { manifest.version = '0'.repeat(64) },
  ]) {
    const map = fixture(['11', '22'])
    change(map.manifest)
    const env = environment(map)
    await assert.rejects(env.loader().load(signal), /manifest/i)
    assert.deepEqual(env.requests, [])
  }
})

test('a failed attempt retains verified packs in memory for Retry after storage open fails', async () => {
  const map = fixture(['11', '22'])
  const env = environment(map)
  const signal = new AbortController().signal
  const bad = [...map.data.keys()][1]
  const good = [...map.data.keys()][0]
  const warnings = []
  const loader = env.loader({
    openCache: () => { throw new Error('Storage disabled') },
    warn: message => warnings.push(message),
  })
  const body = map.data.get(bad)
  map.data.delete(bad)
  let markVerified
  const verified = new Promise(resolve => { markVerified = resolve })
  const originalFetch = env.network.fetch
  env.network.fetch = async (input, options) => {
    if (String(input) === bad) await verified
    return originalFetch(input, options)
  }
  await assert.rejects(loader.load(signal, ready => { if (ready > 0) markVerified() }), /404/)
  assert.deepEqual(env.requests, [good, bad])
  map.data.set(bad, body)
  env.requests.length = 0
  const read = await loader.load(signal)
  assert.deepEqual(env.requests, [bad])
  assert.equal(warnings.length, 1)
  assert.equal(await (await read('tiles/0.json', signal)).json(), 11)
  assert.equal(await (await read('tiles/1.json', signal)).json(), 22)
})

test('quota failure keeps readable hits and disables further writes on this attempt', async () => {
  const map = fixture(['11', '22', '33', '44', '55', '66'])
  const env = environment(map)
  const signal = new AbortController().signal
  const urls = [...map.data.keys()]
  env.entries.set(urls[5], new Blob(['66']))
  let writes = 0
  let warnings = 0
  env.cache.put = async () => {
    writes++
    throw new DOMException('Over quota', 'QuotaExceededError')
  }
  const read = await env.loader({ warn: () => warnings++ }).load(signal)
  assert.deepEqual(env.requests, urls.slice(0, 5))
  assert.ok(writes > 0 && writes < 5)
  assert.equal(warnings, 1)
  assert.equal(await (await read('tiles/5.json', signal)).json(), 66)
})

test('four workers share an abort and settle before another load can start', async () => {
  const map = fixture(['11', '22', '33', '44', '55', '66'])
  const env = environment(map)
  const abort = new AbortController()
  let active = 0
  let started = 0
  let allStarted
  const workersReady = new Promise(resolve => { allStarted = resolve })
  const originalFetch = env.network.fetch
  env.network.fetch = async (input, options) => {
    if (String(input).endsWith('map-manifest.json')) return originalFetch(input, options)
    active++
    if (++started === 4) allStarted()
    try {
      await new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
      })
    } finally {
      active--
    }
  }
  const loader = env.loader()
  const loading = loader.load(abort.signal)
  await workersReady
  assert.equal(active, 4)
  abort.abort()
  await assert.rejects(loading, { name: 'AbortError' })
  assert.equal(started, 4)
  assert.equal(active, 0)
  env.network.fetch = originalFetch
  await loader.load(new AbortController().signal)
  assert.equal(env.requests.length, 6)
})

test('transient pack failure retries without double-counting ready bytes', async () => {
  const env = environment(fixture(['11']))
  const originalFetch = env.network.fetch
  const options = []
  env.network.fetch = async (input, request) => {
    if (String(input).endsWith('map-manifest.json')) return originalFetch(input, request)
    options.push(request.cache)
    return options.length === 1 ? new Response(null, { status: 503 }) : originalFetch(input, request)
  }
  const progress = []
  await env.loader().load(new AbortController().signal, (ready, total) => progress.push([ready, total]))
  assert.deepEqual(progress, [[0, 2], [2, 2]])
  assert.deepEqual(options, ['reload', 'reload'])
})

test('production packs reconstruct every indexed file, including gzipped self-contained models', async () => {
  const { manifest, packs } = await buildMapPacks('public')
  const repeat = await buildMapPacks('public')
  assert.deepEqual(repeat.manifest, manifest)
  assert.equal(manifest.packs.reduce((sum, pack) => sum + pack.bytes, 0), manifest.totalBytes)
  const paths = new Set()
  for (const pack of manifest.packs) {
    const body = packs.get(pack.sha256)
    assert.equal(digest(body), pack.sha256)
    let start = 0
    for (const { path, bytes } of pack.files) {
      assert.ok(!paths.has(path))
      paths.add(path)
      const slice = body.subarray(start, start + bytes)
      assert.deepEqual(slice, await readFile(`public/${path}`), path)
      if (path.endsWith('.glb.gz')) {
        const glb = gunzipSync(slice)
        const header = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
        assert.ok([...header.buffers, ...(header.images ?? [])].every(item => !item.uri || item.uri.startsWith('data:')), path)
      }
      start += bytes
    }
    assert.equal(start, body.length)
  }
  for (const sector of ['casco', 'paseo', 'ronda']) {
    assert.ok(paths.has(`map-details/corridors/repair-2-${sector}-surfaces.json`))
    assert.ok(paths.has(`map-details/corridors/repair-2-${sector}-frontage.json`))
  }
  assert.ok(paths.has('map-details/corridors/san-sebastian-surfaces.json'))
  assert.ok(paths.has('map-details/corridors/san-sebastian-frontage.json'))
  assert.ok(paths.has('tracks/track-2.json'))
  assert.ok(paths.has('buildings/0_-1.json'))
  assert.equal(paths.size, 1143)
  assert.ok(paths.has('buildings/1_-1.json'))
  assert.ok(paths.has('tracks/index.json'))
  assert.ok(paths.has('tracks/track-1-v1-draft.json'))
  assert.ok(![...paths].some(path => path.startsWith('geo/')))
})
