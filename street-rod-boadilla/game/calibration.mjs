import { link, lstat, mkdtemp, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const endpoint = '/__street-rod/calibration'
const trackId = 'track-1-v1-draft'
const maxBytes = 1024

function localAddress(address) {
  return address?.replace(/^::ffff:/i, '')
}

function allowed(request) {
  const remote = localAddress(request.socket.remoteAddress)
  const local = localAddress(request.socket.localAddress)
  if (!remote || remote !== '127.0.0.1' && remote !== '::1' && remote !== local) return false
  const site = request.headers['sec-fetch-site']
  if (site === 'same-site' || site === 'cross-site') return false
  const { host, origin } = request.headers
  if (origin === undefined && request.method === 'GET') return true
  const scheme = request.socket.encrypted ? 'https' : 'http'
  return Boolean(host) && origin === `${scheme}://${host}`
}

async function info(path) {
  try { return await lstat(path) }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function readFinish(request, expectedTrack) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') return { status: 415 }
  if (Number(request.headers['content-length']) > maxBytes) return { status: 413 }
  const chunks = []
  let length = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBytes) return { status: 413 }
    chunks.push(chunk)
  }
  let data
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { return { status: 400 } }
  const { track, splits, elapsed } = data ?? {}
  if (track !== expectedTrack || !Array.isArray(splits) || splits.length !== 4 ||
    !splits.every((time, i) => Number.isFinite(time) && time > (splits[i - 1] ?? 0)) ||
    !Number.isFinite(elapsed) || elapsed <= splits[3]) return { status: 400 }
  return { payload: { track, splits, elapsed } }
}

async function capture(folder, file, flag, payload, continuous) {
  const writing = await mkdtemp(join(folder, 'calibration-write-'))
  const draft = join(writing, 'record.json')
  try {
    await writeFile(draft, JSON.stringify(payload) + '\n', { mode: 0o600 })
    if (!(await info(flag))?.isFile()) return
    // Practice on Track 2 keeps the latest complete lap until calibration is disarmed.
    if (continuous) return await rename(draft, file)
    // Publish a complete file exclusively, even if another POST is writing at the same time.
    try { await link(draft, file) }
    catch (error) {
      if (error.code === 'EEXIST') return
      throw error
    }
    await unlink(flag).catch(error => { if (error.code !== 'ENOENT') throw error })
  } finally {
    await unlink(draft).catch(error => { if (error.code !== 'ENOENT') throw error })
    await rmdir(writing)
  }
}

export function gameCalibration(folder) {
  return {
    name: 'game-calibration',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const continuous = request.url === endpoint + '/track-2'
        if (!continuous && request.url !== endpoint) return next()
        const slot = continuous ? 'calibration-track-2' : 'calibration'
        const file = join(folder, slot + '.json'), flag = join(folder, slot + '-armed')
        response.setHeader('Cache-Control', 'no-store')
        function end(status) {
          response.statusCode = status
          response.end()
        }
        try {
          if (request.method !== 'POST' && request.method !== 'GET') {
            response.setHeader('Allow', 'GET, POST')
            return end(405)
          }
          if (!allowed(request)) return end(403)
          const armed = (continuous || !(await info(file))) && (await info(flag))?.isFile()
          if (!armed) return end(204)
          if (request.method === 'GET') {
            if ((await readFile(flag, 'utf8')).trim() === 'unlimited') response.setHeader('X-Calibration-Clock', 'unlimited')
            return end(200)
          }
          const { payload, status } = await readFinish(request, continuous ? 'track-2' : trackId)
          if (payload) await capture(folder, file, flag, payload, continuous)
          end(status ?? 204)
        } catch (error) {
          server.config.logger.error(error.stack || String(error))
          end(500)
        }
      })
    },
  }
}
