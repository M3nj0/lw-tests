import { readFile, writeFile } from 'node:fs/promises'

// Rebuild the selector map from the checked-in OSM geography and Catastro buildings.
// Source provenance and licenses are listed in public/README.md and game/map-attribution.md.
const publicRoot = new URL('../public/', import.meta.url)
const asset = async path => JSON.parse(await readFile(new URL(path, publicRoot), 'utf8'))
const tileSize = 400

function box(points) {
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z)
  return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) }
}

function inFrame(frame, { west, east, north, south }) {
  return east >= frame.west && west <= frame.east && south >= frame.north && north <= frame.south
}

async function tiles(directory, frame) {
  const index = await asset(`${directory}/index.json`)
  const visible = index.filter(id => {
    const [x, z] = id.split('_').map(Number)
    return inFrame(frame, { west: x * tileSize, east: (x + 1) * tileSize, north: z * tileSize, south: (z + 1) * tileSize })
  })
  return Promise.all(visible.map(id => asset(`${directory}/${id}.json`)))
}

function signedArea(points) {
  return points.reduce((area, [x, z], i) => {
    const [nextX, nextZ] = points[(i + 1) % points.length]
    return area + x * nextZ - z * nextX
  }, 0) / 2
}

// Keep metre-level detail and avoid sub-pixel vertices at the size of the card.
function path(frame, points, winding = 0) {
  if (!inFrame(frame, box(points))) return ''
  const rounded = []
  for (const [x, z] of points) {
    const point = [Math.round(x), Math.round(z)]
    const previous = rounded.at(-1)
    if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) rounded.push(point)
  }
  if (rounded.length < 2) return ''
  if (winding) {
    const area = signedArea(rounded)
    if (Math.abs(area) < 12) return ''
    if (Math.sign(area) !== winding) rounded.reverse()
  }
  const [first, ...rest] = rounded
  const deltas = rest.map(([x, z], i) => [x - rounded[i][0], z - rounded[i][1]].join(','))
  return `M${first.join(',')}l${deltas.join(' ')}${winding ? 'z' : ''}`
}

async function build(id, filename) {
  const track = await asset(`tracks/${id}.json`)
  const route = track.version === 1 ? track.points : [...Object.values(track.nodes), ...track.legs.flatMap(leg => leg.points)]
  const bounds = box(route)
  const metresPerUnit = Math.max((bounds.east - bounds.west) / 420, (bounds.south - bounds.north) / 280)
  const centreX = (bounds.east + bounds.west) / 2, centreZ = (bounds.south + bounds.north) / 2
  const halfWidth = 240 * metresPerUnit + 35, halfHeight = 170 * metresPerUnit + 35
  const frame = { west: centreX - halfWidth, east: centreX + halfWidth, north: centreZ - halfHeight, south: centreZ + halfHeight }
  const [geography, construction] = await Promise.all([tiles('geo', frame), tiles('buildings', frame)])
  const roads = geography.flatMap(tile => tile.roads ?? [])
  const areas = geography.flatMap(tile => tile.areas ?? [])
  const shapes = (list, types, winding) => list.filter(shape => types.includes(shape.t)).map(shape => path(frame, shape.p, winding)).join('')

  const output = {
    parks: shapes(areas, ['park', 'forest', 'grass', 'scrub'], 1),
    neighbourhoods: shapes(areas, ['residential', 'commercial'], 1),
    water: shapes(areas, ['water'], 1),
    buildings: construction.flat(1).flatMap(building => building.parts).map(({ rings }) =>
      rings.map((ring, index) => path(frame, ring, index === 0 ? 1 : -1)).join(''),
    ).join(''),
    rail: geography.flatMap(tile => tile.rails ?? []).map(line => path(frame, line)).join(''),
    lanes: shapes(roads, ['service', 'cycleway', 'pedestrian'], 0),
    streets: shapes(roads, ['residential', 'unclassified', 'living_street'], 0),
    avenues: shapes(roads, ['primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link'], 0),
  }
  await writeFile(new URL(`../src/game/${filename}`, import.meta.url), `${JSON.stringify(output, null, 2)}\n`)
}

await Promise.all([
  build('track-1-v1-draft', 'track-backdrop-data.json'),
  build('track-2', 'track-2-backdrop-data.json'),
])
