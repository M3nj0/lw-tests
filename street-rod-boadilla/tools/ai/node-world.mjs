// The world of the game, read from `public/` on disk.
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createWorld } from '../../src/game/ai/world.ts'

const root = new URL('../../public/', import.meta.url)

export const diskFiles = {
  json: async path => JSON.parse(await readFile(new URL(path, root), 'utf8')),
  async bytes(path) {
    const file = await readFile(new URL(path, root)), data = file[0] === 0x1f && file[1] === 0x8b ? gunzipSync(file) : file
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.length)
  },
}

export const loadWorld = trackId => createWorld(diskFiles, trackId)
