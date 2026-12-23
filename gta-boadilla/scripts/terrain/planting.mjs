import { readFileSync } from 'node:fs'
import { coastTrees } from '../../src/details.ts'
import { gardenPoint, grounds, plots } from '../../src/gardens.ts'
import { Island, tileCorner } from '../../src/map.ts'

// Pass fictional planting through the same exclusions as measured canopy peaks.
const read = path => readFileSync(new URL('../../public/' + path, import.meta.url))
const raw = read('terrain/heights.bin')
const field = new Island(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2), JSON.parse(read('geo/boundary.json')))
const coast = []
for (const key of JSON.parse(read('terrain/index.json'))) {
  const [x,z] = tileCorner(key)
  const trees = coastTrees(field, key)
  for (let i=0; i<trees.length; i+=3) {
    coast.push([x + trees[i]/10, z + trees[i+1]/10, trees[i+2]/10])
  }
}

// The main walks have a row on each side. Leave openings at intersections.
const orchard = []
for (const {col, left, top, width, height} of plots) {
  for (let i=0; i<5; i++) {
    const u = left + 2 + i*(width-4)/4
    orchard.push([...gardenPoint(u, top-1.6), 3.9])
    orchard.push([...gardenPoint(u, top+height+2), 4.7])
  }
  for (let j=1; j<=4; j++) {
    const v = top + height*j/5
    if (col === 3 || col === 7) orchard.push([...gardenPoint(left+width+1, v), 4.5])
    if (col === 4 || col === 0) orchard.push([...gardenPoint(left-1, v), 4.5])
  }
}
const {left, right, top, bottom} = grounds
const garden = [gardenPoint(left, top), gardenPoint(right, top), gardenPoint(right, bottom), gardenPoint(left, bottom)]
process.stdout.write(JSON.stringify({coast, orchard, garden}))
