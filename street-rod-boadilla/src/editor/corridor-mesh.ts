import * as THREE from 'three'
import { createJunctionFixtures, createRoundaboutFurniture, type Bollard, type Fixture, type FixtureAnimation } from './corridor-furniture.ts'
import { bridgeCoordinates, correctedRoadElevation, kerbSize, type Barrier, type Drawn, type CorridorSurvey, type Elevation, type Kerb, type RoadVertex } from './corridor-profile.ts'
import { applyCorridorSurfaceLayers, remainingKerbSpans, type CorridorSurfaceLayer, type CorridorSurfaces } from './corridor-surfaces.ts'
import { createPavementMaterial } from './pavement.ts'
import type { Point } from './roads.ts'
import { terrainSpacing } from './terrain.ts'

type Vertex = [number, number, number]
type Station = { point: Point; side: Point; width: number }
type Surface = { positions: number[]; uv: number[] }

class CorridorMeshes {
  private readonly surfaces = new Map<THREE.Material, Surface>()
  private readonly tracked: [THREE.Material, Drawn][] = []

  // Draw something and remember where it is.
  track(materials: readonly THREE.Material[], draw: () => void) {
    const at = (material: THREE.Material) => (this.surfaces.get(material)?.positions.length ?? 0) / 3
    const before = materials.map(at)
    draw()
    return materials.map((material, i) => {
      const drawn: Drawn = { start: before[i], count: at(material) - before[i] }
      this.tracked.push([material, drawn])
      return drawn
    })
  }

  quad(material: THREE.Material, a: Vertex, b: Vertex, c: Vertex, d: Vertex, vertical = false) {
    let surface = this.surfaces.get(material)
    if (!surface) {
      surface = { positions: [], uv: [] }
      this.surfaces.set(material, surface)
    }
    for (const [x, y, z] of [a, b, c, a, c, d]) {
      surface.positions.push(x, y, z)
      surface.uv.push(vertical ? (x + z) / 2.8 : x / 5, vertical ? y / 1.4 : z / 5)
    }
  }

  attach(group: THREE.Group, shadowCasters: Set<THREE.Material>) {
    const meshes = new Map<THREE.Material, THREE.Mesh>()
    for (const [material, surface] of this.surfaces) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(surface.uv, 2))
      geometry.computeVertexNormals()
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = shadowCasters.has(material)
      mesh.receiveShadow = true
      group.add(mesh)
      meshes.set(material, mesh)
    }
    for (const [material, drawn] of this.tracked) drawn.mesh = meshes.get(material)
    return meshes
  }
}

function lit(color: number, map?: THREE.Texture) {
  return new THREE.MeshLambertMaterial({ color, map: map ?? null, side: THREE.DoubleSide })
}

function brickTexture() {
  const drawing = document.createElement('canvas')
  drawing.width = 224
  drawing.height = 112
  const context = drawing.getContext('2d')!
  context.fillStyle = '#937c68'
  context.fillRect(0, 0, 224, 112)
  const colors = ['#b88065', '#aa7055', '#be886e', '#a16b54', '#b57a60']
  for (let row = 0; row < 8; row++) {
    for (let brick = -1; brick < 8; brick++) {
      const x = brick * 28 + row % 2 * 14
      context.fillStyle = colors[(brick + row * 3 + 6) % colors.length]
      context.fillRect(x + 1, row * 14 + 1, 26, 12)
      context.fillStyle = 'rgb(246 209 174 / 16%)'
      context.fillRect(x + 2, row * 14 + 2, 24, 2)
    }
  }
  const texture = new THREE.CanvasTexture(drawing)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}

function stations(run: RoadVertex[]) {
  const result: Station[] = []
  const closed = run[0].point[0] === run.at(-1)!.point[0] && run[0].point[1] === run.at(-1)!.point[1]
  const sides: Point[] = run.map((vertex, index) => {
    const previous = run[index - 1] ?? (closed ? run[run.length - 2] : vertex)
    const next = run[index + 1] ?? (closed ? run[1] : vertex)
    const dx = next.point[0] - previous.point[0]
    const dz = next.point[1] - previous.point[1]
    const length = Math.hypot(dx, dz) || 1
    return [-dz / length, dx / length]
  })
  for (let index = 0; index < run.length - 1; index++) {
    const a = run[index]
    const b = run[index + 1]
    const dx = b.point[0] - a.point[0]
    const dz = b.point[1] - a.point[1]
    const count = Math.ceil(Math.hypot(dx, dz) / 2.1)
    for (let step = 0; step < count; step++) {
      const t = step / count
      const sx = THREE.MathUtils.lerp(sides[index][0], sides[index + 1][0], t)
      const sz = THREE.MathUtils.lerp(sides[index][1], sides[index + 1][1], t)
      const scale = 1 / (Math.hypot(sx, sz) || 1)
      result.push({
        point: [a.point[0] + dx * t, a.point[1] + dz * t], side: [sx * scale, sz * scale],
        width: THREE.MathUtils.lerp(a.width, b.width, t),
      })
    }
  }
  result.push({ point: run.at(-1)!.point, side: sides.at(-1)!, width: run.at(-1)!.width })
  return result
}

function offset(station: Station, metres: number): Point {
  return [station.point[0] + station.side[0] * metres, station.point[1] + station.side[1] * metres]
}

function elevated(point: Point, height: Elevation, lift: number): Vertex {
  return [point[0], height(...point) + lift, point[1]]
}

function ribbonPair(batch: CorridorMeshes, material: THREE.Material, a: Station, b: Station, from: (station: Station) => number, to: (station: Station) => number, elevation: Elevation, lift: number) {
  batch.quad(material,
    elevated(offset(a, from(a)), elevation, lift), elevated(offset(a, to(a)), elevation, lift),
    elevated(offset(b, to(b)), elevation, lift), elevated(offset(b, from(b)), elevation, lift),
  )
}

function stripe(batch: CorridorMeshes, material: THREE.Material, a: Point, b: Point, width: number, elevation: Elevation, lift: number) {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  if (!length) return
  const side: Point = [-dz / length, dx / length]
  ribbonPair(batch, material, { point: a, side, width }, { point: b, side, width }, () => -width / 2, () => width / 2, elevation, lift)
}

function segments(points: Point[]) {
  return points.slice(1).map((point, index) => [points[index], point] as const)
}

function wall(batch: CorridorMeshes, material: THREE.Material, a: Point, b: Point, width: number, elevation: Elevation, rise: number) {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  if (!length) return
  const side: Point = [-dz / length, dx / length]
  const corners: Point[] = [
    offset({ point: a, side, width }, -width / 2), offset({ point: a, side, width }, width / 2),
    offset({ point: b, side, width }, width / 2), offset({ point: b, side, width }, -width / 2),
  ]
  const base = corners.map(point => elevated(point, elevation, -.08))
  const top = corners.map(point => elevated(point, elevation, rise))
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4
    batch.quad(material, base[i], base[next], top[next], top[i], true)
  }
  batch.quad(material, top[0], top[1], top[2], top[3])
}

// A straight wall in short lengths that look like one, so that each can break off. `draw` gets the ends and heights that follow a straight line.
function blocksOf(batch: CorridorMeshes, materials: readonly THREE.Material[], a: Point, b: Point, step: number, elevation: Elevation, draw: (from: Point, to: Point, elevation: Elevation, i: number) => void) {
  const dx = b[0] - a[0], dz = b[1] - a[1], long = Math.hypot(dx, dz), count = Math.max(1, Math.round(long / step))
  const low = elevation(...a), high = elevation(...b), slope: Elevation = (x, z) => low + (high - low) * ((x - a[0]) * dx + (z - a[1]) * dz) / (long * long || 1)
  const point = (i: number): Point => [a[0] + dx * i / count, a[1] + dz * i / count]
  return Array.from({ length: count }, (_, i) => batch.track(materials, () => draw(point(i), point(i + 1), slope, i)))
}

function addKerb(batch: CorridorMeshes, material: THREE.Material, a: Point, b: Point, ground: Elevation, kerbs?: Kerb[]) {
  kerbs?.push([a, b])
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)
  const point = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  for (let i = 0; i < steps; i++) wall(batch, material, point(i / steps), point((i + 1) / steps), kerbSize.width, ground, kerbSize.height)
}

function clipPaint(polygon: Point[], distance: (point: Point) => number) {
  if (!polygon.length) return polygon
  const clipped: Point[] = []
  let a = polygon.at(-1)!
  let from = distance(a)
  for (const b of polygon) {
    const to = distance(b)
    if ((from < 0 && to > 0) || (from > 0 && to < 0)) {
      const t = from / (from - to)
      clipped.push([THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)])
    }
    if (to >= 0) clipped.push(b)
    a = b
    from = to
  }
  return clipped
}

function roadMarkings(polygons: Point[][], ground: Elevation, color = 0xeee9da) {
  // Clip before lifting so paint follows the height field through cell edges and diagonals.
  const positions: number[] = []
  const step = terrainSpacing
  for (const polygon of polygons) {
    const contour = polygon.map(point => new THREE.Vector2(...point))
    for (const triangle of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const points = triangle.reverse().map(i => polygon[i])
      const xs = points.map(([x]) => x)
      const zs = points.map(([, z]) => z)
      for (let x = Math.floor(Math.min(...xs) / step) * step; x < Math.max(...xs); x += step) {
        const left = clipPaint(points, ([px]) => px - x)
        const column = clipPaint(left, ([px]) => x + step - px)
        for (let z = Math.floor(Math.min(...zs) / step) * step; z < Math.max(...zs); z += step) {
          const top = clipPaint(column, ([, pz]) => pz - z)
          const cell = clipPaint(top, ([, pz]) => z + step - pz)
          const diagonal = x + z + step
          for (const side of [-1, 1]) {
            const [a, ...rim] = clipPaint(cell, ([px, pz]) => side * (px + pz - diagonal))
            for (const [b, c] of segments(rim)) {
              if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) < 1e-8) continue
              positions.push(...elevated(a, ground, .012), ...elevated(b, ground, .012), ...elevated(c, ground, .012))
            }
          }
        }
      }
    }
  }
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  lines.computeVertexNormals()
  const paint = lit(color)
  paint.polygonOffset = true
  paint.polygonOffsetFactor = -1
  paint.polygonOffsetUnits = -1
  const markings = new THREE.Mesh(lines, paint)
  markings.receiveShadow = true
  return markings
}

export function createStreetDetails(name: string, surfaces: CorridorSurfaces, ground: Elevation, animations?: FixtureAnimation[], bollards?: Omit<Bollard, 'corridor'>[], kerbs?: Kerb[], barriers?: Barrier[], fixtures?: Fixture[]) {
  const group = new THREE.Group()
  group.name = name + ' street details'
  group.add(roadMarkings(surfaces.paint, ground), createJunctionFixtures(surfaces, ground, animations, bollards, fixtures))
  if (surfaces.bluePaint?.length) group.add(roadMarkings(surfaces.bluePaint, ground, 0x4a81b3))
  const batch = new CorridorMeshes()
  const kerb = lit(0xb9aa94)
  const border = lit(0xa19277)
  const foliage = [0x5d7342, 0x667845, 0x71834d].map(color => lit(color))
  for (const kerbRun of surfaces.kerbs ?? []) {
    for (const [a, b] of segments(kerbRun)) addKerb(batch, kerb, a, b, ground, kerbs)
  }
  if (surfaces.brickWalls?.length) {
    const brick = lit(0xc78665, brickTexture())
    for (const run of surfaces.brickWalls) {
      for (const [a, b] of segments(run)) {
        const blocks = blocksOf(batch, [brick], a, b, 1.1, ground, (from, to, slope) => wall(batch, brick, from, to, .26, slope, .45))
        barriers?.push({ kind: 'parapet', from: a, to: b, width: .26, height: .45, blocks })
      }
    }
  }
  const roundabout = surfaces.flagRoundabout?.kerb
  if (roundabout) {
    const pale = lit(0xd0ccbb)
    const dark = lit(0x515354)
    for (const [a, b] of segments([...roundabout, roundabout[0]])) {
      const center: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      addKerb(batch, pale, a, center, ground, kerbs)
      addKerb(batch, dark, center, b, ground, kerbs)
    }
  }
  for (const [run, hedge] of (surfaces.hedges ?? []).entries()) {
    for (const [a, b] of segments(hedge)) {
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .65)
      const point = (t: number): Point => [THREE.MathUtils.lerp(a[0], b[0], t), THREE.MathUtils.lerp(a[1], b[1], t)]
      const base = (x: number, z: number) => ground(x, z) + .17
      const blocks: Drawn[][] = []
      for (let i = 0; i < count; i++) {
        const start = point(i / count)
        const end = point((i + 1) / count)
        wall(batch, border, start, end, .59, ground, .19)
        const leaves = foliage[(i + run) % foliage.length]
        blocks.push(batch.track([leaves], () => wall(batch, leaves, start, end, .48 + .04 * Math.sin(i * 2.4), base,
          .42 + .075 * Math.sin(i * 1.4 + run))))
      }
      if (count) barriers?.push({ kind: 'hedge', from: a, to: b, width: .5, height: .62, blocks })
    }
  }
  batch.attach(group, new Set(foliage))
  return group
}

export function createCorridorMesh(survey: CorridorSurvey, ground: Elevation, surfaces: CorridorSurfaces, streetSurface: CorridorSurfaceLayer, kerbClearings: Point[][], kerbs?: Kerb[], barriers?: Barrier[], fixtures?: Fixture[]) {
  const group = new THREE.Group()
  group.name = 'Nacedero streets and bridge'
  const batch = new CorridorMeshes()
  const asphalt = createPavementMaterial()
  applyCorridorSurfaceLayers(asphalt, [streetSurface], 'bridge deck surface')
  const masonry = lit(0xa7967f)
  const stoneCap = lit(0xb9aa94)
  const bricks = brickTexture()
  const brick = lit(0xffffff, bricks)
  const wood = lit(0x826345)
  const streambed = lit(0x707c5d)

  const surface = correctedRoadElevation(ground, survey.bridge)
  const frame = bridgeCoordinates(survey.bridge)
  const approach = survey.bridge.approach
  const street = stations(survey.roads[0])
  for (const [i, a] of street.slice(0, -1).entries()) {
    const b = street[i + 1]
    const midpoint = (frame.project(...a.point).distance + frame.project(...b.point).distance) / 2
    if (midpoint <= -approach || midpoint >= frame.length + approach) continue
    for (const side of [-.5, 0]) {
      ribbonPair(batch, asphalt, a, b, station => station.width * side, station => station.width * (side + .5), surface, .075)
    }
    if (midpoint > 0 && midpoint < frame.length) continue
    for (const side of [-1, 1]) {
      const edgeA = offset(a, side * a.width / 2)
      const edgeB = offset(b, side * b.width / 2)
      batch.quad(masonry, elevated(edgeA, surface, .06), elevated(edgeB, surface, .06),
        elevated(edgeB, ground, -.12), elevated(edgeA, ground, -.12), true)
    }
  }
  // Keep the raised span in the deck shader so the paint follows its curved profile.
  group.add(roadMarkings(surfaces.paint.filter(polygon => !streetSurface.onDeck(polygon)), ground))

  // Follow the outer asphalt contour, leaving open ends at side street transitions.
  for (const loop of surfaces.asphalt) {
    for (const [a, b] of segments([...loop, loop[0]])) {
      const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      if (Math.abs(frame.project(x, z).distance - frame.length / 2) < 13 ||
        x > 1006 || z < -295 || (x > 760 && z < -255) || (x < 793 && z > 0) ||
        (x < 687 && z > -125 && z < -90) || (x > 857 && z < 12)) continue
      for (const [from, to] of remainingKerbSpans(a, b, kerbClearings)) addKerb(batch, stoneCap, from, to, ground, kerbs)
    }
  }

  // Low garden boundary set behind the parking kerb, with an opening at the entrance.
  const hedge = lit(0x657742)
  const garden = (along: number, depth: number): Point =>
    [884.05 + along * .7 - depth * .714, 60.95 + along * .714 + depth * .7]
  for (const [a, b] of segments([garden(12.7, 11.6), garden(-6, 11.6), [817, 94],
    [809, 119], [825, 137], [893, 90], garden(21, 11.6), garden(15.7, 11.6)])) {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 2)
    const p = (i: number): Point => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]
    const blocks = Array.from({ length: n }, (_, i) => batch.track([masonry, hedge], () => {
      wall(batch, masonry, p(i), p(i + 1), .57, ground, .47)
      wall(batch, hedge, p(i), p(i + 1), .49, ground, .96 + .045 * Math.sin(i))
    }))
    barriers?.push({ kind: 'parapet', from: a, to: b, width: .57, height: .96, blocks })
  }
  for (const t of [12.7, 15.7]) {
    wall(batch, masonry, garden(t - .21, 11.6), garden(t + .21, 11.6), .65, ground, 1.32)
    barriers?.push({ kind: 'wall', from: garden(t - .1, 11.6), to: garden(t + .1, 11.6), width: .65, height: 1.41 })
    wall(batch, stoneCap, garden(t - .26, 11.6), garden(t + .26, 11.6), .75, (x, z) => ground(x, z) + 1.32, .09)
  }
  for (let depth = 9.2; depth < 14.2; depth++) {
    stripe(batch, stoneCap, garden(14.2, depth), garden(14.2, depth + 1), 2.56, ground, .05)
  }
  group.add(createRoundaboutFurniture(surfaces, ground, fixtures))

  for (const [a, b] of segments(survey.bridge.channel)) stripe(batch, streambed, a, b, 1.1, ground, .05)
  const halfDeck = survey.bridge.width / 2
  const archHalfWidth = frame.length * .38
  const underArch = (distance: number) => {
    const opening = (distance - frame.length / 2) / archHalfWidth
    return Math.abs(opening) < 1
      ? frame.deck(distance) - 1.8 + 1.18 * Math.sqrt(1 - opening * opening)
      : frame.deck(distance) - 2.6
  }
  for (const side of [-1, 1]) {
    const verge = side * halfDeck
    const count = 44
    for (let i = 0; i < count; i++) {
      const a = frame.length * i / count
      const b = frame.length * (i + 1) / count
      const frontA = frame.point(a, verge)
      const frontB = frame.point(b, verge)
      const backA = frame.point(a, -verge)
      const backB = frame.point(b, -verge)
      const archA = underArch(a)
      const archB = underArch(b)
      batch.quad(brick,
        [frontA[0], archA, frontA[1]], [frontB[0], archB, frontB[1]],
        [frontB[0], frame.deck(b) + .02, frontB[1]], [frontA[0], frame.deck(a) + .02, frontA[1]], true,
      )
      if (side === 1) {
        batch.quad(brick, [frontA[0], archA, frontA[1]], [frontB[0], archB, frontB[1]],
          [backB[0], archB, backB[1]], [backA[0], archA, backA[1]], true)
      }
    }
    const a = frame.point(-1.6, verge)
    const b = frame.point(frame.length + 1.6, verge)
    const blocks = blocksOf(batch, [masonry, stoneCap], a, b, 1, surface, (from, to, slope) => {
      wall(batch, masonry, from, to, .43, slope, .76)
      wall(batch, stoneCap, from, to, .56, (x, z) => slope(x, z) + .73, .11)
    })
    barriers?.push({ kind: 'parapet', from: a, to: b, width: .5, height: .84, blocks, bridge: true })
    const point = side < 0 ? a : b
    const finial = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(.17, 0), new THREE.Vector2(.21, .1), new THREE.Vector2(.18, .24),
      new THREE.Vector2(.09, .35), new THREE.Vector2(0, .39),
    ], 10), stoneCap)
    finial.position.set(point[0], surface(...point) + .84, point[1])
    finial.castShadow = true
    group.add(finial)
  }

  const [footStart, footEnd] = survey.bridge.footbridge
  const [fdx, fdz] = [footEnd[0] - footStart[0], footEnd[1] - footStart[1]]
  const footLength = Math.hypot(fdx, fdz)
  const footSide: Point = [-fdz / footLength, fdx / footLength]
  const footHeight = (x: number, z: number) => {
    const distance = ((x - footStart[0]) * fdx + (z - footStart[1]) * fdz) / (footLength * footLength)
    return THREE.MathUtils.lerp(ground(...footStart) + .18, ground(...footEnd) + .18, THREE.MathUtils.clamp(distance, 0, 1))
  }
  stripe(batch, wood, footStart, footEnd, survey.bridge.footbridgeWidth, footHeight, 0)
  for (const side of [-1, 1]) {
    const displacement = side * survey.bridge.footbridgeWidth / 2
    const start = offset({ point: footStart, side: footSide, width: 0 }, displacement)
    const end = offset({ point: footEnd, side: footSide, width: 0 }, displacement)
    barriers?.push({ kind: 'railing', from: start, to: end, width: .1, height: 1.4 })
    for (const rail of [.42, .94]) wall(batch, wood, start, end, .095, (x, z) => footHeight(x, z) + rail, .045)
    for (let i = 0; i <= 14; i++) {
      const point: Point = [start[0] + fdx * i / 14, start[1] + fdz * i / 14]
      wall(batch, wood, point, [point[0] + .1, point[1]], .1, footHeight, 1.02)
    }
  }
  for (const fence of survey.walls) {
    for (const [a, b] of segments(fence.points)) {
      wall(batch, masonry, a, b, fence.width, ground, fence.height)
      barriers?.push({ kind: 'wall', from: a, to: b, width: fence.width, height: fence.height })
    }
  }

  const meshes = batch.attach(group, new Set([brick, masonry, stoneCap, wood]))
  const roadway = meshes.get(asphalt)!
  return { group, surface, roadway }
}
