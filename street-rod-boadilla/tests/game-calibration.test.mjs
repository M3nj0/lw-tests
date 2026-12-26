import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { isFileServingAllowed, normalizePath, resolveConfig } from 'vite'
import { gameCalibration } from '../game/calibration.mjs'

const endpoint = '/__street-rod/calibration'
const track = 'track-1-v1-draft'
const first = { track, splits: [19.123456789, 30, 50.5, 65.125], elapsed: 75.987654321 }
const ownSocket = { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' }
const ownHeaders = { host: 'localhost:5174', origin: 'http://localhost:5174', 'content-type': 'application/json' }

function middleware(folder) {
  let handle
  const plugin = gameCalibration(folder)
  assert.equal(plugin.apply, 'serve')
  assert.equal(plugin.configurePreviewServer, undefined)
  plugin.configureServer({ middlewares: { use(value) { handle = value } } })
  return async ({ method = 'POST', url = endpoint, headers = ownHeaders, socket = ownSocket, data = first, chunks } = {}) => {
    const request = Object.assign(Readable.from(chunks ?? [Buffer.from(JSON.stringify(data))]), { method, url, headers, socket })
    const response = {
      statusCode: 0,
      headers: {},
      setHeader(key, value) { this.headers[key.toLowerCase()] = value },
      end(body) { this.body = body },
    }
    let passed = false
    await handle(request, response, () => { passed = true })
    return { status: response.statusCode, headers: response.headers, body: response.body, passed }
  }
}

async function setup(t) {
  const folder = await mkdtemp(join(tmpdir(), 'street-calibration-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const flag = join(folder, 'calibration-armed'), file = join(folder, 'calibration.json')
  return { folder, flag, file, arm: () => writeFile(flag, ''), call: middleware(folder) }
}

test('a same-machine GET reports when armed with no payload, Origin or cache', async t => {
  const { call, arm } = await setup(t)
  const read = () => call({ method: 'GET', headers: { host: 'localhost:5174' } })
  assert.deepEqual(await read(), { status: 204, headers: { 'cache-control': 'no-store' }, body: undefined, passed: false })
  await arm()
  assert.deepEqual(await read(), { status: 200, headers: { 'cache-control': 'no-store' }, body: undefined, passed: false })
  assert.equal((await call({ method: 'HEAD' })).status, 405)
  assert.equal((await call({ url: endpoint + '/elsewhere' })).passed, true)
})

test('only an explicitly unlimited capture lifts the clock until the first manual finish', async t => {
  const { call, flag, arm } = await setup(t)
  const check = async () => (await call({ method: 'GET' })).headers['x-calibration-clock']
  await arm()
  assert.equal(await check(), undefined)
  await writeFile(flag, 'unlimited\n')
  assert.equal(await check(), 'unlimited')
  await call()
  assert.equal(await check(), undefined)
})

test('only the first armed finish is written, with the supplied precision and no identifiers', async t => {
  const { arm, call, file, flag } = await setup(t)
  assert.equal((await call()).status, 204)
  await assert.rejects(readFile(file), { code: 'ENOENT' })
  await arm()
  assert.equal((await call({ data: { ...first, nickname: 'Private data', id: 11 } })).status, 204)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), first)
  await assert.rejects(readFile(flag), { code: 'ENOENT' })
  await arm()
  assert.equal((await call({ method: 'GET', headers: {} })).status, 204)
  assert.equal((await call({ data: { ...first, elapsed: 90 } })).status, 204)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), first)
  assert.equal(await readFile(flag, 'utf8'), '')
})

test('cross-origin POSTs and requests from other LAN machines cannot read state or save', async t => {
  const { arm, call, file } = await setup(t)
  await arm()
  const headers = { host: '192.168.1.3:5174', origin: 'http://192.168.1.3:5174', 'content-type': 'application/json' }
  const socket = { localAddress: '192.168.1.3', remoteAddress: '192.168.1.7' }
  assert.equal((await call({ headers, socket })).status, 403)
  assert.equal((await call({ method: 'GET', headers: {}, socket })).status, 403)
  for (const origin of [undefined, 'http://localhost:5173', 'https://localhost:5174', 'http://elsewhere:5174']) {
    assert.equal((await call({ headers: { ...ownHeaders, origin } })).status, 403)
  }
  assert.equal((await call({ method: 'GET', headers: { ...ownHeaders, origin: 'http://elsewhere:5174' } })).status, 403)
  await assert.rejects(readFile(file), { code: 'ENOENT' })
  assert.equal((await call({ headers, socket: { ...socket, remoteAddress: '::ffff:192.168.1.3' } })).status, 204)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), first)
})

test('invalid, nonmonotone or oversized JSON does not spend the flag', async t => {
  const { arm, call, flag, file } = await setup(t)
  await arm()
  assert.equal((await call({ headers: { ...ownHeaders, 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await call({ headers: { ...ownHeaders, 'content-length': '100000' } })).status, 413)
  assert.equal((await call({ chunks: [Buffer.alloc(5000, ' ')] })).status, 413)
  for (const invalid of [
    { ...first, track: 'another-track' },
    { ...first, splits: [10, 20, 30] },
    { ...first, splits: [10, 20, 20, 40] },
    { ...first, splits: [0, 20, 30, 40] },
    { ...first, elapsed: 60 },
    { ...first, elapsed: '75' },
  ]) assert.equal((await call({ data: invalid })).status, 400)
  for (const body of ['{', '{"track":"track-1-v1-draft","splits":[10,20,30,40],"elapsed":1e999}']) {
    assert.equal((await call({ chunks: [Buffer.from(body)] })).status, 400)
  }
  assert.equal(await readFile(flag, 'utf8'), '')
  await assert.rejects(readFile(file), { code: 'ENOENT' })
  const headers = { ...ownHeaders, 'content-type': 'Application/JSON; charset=utf-8' }
  assert.equal((await call({ headers, socket: { localAddress: '::1', remoteAddress: '::1' } })).status, 204)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), first)
})

test('the second circuit keeps its latest manual time without consuming the first flag or file', async t => {
  const { folder, call, file, arm, flag } = await setup(t)
  const url = endpoint + '/track-2'
  const secondFile = join(folder, 'calibration-track-2.json')
  const secondFlag = join(folder, 'calibration-track-2-armed')
  await arm()
  assert.equal((await call({ method: 'GET', url })).status, 204)
  await writeFile(secondFlag, 'unlimited')
  assert.equal((await call({ method: 'GET', url })).status, 200)
  assert.equal((await call({ url, data: first })).status, 400)
  const lap = { ...first, track: 'track-2' }
  for (const elapsed of [84.713, 73.782]) {
    const data = { ...lap, elapsed }
    assert.equal((await call({ url, data })).status, 204)
    assert.deepEqual(JSON.parse(await readFile(secondFile, 'utf8')), data)
  }
  assert.equal(await readFile(flag, 'utf8'), '')
  assert.equal((await call()).status, 204)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), first)
  assert.equal((await call({ method: 'GET', url })).status, 200)
  await rm(secondFlag)
  assert.equal((await call({ method: 'GET', url })).status, 204)
})

test('simultaneous POSTs publish one complete finish and leave only its record', async t => {
  const { arm, call, folder, file } = await setup(t)
  const second = { ...first, elapsed: 80 }
  await arm()
  const [a, b] = await Promise.all([call(), middleware(folder)({ data: second })])
  assert.equal(a.status, 204)
  assert.equal(b.status, 204)
  assert.ok([first.elapsed, second.elapsed].includes(JSON.parse(await readFile(file, 'utf8')).elapsed))
  assert.deepEqual(await readdir(folder), ['calibration.json'])
})

test('Vite serves neither the armed flag nor the capture or its temporary files', async () => {
  const configFile = fileURLToPath(new URL('../vite.game.config.ts', import.meta.url))
  const config = await resolveConfig({ configFile }, 'serve')
  for (const relative of ['.tmp/calibration-track-2.json', '.tmp/calibration-track-2-armed', '.tmp/calibration.json', '.tmp/calibration-armed', '.tmp/calibration-write-000/record.json']) {
    const file = normalizePath(fileURLToPath(new URL(`../${relative}`, import.meta.url)))
    assert.equal(isFileServingAllowed(config, `/@fs/${file}`), false)
  }
  const env = normalizePath(fileURLToPath(new URL('../.env.local', import.meta.url)))
  assert.equal(isFileServingAllowed(config, `/@fs/${env}`), false)
})
