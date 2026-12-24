import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { streetBands } from '../src/editor/corridor-catalog.ts'
import { createCorridorFrontage, removeSourceBuildings } from '../src/editor/corridor-frontage.ts'
import * as THREE from 'three'
import { removeOverlappingRoadFurniture } from '../src/editor/corridor-furniture.ts'
import { createStreetDetails } from '../src/editor/corridor-mesh.ts'
import { bridgeCoordinates, correctedRoadElevation } from '../src/editor/corridor-profile.ts'
import { corridorSurfaceAt, remainingKerbSpans, remainingRoadPaint } from '../src/editor/corridor-surfaces.ts'
import { createTerrain } from '../src/editor/terrain.ts'

const survey = JSON.parse(readFileSync('public/map-details/corridors/nacedero.json', 'utf8'))
const traced = JSON.parse(readFileSync('public/map-details/corridors/nacedero-surfaces.json', 'utf8'))
const { bridge } = survey

test('the mapped Avenida de España bridge carries the road above the channel', () => {
  assert.equal(bridge.osmWay, 259997602)
  const frame = bridgeCoordinates(bridge)
  const ground = () => 98.4
  const surface = correctedRoadElevation(ground, bridge)
  assert.ok(frame.length > 9 && frame.length < 10)
  assert.ok(surface(...frame.point(frame.length / 2)) > ground() + 2)
  assert.equal(surface(...frame.point(frame.length / 2, bridge.width)), ground())
  assert.equal(surface(...frame.point(-bridge.approach - 1)), ground())
  assert.equal(surface(...frame.point(frame.length + bridge.approach + 1)), ground())
})

test('the source corridor covers the three recorded roads and connects through the roundabout', () => {
  const names = new Set(survey.roads.flat().map(vertex => vertex.street))
  assert.ok(names.has('Avenida de España'))
  assert.ok(names.has('Avenida de Adolfo Suárez'))
  assert.ok(names.has('Calle de los Mártires'))
  const ring = survey.roundabout.ring
  assert.deepEqual(ring[0], ring.at(-1))
  assert.deepEqual(survey.roads[0].at(-1).point, ring[0])
  assert.ok(ring.some(point => JSON.stringify(point) === JSON.stringify(survey.roads[1][0].point)))
})

test('street surface replacement distinguishes pavement, islands and unedited ground', () => {
  const surfaces = {
    asphalt: [[[0, 0], [20, 0], [20, 20], [0, 20]]],
    asphaltHoles: [[[7, 7], [13, 7], [13, 13], [7, 13]]],
    paving: [[[20, 0], [22, 0], [22, 20], [20, 20]]],
    islands: [[[8, 8], [12, 8], [12, 12], [8, 12]]],
    paint: [],
  }
  assert.equal(corridorSurfaceAt(surfaces, 2, 2), 'asphalt')
  assert.equal(corridorSurfaceAt(surfaces, 7.5, 7.5), undefined)
  assert.equal(corridorSurfaceAt(surfaces, 9, 9), 'island')
  assert.equal(corridorSurfaceAt(surfaces, 21, 2), 'paving')
  assert.equal(corridorSurfaceAt(surfaces, 25, 2), undefined)
})

test('the traced road covers the full saved corridor and keeps the three lights inside the island', () => {
  for (const run of [...survey.roads.map(road => road.map(vertex => vertex.point)), survey.roundabout.ring]) {
    for (let i = 1; i < run.length; i++) {
      const [x, z] = run[i - 1]
      const [endX, endZ] = run[i]
      for (const t of [.2, .5, .8]) {
        assert.equal(corridorSurfaceAt(traced, x + (endX - x) * t, z + (endZ - z) * t), 'asphalt')
      }
    }
  }
  assert.equal(traced.islandLights.length, 3)
  for (const light of traced.islandLights) assert.equal(corridorSurfaceAt(traced, ...light), 'island')
})

test('a pole and its projecting lamp head are removed together from the replaced carriageway', () => {
  const model = new THREE.Group()
  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshStandardMaterial()
  const furniture = new THREE.InstancedMesh(geometry, material, 4)
  const fixtures = [[6.2, 0x40474a], [5.87, 0x343d3a], [3, 0x40474a], [14, 0x777777]]
  for (const [index, [x, tint]] of fixtures.entries()) {
    furniture.setMatrixAt(index, new THREE.Matrix4().makeTranslation(x, 0, 3))
    furniture.setColorAt(index, new THREE.Color(tint))
  }
  model.add(furniture)
  const surfaces = { asphalt: [[[6, 0], [9, 0], [9, 10], [6, 10]]], paving: [], islands: [], paint: [] }
  const clearing = { asphalt: [], paving: [], islands: [], paint: [], furnitureClear: [[[13, 2], [15, 2], [15, 4], [13, 4]]] }
  removeOverlappingRoadFurniture(model, surfaces, [100, 100], [clearing])
  assert.equal(furniture.count, 1)
  const remaining = new THREE.Matrix4()
  furniture.getMatrixAt(0, remaining)
  assert.equal(remaining.elements[12], 3)
  geometry.dispose()
  material.dispose()
})

test('both lanes stay clear at the Adolfo Suárez approach', () => {
  for (const side of [-1, 1]) {
    assert.equal(corridorSurfaceAt(traced, 694 + side * 3, -206 + side * 2.1), 'asphalt')
  }
})

test('all painted corners land on asphalt, including both roundabout exits', () => {
  for (const polygon of traced.paint) {
    for (const point of polygon) assert.equal(corridorSurfaceAt(traced, ...point), 'asphalt', String(point))
  }
  for (const point of [[741.2, -249.98], [690, -273.6]]) {
    assert.equal(corridorSurfaceAt(traced, ...point), 'asphalt')
  }
})

test('a paint ribbon follows both triangles of a sloped terrain cell', () => {
  const ground = (x, z) => Math.min(x + z, 10) + Math.max(x + z - 10, 0) * .2
  const surfaces = { asphalt: [], paving: [], islands: [], paint: [[[1, 3], [9, 3], [9, 3.2], [1, 3.2]]] }
  const detail = createStreetDetails('Test street', surfaces, ground)
  const paint = detail.children[0]
  const position = paint.geometry.getAttribute('position')
  for (let i = 0; i < position.count; i += 3) {
    const midpoint = read => (read.call(position, i) + read.call(position, i + 1) + read.call(position, i + 2)) / 3
    assert.ok(Math.abs(midpoint(position.getY) - ground(midpoint(position.getX), midpoint(position.getZ)) - .012) < 1e-5)
  }
  paint.geometry.dispose()
  paint.material.dispose()
})

test('block carriageways and green paving use distinct finishes and support blue parking paint', () => {
  const surfaces = {
    asphalt: [], paving: [], islands: [], paint: [],
    blockPaving: [[[0, 0], [8, 0], [8, 10], [0, 10]]],
    greenPaving: [[[8, 0], [10, 0], [10, 10], [8, 10]]],
    bluePaint: [[[5, 1], [6, 1], [6, 1.15], [5, 1.15]]],
  }
  assert.equal(corridorSurfaceAt(surfaces, 4, 5), 'asphalt')
  assert.equal(corridorSurfaceAt(surfaces, 9, 5), 'paving')
  const details = createStreetDetails('Test parking', surfaces, () => 10)
  const blue = details.children.find(child => child instanceof THREE.Mesh && child.material.color.getHex() === 0x4a81b3)
  assert.ok(blue?.geometry.getAttribute('position').count > 0)
  for (const child of details.children) {
    if (!(child instanceof THREE.Mesh)) continue
    child.geometry.dispose()
    child.material.dispose()
  }
})

test('a later kerb opening only removes the overlapping span', () => {
  const gap = [[[2, -1], [4, -1], [4, 1], [2, 1]]]
  assert.deepEqual(remainingKerbSpans([0, 0], [10, 0], gap), [[[0, 0], [2, 0]], [[4, 0], [10, 0]]])
  assert.deepEqual(remainingKerbSpans([0, 2], [10, 2], gap), [[[0, 2], [10, 2]]])
})

test('a later paint clearing removes whole obsolete stripes and retains adjacent markings', () => {
  const obsolete = [[1, 0], [3, 0], [3, 0.1], [1, 0.1]]
  const adjacent = [[3, 0], [5, 0], [5, 0.1], [3, 0.1]]
  const clearing = [[[0, -1], [3.1, -1], [3.1, 1], [0, 1]]]
  assert.deepEqual(remainingRoadPaint([obsolete, adjacent], clearing), [adjacent])
})

test('a frontage can use a graphite roof alongside the default roof finish', () => {
  const styles = [
    { tile: '0_0', id: 'brick', color: '#b89270', trim: '#d8d1c1', style: 'residential' },
    { tile: '0_0', id: 'graphite', color: '#a7a5a0', trim: '#d8d1c1', style: 'residential', roofColor: '#424a50' },
  ]
  const tiles = { '0_0': { buildings: [
    { id: 'brick', parts: [{ floors: 2, rings: [[[0, 0], [5, 0], [5, 8], [0, 8]]] }] },
    { id: 'graphite', parts: [{ floors: 2, rings: [[[9, 0], [14, 0], [14, 8], [9, 8]]] }] },
  ] } }
  const group = createCorridorFrontage('Test blocks', styles, tiles, () => 10)
  const roofs = group.children.filter(child => !child.isInstancedMesh)
  assert.deepEqual(roofs.map(roof => roof.material.color.getHex()), [0xb15b3e, 0x424a50])
  for (const child of group.children) {
    child.geometry.dispose()
    child.material.dispose()
  }
})

test('all corridor building replacements use complete blocks and compatible glTF ranges', () => {
  const nacedero = JSON.parse(readFileSync('public/map-details/corridors/nacedero-blocks.json', 'utf8'))
  const catalog = JSON.parse(readFileSync('public/map-details/index.json', 'utf8'))
  const frontages = streetBands.map(([name]) =>
    JSON.parse(readFileSync(`public/map-details/corridors/${name}-frontage.json`, 'utf8')))
  assert.equal(frontages[0].sourceSelection, 'limpiar-2')
  const corridors = [{ tiles: nacedero, fronts: survey.fronts }, ...frontages]
  const allIds = corridors.flatMap(({ fronts }) => fronts.map(building => building.id))
  assert.equal(new Set(allIds).size, allIds.length)
  for (const { tiles, fronts } of corridors) {
    assert.deepEqual(Object.values(tiles).flatMap(tile => tile.buildings.map(b => b.id)).sort(),
      fronts.map(b => b.id).sort())
  }
  for (const id of new Set(corridors.flatMap(({ tiles }) => Object.keys(tiles)))) {
    assert.ok(catalog.objects.includes(id), id)
    const replacements = corridors.map(({ tiles }) => tiles[id]).filter(Boolean)
    const data = gunzipSync(readFileSync(`public/map-details/objects/${id}.glb.gz`))
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString())
    const node = gltf.nodes.find(n => n.name === 'Buildings')
    const batches = new THREE.Group()
    batches.name = node.name
    for (const primitive of gltf.meshes[node.mesh].primitives) {
      const geometry = new THREE.BufferGeometry()
      geometry.setIndex(Array.from({ length: gltf.accessors[primitive.indices].count }, (_, i) => i))
      batches.add(new THREE.Mesh(geometry))
    }
    const original = batches.children[0].geometry.index
    const invalid = structuredClone(replacements[0])
    invalid.remove.at(-1).ranges.push([0, 1])
    assert.throws(() => removeSourceBuildings(batches, ...replacements, invalid), /triangle range/)
    assert.throws(() => removeSourceBuildings(batches, replacements[0], replacements[0]), /Overlapping/)
    assert.equal(batches.children[0].geometry.index, original)
    removeSourceBuildings(batches, ...replacements)
    for (const [i, batch] of batches.children.entries()) {
      const { count } = replacements[0].remove[i]
      const ranges = replacements.flatMap(tile => tile.remove[i].ranges)
      const remaining = count - ranges.reduce((n, [first, end]) => n + end - first, 0)
      assert.equal(batch.visible ? batch.geometry.index.count : 0, remaining)
      batch.geometry.dispose()
      batch.material.dispose()
    }
  }
})

test('terrain samples only the ordered corridor atlases that meet its tile', () => {
  const overview = new THREE.Texture()
  const layers = [
    { texture: new THREE.Texture(), bounds: new THREE.Vector4(0, -400, 390, 600) },
    { texture: new THREE.Texture(), bounds: new THREE.Vector4(200, 0, 400, 200) },
    { texture: new THREE.Texture(), bounds: new THREE.Vector4(410, 0, 300, 200) },
  ]
  const terrain = createTerrain(new ArrayBuffer(1121 ** 2 * 2), ['-2_0', '0_0', '1_0'], overview, undefined, layers)
  const sample = material => {
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }
    material.onBeforeCompile(shader)
    const atlases = Object.entries(shader.uniforms).filter(([name]) => name.startsWith('streetMap')).map(([, uniform]) => uniform.value)
    return atlases
  }
  const meshes = terrain.group.children
  assert.deepEqual(sample(meshes[0].material), [])
  assert.deepEqual(sample(meshes[1].material), [layers[0].texture, layers[1].texture])
  assert.deepEqual(sample(meshes[2].material), [layers[1].texture, layers[2].texture])
  const original = meshes[2].material
  terrain.addDetail('1_0', new THREE.Texture())
  assert.deepEqual(sample(meshes[2].material), [layers[1].texture, layers[2].texture])
  terrain.removeDetail('1_0')
  assert.equal(meshes[2].material, original)
  terrain.dispose()
})

test('repair-2 covers every saved section and keeps the selected pedestrian refuge paved', () => {
  const { sections } = JSON.parse(readFileSync('editor/selections/street-repair-2.json', 'utf8'))
  const bands = streetBands.filter(([id]) => id.startsWith('repair-2-')).map(([id]) =>
    JSON.parse(readFileSync(`public/map-details/corridors/${id}-surfaces.json`, 'utf8')))
  assert.equal(sections.length, 101)
  let refugeSamples = 0
  for (const [sectionIndex, section] of sections.entries()) {
    for (const [index, [x, z]] of section.points.slice(0, -1).entries()) {
      const [endX, endZ] = section.points[index + 1]
      for (const t of [.1, .3, .5, .7, .9]) {
        const px = x + (endX - x) * t
        const pz = z + (endZ - z) * t
        const surface = bands.reduce((prior, band) => corridorSurfaceAt(band, px, pz) ?? prior, undefined)
        if (sectionIndex === 34 && surface === 'paving') {
          refugeSamples++
          continue
        }
        assert.equal(surface, 'asphalt', `${section.name} section ${sectionIndex} at ${px}, ${pz}`)
      }
    }
  }
  assert.ok(refugeSamples > 0)
  for (const band of bands) {
    for (const polygon of [...band.paint, ...band.bluePaint]) {
      const [x, z] = polygon.reduce(([sx, sz], [px, pz]) => [sx + px / polygon.length, sz + pz / polygon.length], [0, 0])
      assert.ok(['asphalt', 'paving'].includes(corridorSurfaceAt(band, x, z)), `Unsupported marking at ${x}, ${z}`)
    }
  }
})

test('the M-513 joins the flag exit and palace approach with two usable lanes', () => {
  const [martires, pozuelo, palace] = ['martires', 'pozuelo', 'palace'].map(name =>
    JSON.parse(readFileSync(`public/map-details/corridors/${name}-surfaces.json`, 'utf8')))
  const route = JSON.parse(readFileSync('public/tracks/track-1-v1-draft.json', 'utf8')).legs.at(-1).points
  const start = route.findIndex(([x]) => x === 262.02)
  const end = route.findIndex(([x]) => x === 844.84)
  for (let i = start; i <= end; i++) {
    const [x, z] = route[i]
    const [nextX, nextZ] = route[i + 1]
    const length = Math.hypot(nextX - x, nextZ - z)
    for (let step = .13; step < 1; step += 2 / length) {
      for (const offset of [-2.4, 0, 2.4]) {
        const px = x + (nextX - x) * step - offset * (nextZ - z) / length
        const pz = z + (nextZ - z) * step + offset * (nextX - x) / length
        const finish = corridorSurfaceAt(palace, px, pz) ?? corridorSurfaceAt(pozuelo, px, pz) ?? corridorSurfaceAt(martires, px, pz)
        assert.equal(finish, 'asphalt', `${px}, ${pz}`)
      }
    }
  }
  for (const polygon of pozuelo.paint) {
    for (const point of polygon) assert.equal(corridorSurfaceAt(pozuelo, ...point), 'asphalt', String(point))
  }
  for (const { point } of JSON.parse(readFileSync('public/map-details/corridors/pozuelo-frontage.json', 'utf8')).trees) {
    assert.ok(!['asphalt', 'shoulder'].includes(corridorSurfaceAt(pozuelo, ...point)), String(point))
  }
})

test('the second driving corridor retains two usable lanes and paints only on asphalt', () => {
  const saved = JSON.parse(readFileSync('editor/selections/street-limpiar-2.json', 'utf8'))
  const surfaces = JSON.parse(readFileSync('public/map-details/corridors/martires-surfaces.json', 'utf8'))
  assert.equal(saved.sections.length, 44)
  for (const { points: [[x, z], [endX, endZ]] } of saved.sections) {
    const length = Math.hypot(endX - x, endZ - z)
    for (const t of [.2, .5, .8]) {
      for (const offset of [-3.1, 0, 3.1]) {
        const sample = [x + (endX - x) * t - offset * (endZ - z) / length,
          z + (endZ - z) * t + offset * (endX - x) / length]
        assert.equal(corridorSurfaceAt(surfaces, ...sample), 'asphalt', String(sample))
      }
    }
  }
  assert.ok(corridorSurfaceAt(traced, 678, -293) === 'asphalt')
  assert.ok(corridorSurfaceAt(surfaces, 678, -293) === 'asphalt')
  assert.ok(surfaces.paint.length > 100)
  for (const polygon of surfaces.paint) {
    for (const point of polygon) assert.equal(corridorSurfaceAt(surfaces, ...point), 'asphalt', String(point))
  }
  assert.equal(corridorSurfaceAt(surfaces, ...surfaces.flagRoundabout.pole), 'island')
  for (const point of [[234, -732], [261, -744], [270, -764], [242, -800]]) {
    assert.equal(corridorSurfaceAt(surfaces, ...point), 'asphalt', String(point))
  }
  for (const { point } of surfaces.signs) assert.notEqual(corridorSurfaceAt(surfaces, ...point), 'asphalt', String(point))
})

test('the flag roundabout cloth waves while its pole edge stays anchored', () => {
  const { flagRoundabout } = JSON.parse(readFileSync('public/map-details/corridors/martires-surfaces.json', 'utf8'))
  const animations = []
  const detail = createStreetDetails('Flag roundabout', { paint: [], flagRoundabout }, () => 100, animations)
  assert.equal(animations.length, 1)
  const flag = detail.getObjectByName('Spanish flag cloth')
  assert.deepEqual(flag.position.toArray(), [flagRoundabout.pole[0], 100.16, flagRoundabout.pole[1]])
  const vertices = flag.geometry.getAttribute('position')
  const original = vertices.array.slice()
  animations[0](.2)
  const firstWave = vertices.array.slice()
  animations[0](.8)
  let visibleMotion = 0
  for (let i = 0; i < original.length; i += 3) {
    if (original[i] < .071) assert.deepEqual(vertices.array.slice(i, i + 3), original.slice(i, i + 3))
    if (original[i] > 4.5) visibleMotion = Math.max(visibleMotion, Math.abs(vertices.array[i + 2] - firstWave[i + 2]))
  }
  assert.ok(visibleMotion > .3)
})
