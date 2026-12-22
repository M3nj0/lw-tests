import * as THREE from 'three'
import { colorTexture, grain, picture } from './environment.ts'
import { Island, ORIGIN, SPAN, STEP, TILE, tileCorner, type Geography, type Point, type Road } from './map.ts'

async function repeating(name: string) {
  const tile = colorTexture(await picture('/textures/' + name + '.jpg'))
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  return tile
}

let cliff: THREE.Texture, sand: THREE.Texture, pavement: THREE.Texture
export async function surfaceTextures() {
  const loaded = await Promise.all(['coast_sand_rocks_02','sand_01','asphalt_02'].map(repeating))
  cliff = loaded[0]
  sand = loaded[1]
  pavement = loaded[2]
}

function groundMaterial(map: THREE.Texture) {
  const material = new THREE.MeshLambertMaterial({ map })
  material.onBeforeCompile = shader => {
    shader.uniforms.grain = { value: grain }
    shader.uniforms.cliff = { value: cliff }
    shader.uniforms.sandTile = { value: sand }
    shader.uniforms.pavement = { value: pavement }
    shader.vertexShader = 'attribute float shore; varying vec3 land;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nland = vec3(position.x, position.z, shore);')
    shader.fragmentShader = 'uniform sampler2D grain, cliff, sandTile, pavement; varying vec3 land;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float fine = texture2D(grain,land.xy/29.).r - .5;
        float mid = texture2D(grain,land.xy/590.).r - .5;
        float coarse = texture2D(grain,land.xy/9300.).r - .5;
        float strand = land.z + mid * 4. + coarse*15.;
        vec3 roughStone = texture2D(cliff, land.xy/19.).rgb;
        vec3 sandGrain = texture2D(sandTile, land.xy/7.).rgb;
        float tarmac = texture2D(pavement, land.xy/6.).r;
        vec3 sand = vec3(.81,.645,.38) * (1. + mid*.09 + coarse*.09);
        sand *= mix(.55, 1., smoothstep(0.,13.,strand));
        sand *= (.61 + sandGrain.r * .85) * (.93 + mid*.09);
        vec3 natural = diffuseColor.rgb;
        float luma = dot(natural,vec3(.21,.72,.07));
        natural = max(vec3(.006),mix(vec3(luma),natural,1.35)) * vec3(1.03,1.09,1.);
        vec3 bluff = mix(vec3(.19,.178,.085),vec3(.34,.315,.16),.5+coarse+mid*.25);
        bluff *= (.34 + roughStone*2.7) * (1. + mid*.25);
        float grit = clamp((tarmac-.16)*.82, -.14, .22);
        natural *= 1. + grit * (1.-smoothstep(19.,115.,length(vViewPosition)));
        natural = mix(bluff,natural,smoothstep(110.,278.,strand));
        diffuseColor.rgb = mix(sand,natural,smoothstep(56.,95.,strand)) * (1. + fine*.21);
      `)
  }
  return material
}

// Matching boundary samples keep the two resolutions stitched without skirts.
function groundGeometry(field: Island, x: number, z: number, close: boolean) {
  const vertices: number[] = [], uvs: number[] = [], shores: number[] = [], normals: number[] = [], indices: number[] = []
  const stride = close ? STEP : STEP * 4
  const created = new Int32Array(41 ** 2).fill(-1)
  function vertex(u: number, v: number) {
    const index = v / STEP * 41 + u / STEP
    if (created[index] >= 0) return created[index]
    const wx = x + u, wz = z + v
    const id = vertices.length / 3
    created[index] = id
    vertices.push(wx, field.ground(wx, wz), wz)
    shores.push(field.beach(wx, wz))
    const dx = field.ground(wx - STEP, wz) - field.ground(wx + STEP, wz)
    const dz = field.ground(wx, wz - STEP) - field.ground(wx, wz + STEP)
    const length = Math.hypot(dx, 2 * STEP, dz)
    normals.push(dx / length, 2 * STEP / length, dz / length)
    if (close) uvs.push(u / TILE, 1 - v / TILE)
    else uvs.push((wx - ORIGIN) / SPAN, 1 - (wz - ORIGIN) / SPAN)
    return id
  }
  for (let v = 0; v < TILE; v += stride) for (let u = 0; u < TILE; u += stride) {
    const right = u + stride, bottom = v + stride
    const a = vertex(u, v), b = vertex(u, bottom), c = vertex(right, bottom), d = vertex(right, v)
    if (close || (v && u && right < TILE && bottom < TILE)) {
      indices.push(a,b,d, b,c,d)
      continue
    }
    const center = vertex(u + stride / 2, v + stride / 2)
    const edge = [a]
    if (u === 0) for (let k = STEP; k < stride; k += STEP) edge.push(vertex(u, v + k))
    edge.push(b)
    if (bottom === TILE) for (let k = STEP; k < stride; k += STEP) edge.push(vertex(u + k, bottom))
    edge.push(c)
    if (right === TILE) for (let k = STEP; k < stride; k += STEP) edge.push(vertex(right, bottom - k))
    edge.push(d)
    if (v === 0) for (let k = STEP; k < stride; k += STEP) edge.push(vertex(right - k, v))
    for (let j = 0; j < edge.length; j++) indices.push(center, edge[j], edge[(j + 1) % edge.length])
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('shore', new THREE.Float32BufferAttribute(shores, 1))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

export function overview(scene: THREE.Scene, field: Island, photo: HTMLImageElement, land: Set<string>) {
  const material = groundMaterial(colorTexture(photo))
  const meshes = new Map<string, THREE.Mesh>()
  for (const key of land) {
    const [x,z] = tileCorner(key)
    const mesh = new THREE.Mesh(groundGeometry(field, x, z, false), material)
    mesh.receiveShadow = true
    meshes.set(key, mesh)
    scene.add(mesh)
  }
  return meshes
}

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
}

// Opaque strokes: the photo beneath carries vehicles that must not bleed through.
export function roadStrokes(road: Road) {
  return [
    { width: road.w + (road.t.includes('motorway') ? 1 : 2.5), color: '#d6cbb6' },
    { width: road.w + .55, color: '#8c817b' },
    { width: road.w, color: road.t === 'pedestrian' ? '#c1ab96' : '#585a5d' },
  ]
}

function streets(ctx: CanvasRenderingContext2D, data: Geography) {
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const shape of data.areas) {
    if (shape.t === 'park' && shape.p.every(([x,z]) => x >= 801 && x < 918 && z < -198 && z > -308)) {
      trace(ctx,shape.p)
      ctx.fillStyle = '#73934a91'
      ctx.fill()
    }
    if (shape.t !== 'water' && shape.t !== 'pool') continue
    trace(ctx, shape.p)
    ctx.fillStyle = shape.t === 'pool' ? '#3ad0dcba' : '#308c8d8a'
    ctx.fill()
  }
  const roads = data.roads.filter(r => r.w >= 3 && !['track','path','footway','steps','bridleway'].includes(r.t))
  for (const road of roads) {
    trace(ctx, road.p)
    const [shoulder, curb] = roadStrokes(road)
    ctx.lineWidth = shoulder.width
    ctx.strokeStyle = shoulder.color
    ctx.stroke()
    ctx.lineWidth = curb.width
    ctx.strokeStyle = curb.color
    ctx.stroke()
  }
  for (const road of roads) {
    trace(ctx, road.p)
    const { width, color } = roadStrokes(road)[2]
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ctx.lineCap = 'butt'
  for (const line of data.rails ?? []) {
    trace(ctx,line)
    ctx.lineWidth = 2.45
    ctx.strokeStyle = '#827662ca'
    ctx.stroke()
    ctx.setLineDash([.2,.46])
    ctx.lineWidth = 2.2
    ctx.strokeStyle = '#352f2bbd'
    ctx.stroke()
    ctx.setLineDash([])
  }
}

export function detailGround(field: Island, key: string, image: ImageBitmap, data: Geography, close: boolean) {
  const [x, z] = tileCorner(key)
  const canvas = document.createElement('canvas')
  const size = close ? Math.max(image.width, 1536) : 768
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.drawImage(image, 0, 0, size, size)
  image.close()
  ctx.scale(size / TILE, size / TILE)
  ctx.translate(-x, -z)
  streets(ctx, data)
  const ground = new THREE.Mesh(groundGeometry(field, x, z, true), groundMaterial(colorTexture(canvas)))
  ground.receiveShadow = true
  return ground
}
