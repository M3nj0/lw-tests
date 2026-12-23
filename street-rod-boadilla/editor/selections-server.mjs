import { link, mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const endpoint = '__editor/selections'
const maxBodyBytes = 2 * 1024 * 1024

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function normalizedName(name) {
  return name.trim().normalize('NFC').toLowerCase()
}

function getSelection(input) {
  const name = typeof input?.name === 'string' ? input.name.trim().normalize('NFC') : ''
  if (!name || name.length > 100) throw new RequestError(400, 'Enter a name of up to 100 characters.')
  if (input.kind !== 'street' || !Array.isArray(input.sections) || !input.sections.length) {
    throw new RequestError(400, 'Select at least one street section.')
  }
  const sections = input.sections.map(section => {
    const { tile, roadIndex, segmentIndex, partIndex, name, highway, widthMeters, points } = section ?? {}
    if (typeof tile !== 'string' || !/^-?\d+_-?\d+$/.test(tile)
      || ![roadIndex, segmentIndex, partIndex].every(value => Number.isInteger(value) && value >= 0)
      || (name !== null && typeof name !== 'string') || typeof highway !== 'string'
      || !Number.isFinite(widthMeters) || widthMeters < 0
      || !Array.isArray(points) || points.length !== 2
      || !points.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))) {
      throw new RequestError(400, 'Invalid street section.')
    }
    return { tile, roadIndex, segmentIndex, partIndex, name, highway, widthMeters, points }
  })
  return { version: 1, name, kind: 'street', streetNames: [...new Set(sections.map(section => section.name).filter(Boolean))], sections }
}

export async function saveStreetSelection(root, input) {
  const selection = getSelection(input)
  const key = normalizedName(selection.name)
  const slug = key.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
  const stem = `street-${slug || 'selection'}`
  const scratch = join(root, '.tmp')
  const directory = join(root, 'editor', 'selections')
  await Promise.all([mkdir(scratch, { recursive: true }), mkdir(directory, { recursive: true })])
  const temporary = await mkdtemp(join(scratch, 'selection-'))
  const source = join(temporary, 'record.json')
  try {
    await writeFile(source, JSON.stringify(selection, null, 2) + '\n')
    for (let suffix = 1; ; suffix++) {
      const filename = `${stem}${suffix === 1 ? '' : `-${suffix}`}.json`
      const target = join(directory, filename)
      try {
        await link(source, target)
        return { filename: `editor/selections/${filename}`, selection }
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        const existing = JSON.parse(await readFile(target, 'utf8'))
        if (normalizedName(existing.name) === key) throw new RequestError(409, 'A selection with this name already exists.')
      }
    }
  } finally {
    await unlink(source).catch(error => { if (error.code !== 'ENOENT') throw error })
    await rmdir(temporary)
  }
}

async function readRequest(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new RequestError(415, 'Send the selection as JSON.')
  }
  let length = 0
  const chunks = []
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > maxBodyBytes) throw new RequestError(413, 'The selection is too large to save.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'Invalid selection data.')
  }
}

export function editorSelections() {
  function install(server) {
    const base = server.config.base === './' ? '/' : server.config.base
    server.middlewares.use(`${base}${endpoint}`, async (request, response, next) => {
      if (request.method !== 'POST') return next()
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      try {
        const remote = request.socket.remoteAddress
        if (remote !== '::1' && remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1') {
          throw new RequestError(403, 'Use the local editor to save selections.')
        }
        const origin = request.headers.origin
        if (origin && URL.parse(origin)?.host !== request.headers.host) throw new RequestError(403, 'Use the local editor to save selections.')
        const saved = await saveStreetSelection(server.config.root, await readRequest(request))
        response.statusCode = 201
        response.end(JSON.stringify({ filename: saved.filename }))
      } catch (error) {
        response.statusCode = error instanceof RequestError ? error.status : 500
        if (response.statusCode === 500) server.config.logger.error(error.stack || String(error))
        response.end(JSON.stringify({ error: error instanceof RequestError ? error.message : 'The selection could not be saved.' }))
      }
    })
  }

  return { name: 'editor-selections', configureServer: install, configurePreviewServer: install }
}
