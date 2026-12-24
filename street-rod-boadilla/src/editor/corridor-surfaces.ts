import * as THREE from 'three'
import { bridgeCoordinates, type BridgeSurvey } from './corridor-profile.ts'
import type { Point } from './roads.ts'

export type CorridorSurfaces = {
  asphalt: Point[][]
  blockPaving?: Point[][]
  asphaltHoles?: Point[][]
  paving: Point[][]
  stonePaving?: Point[][]
  greenPaving?: Point[][]
  gravel?: Point[][]
  shoulders?: Point[][]
  dryVerge?: Point[][]
  islands: Point[][]
  paint: Point[][]
  bluePaint?: Point[][]
  oldPaintClear?: Point[][]
  verge?: Point[][]
  islandLights?: Point[]
  kerbs?: Point[][]
  hedges?: Point[][]
  brickWalls?: Point[][]
  treeZone?: Point[][]
  furnitureClear?: Point[][]
  oldKerbClear?: Point[][]
  bollards?: Point[]
  streetLights?: Point[]
  planters?: Point[][]
  flowerBeds?: { point: Point; radii: Point }[]
  flagRoundabout?: { kerb: Point[]; pole: Point }
  signs?: { point: Point; facing: Point; kind: 'crossing' | 'yield' }[]
  transitions?: { inner: Point; outer: Point; width: number }[]
}

const ringBounds = new WeakMap<Point[], [number, number, number, number]>()

function contains(ring: Point[], x: number, z: number) {
  let bounds = ringBounds.get(ring)
  if (!bounds) {
    bounds = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [px, pz] of ring) {
      bounds[0] = Math.min(bounds[0], px)
      bounds[1] = Math.min(bounds[1], pz)
      bounds[2] = Math.max(bounds[2], px)
      bounds[3] = Math.max(bounds[3], pz)
    }
    ringBounds.set(ring, bounds)
  }
  if (x < bounds[0] || z < bounds[1] || x > bounds[2] || z > bounds[3]) return false
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]
    const [bx, bz] = ring[i]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

export function corridorSurfaceAt(surfaces: CorridorSurfaces, x: number, z: number) {
  if (surfaces.islands.some(ring => contains(ring, x, z))) return 'island'
  if (surfaces.planters?.some(ring => contains(ring, x, z))) return 'verge'
  if ([surfaces.paving, surfaces.stonePaving, surfaces.greenPaving].some(rings => rings?.some(ring => contains(ring, x, z)))) return 'paving'
  if ([surfaces.asphalt, surfaces.blockPaving].some(rings => rings?.some(ring => contains(ring, x, z))) &&
    !surfaces.asphaltHoles?.some(ring => contains(ring, x, z))) return 'asphalt'
  if ([surfaces.shoulders, surfaces.gravel].some(rings => rings?.some(ring => contains(ring, x, z)))) return 'shoulder'
  if (surfaces.verge?.some(ring => contains(ring, x, z))) return 'verge'
}

export function isCorridorTreeZone(surfaces: CorridorSurfaces, x: number, z: number) {
  return surfaces.treeZone?.some(ring => contains(ring, x, z)) ?? false
}

export function clearsCorridorFurniture(surfaces: CorridorSurfaces, x: number, z: number) {
  return surfaces.furnitureClear?.some(ring => contains(ring, x, z)) ?? false
}

export function remainingRoadPaint(markings: Point[][], clearings: Point[][]) {
  if (!clearings.length) return markings
  return markings.filter(polygon => {
    // Drop a complete old marking even if its corners straddle the clearing.
    const [sumX, sumZ] = polygon.reduce(([x, z], [px, pz]) => [x + px, z + pz], [0, 0])
    return !clearings.some(ring => contains(ring, sumX / polygon.length, sumZ / polygon.length))
  })
}

export function remainingKerbSpans([x, z]: Point, [endX, endZ]: Point, clearings: Point[][]): [Point, Point][] {
  const dx = endX - x
  const dz = endZ - z
  const cuts = new Set([0, 1])
  for (const ring of clearings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j]
      const [bx, bz] = ring[i]
      const ux = bx - ax
      const uz = bz - az
      const det = dx * uz - dz * ux
      if (Math.abs(det) < 1e-10) continue
      const t = ((ax - x) * uz - (az - z) * ux) / det
      const u = ((ax - x) * dz - (az - z) * dx) / det
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.add(t)
    }
  }
  const ordered = [...cuts].sort((a, b) => a - b)
  const point = (t: number): Point => [x + t * dx, z + t * dz]
  const spans: [Point, Point][] = []
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1], b = ordered[i]
    const [centerX, centerZ] = point((a + b) / 2)
    if (!clearings.some(ring => contains(ring, centerX, centerZ))) spans.push([point(a), point(b)])
  }
  return spans
}

function surfaceBounds(points: Point[]) {
  const minX = Math.floor(Math.min(...points.map(([x]) => x))) - 1
  const minZ = Math.floor(Math.min(...points.map(([, z]) => z))) - 1
  const width = Math.ceil(Math.max(...points.map(([x]) => x))) - minX + 1
  const height = Math.ceil(Math.max(...points.map(([, z]) => z))) - minZ + 1
  return new THREE.Vector4(minX, minZ, width, height)
}

export function createCorridorSurfaceLayer(surfaces: CorridorSurfaces, bridge: BridgeSurvey | undefined, direction: Point, anisotropy: number, maxTextureSize: number) {
  const points = [surfaces.asphalt, surfaces.paving, surfaces.islands, surfaces.paint, surfaces.verge ?? [], surfaces.planters ?? [],
    surfaces.blockPaving ?? [], surfaces.stonePaving ?? [], surfaces.greenPaving ?? [], surfaces.gravel ?? [],
    surfaces.shoulders ?? [], surfaces.dryVerge ?? []].flat(2)
  const bounds = surfaceBounds([...points, ...(surfaces.treeZone ?? []).flat(), ...(surfaces.furnitureClear ?? []).flat()])
  const axis = new THREE.Vector2(...direction).normalize()
  const { x: dx, y: dz } = axis
  const atlas = surfaceBounds(points.map(([x, z]) => [x * dx + z * dz, z * dx - x * dz]))
  const { x: minU, y: minV, z: width, w: height } = atlas
  const canvas = document.createElement('canvas')
  const scale = Math.min(12, Math.min(6144, maxTextureSize) / Math.max(width, height))
  canvas.width = Math.floor(width * scale)
  canvas.height = Math.floor(height * scale)
  const ctx = canvas.getContext('2d')!
  const sx = canvas.width / width
  const sz = canvas.height / height
  ctx.setTransform(sx * dx, -sz * dz, sx * dz, sz * dx, -sx * minU, -sz * minV)

  function draw(polygons: Point[][], color: string) {
    ctx.fillStyle = color
    for (const [first, ...points] of polygons) {
      ctx.beginPath()
      ctx.moveTo(...first)
      for (const point of points) ctx.lineTo(...point)
      ctx.closePath()
      ctx.fill()
    }
  }

  draw(surfaces.asphalt, '#696968')
  draw(surfaces.blockPaving ?? [], '#64666a')
  ctx.globalCompositeOperation = 'destination-out'
  draw(surfaces.asphaltHoles ?? [], '#000000')
  ctx.globalCompositeOperation = 'destination-over'
  draw(surfaces.shoulders ?? [], '#a09a85')
  draw(surfaces.verge ?? [], '#84915e')
  if (surfaces.dryVerge?.length) {
    ctx.save()
    ctx.filter = 'blur(9px)'
    ctx.globalAlpha = .57
    draw(surfaces.dryVerge, '#b0a574')
    ctx.restore()
  }
  ctx.globalCompositeOperation = 'source-over'
  draw(surfaces.paving, '#bbb5a8')
  draw(surfaces.stonePaving ?? [], '#c4b8a2')
  draw(surfaces.greenPaving ?? [], '#63876f')
  draw(surfaces.gravel ?? [], '#a69a84')
  draw(surfaces.islands, bridge ? '#889158' : '#829456')
  draw(surfaces.planters ?? [], '#887658')
  const frame = bridge && bridgeCoordinates(bridge)
  const onDeck = (polygon: Point[]) => {
    if (!bridge || !frame) return false
    const { distance, offset } = frame.project(...polygon[0])
    return Math.abs(offset) <= bridge.width / 2 + .4 &&
      distance > -bridge.approach && distance < frame.length + bridge.approach
  }
  draw(surfaces.paint.filter(onDeck), '#eee9da')
  ctx.globalCompositeOperation = 'destination-out'
  for (const { inner: [ax, az], outer: [bx, bz], width } of surfaces.transitions ?? []) {
    const distance = Math.hypot(bx - ax, bz - az)
    if (!distance) continue
    const angle = Math.atan2(bz - az, bx - ax)
    ctx.save()
    ctx.translate(ax, az)
    ctx.rotate(angle)
    const taper = ctx.createLinearGradient(0, 0, distance, 0)
    taper.addColorStop(0, 'transparent')
    taper.addColorStop(1, '#000')
    ctx.fillStyle = taper
    ctx.fillRect(0, -width, distance + 2.7, width * 2)
    ctx.restore()
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  texture.anisotropy = anisotropy
  return { texture, bounds, atlas, axis, onDeck }
}

export type CorridorSurfaceLayer = ReturnType<typeof createCorridorSurfaceLayer>

export function surfaceOverlapsTile({ x: left, y: top, z: width, w: height }: THREE.Vector4, x: number, z: number, tileSize: number) {
  return x + tileSize >= left && z + tileSize >= top && x <= left + width && z <= top + height
}

export function applyCorridorSurfaceLayers(material: THREE.Material, layers: CorridorSurfaceLayer[], cacheKey: string, replace = blendStreetSurface) {
  if (!layers.length) return
  const compile = material.onBeforeCompile
  material.customProgramCacheKey = () => `${cacheKey} (${layers.length})`
  const uniforms: Record<string, THREE.IUniform> = {}
  const declarations = layers.map(({ texture, atlas, axis }, i) => {
    uniforms[`streetMap${i}`] = { value: texture }
    uniforms[`streetBounds${i}`] = { value: atlas }
    uniforms[`streetAxis${i}`] = { value: axis }
    return `uniform sampler2D streetMap${i}; uniform vec4 streetBounds${i}; uniform vec2 streetAxis${i};`
  }).join('\n')
  const sampling = layers.map((_, i) => `
    vec4 band${i} = sampleStreetSurface(streetMap${i}, streetBounds${i}, streetAxis${i});
    streetSurface = vec4(band${i}.rgb * band${i}.a, band${i}.a) + streetSurface * (1.0 - band${i}.a);
  `).join('\n')
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = `varying vec2 streetSurfacePoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nstreetSurfacePoint = position.xz;',
    )}`
    shader.fragmentShader = `
      varying vec2 streetSurfacePoint;
      ${declarations}
      vec4 sampleStreetSurface(sampler2D atlas, vec4 bounds, vec2 axis) {
        vec2 across = vec2(-axis.y, axis.x);
        vec2 projected = vec2(dot(streetSurfacePoint, axis), dot(streetSurfacePoint, across));
        vec2 uv = (projected - bounds.xy) / bounds.zw;
        vec4 surface = texture2D(atlas, uv);
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
        return surface;
      }
      ${shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec4 streetSurface = vec4(0.0);
        ${sampling}
        streetSurface.rgb /= max(streetSurface.a, 0.0001);
        ${replace}
      `)}
    `
  }
}

const blendStreetSurface = `
    vec2 streetPixel = fwidth(streetSurfacePoint);
    if (streetSurface.a > 0.0) {
      vec2 grainCell = floor(streetSurfacePoint * 26.0);
      vec3 seed = fract(vec3(grainCell.xyx) * vec3(0.1031, 0.1030, 0.0973));
      seed += dot(seed, seed.yxz + 31.32);
      float grain = fract((seed.x + seed.y) * seed.z);
      float closeGrain = 1.0 - smoothstep(0.04, 0.2, length(streetPixel));
      vec3 finish = streetSurface.rgb * (1.0 + (grain - 0.5) * 0.085 * closeGrain);
      vec2 slabs = streetSurfacePoint * vec2(2.0, 2.5);
      vec2 seam = abs(fract(slabs + 0.5) - 0.5);
      vec2 joints = 1.0 - smoothstep(vec2(0.014), vec2(0.04) + streetPixel * vec2(2.0, 2.5), seam);
      float stone = 1.0 - smoothstep(0.035, 0.13, abs(streetSurface.r - 0.497));
      finish *= 1.0 - 0.13 * stone * max(joints.x, joints.y) * closeGrain;
      vec2 blocks = streetSurfacePoint * vec2(5.0, 8.0);
      blocks.x += 0.5 * mod(floor(blocks.y), 2.0);
      vec2 blockSeam = abs(fract(blocks + 0.5) - 0.5);
      vec2 blockJoint = 1.0 - smoothstep(vec2(0.018), vec2(0.05) + streetPixel * vec2(5.0, 8.0), blockSeam);
      float blockPaving = 1.0 - smoothstep(0.004, 0.012, distance(streetSurface.rgb, vec3(0.12744, 0.13287, 0.14413)));
      float closeBlocks = 1.0 - smoothstep(0.025, 0.09, length(streetPixel));
      finish *= 1.0 - 0.21 * blockPaving * max(blockJoint.x, blockJoint.y) * closeBlocks;
      diffuseColor.rgb = mix(diffuseColor.rgb, finish, streetSurface.a);
    }
  `
