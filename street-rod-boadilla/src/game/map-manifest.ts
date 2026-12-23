export const mapSchema = 1
export const packPath = (hash: string) => `map/${hash}.bin`
export const packUrlPattern = /^map\/[a-f0-9]{64}\.bin$/

export type MapPack = {
  sha256: string
  bytes: number
  files: { path: string; bytes: number }[]
}

export type MapManifest = {
  schema: typeof mapSchema
  version: string
  totalBytes: number
  packs: MapPack[]
}

export function isAssetPath(path: unknown): path is string {
  return typeof path === 'string' && path.split('/').every(part =>
    /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))
}

export function manifestPayload(totalBytes: number, packs: MapPack[]) {
  return JSON.stringify({ schema: mapSchema, totalBytes, packs })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

function isByteCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export function parseMapManifest(value: unknown): MapManifest {
  const invalid = () => new Error('Invalid map manifest')
  if (!isRecord(value) || value.schema !== mapSchema || !isHash(value.version) ||
      !isByteCount(value.totalBytes) || !Array.isArray(value.packs) || !value.packs.length) throw invalid()
  const { totalBytes, version } = value
  const paths = new Set<string>()
  const hashes = new Set<string>()
  let total = 0
  const packs = value.packs.map((pack: unknown): MapPack => {
    if (!isRecord(pack) || !isHash(pack.sha256) || hashes.has(pack.sha256) ||
        !isByteCount(pack.bytes) || !Array.isArray(pack.files) || !pack.files.length) throw invalid()
    hashes.add(pack.sha256)
    total += pack.bytes
    if (total > totalBytes) throw invalid()
    let size = 0
    const files = pack.files.map((file: unknown) => {
      if (!isRecord(file) || !isAssetPath(file.path) || paths.has(file.path) || !isByteCount(file.bytes)) throw invalid()
      paths.add(file.path)
      size += file.bytes
      return { path: file.path, bytes: file.bytes }
    })
    if (size !== pack.bytes) throw invalid()
    return { sha256: pack.sha256, bytes: pack.bytes, files }
  })
  if (total !== totalBytes) throw invalid()
  return { schema: mapSchema, version, totalBytes, packs }
}
