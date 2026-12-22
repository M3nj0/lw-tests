import { readFileSync } from 'node:fs'
import { Island, ORIGIN, SPAN, STEP, TILE, tileAt } from '../../src/map.ts'

const ring = JSON.parse(readFileSync(new URL('../../public/geo/boundary.json', import.meta.url)))
const raw = readFileSync(process.argv[2])
const field = new Island(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), ring)
const tiles = []
for (let x = ORIGIN; x < ORIGIN + SPAN; x += TILE) {
  for (let z = ORIGIN; z < ORIGIN + SPAN; z += TILE) {
    let dry = false
    for (let i=0; i<=TILE && !dry; i+=STEP) for (let j=0; j<=TILE; j+=STEP) {
      if (field.ground(x+i,z+j) > 0) { dry = true; break }
    }
    if (dry) tiles.push(tileAt(x,z))
  }
}
process.stdout.write(JSON.stringify(tiles))
