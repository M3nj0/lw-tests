import * as THREE from 'three'
import { corniceShape, heapShape, litterShape, rimShape, stubShape } from './wall-pieces.ts'

// Where a mark goes on a wall: the point at its middle, the way out of the wall, and the colour of its plaster.
export type Spot = { x: number; y: number; z: number; outX: number; outZ: number; color: THREE.ColorRepresentation }

const noise = `
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`

// A mark takes the light, the shadows and the fog of the wall it lies on.
function marked(name: string, attributes: string, pass: string, fragment: string) {
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })
  material.customProgramCacheKey = () => name
  material.onBeforeCompile = shader => {
    shader.vertexShader = `${attributes}\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${pass}`)}`
    shader.fragmentShader = `${attributes.replaceAll(/^\s*attribute.*$/gm, '')}\n${noise}\n${shader.fragmentShader.replace('#include <map_fragment>', fragment)}`
  }
  return material
}

const longest = .5                        // metres of a piece of a stroke
const lift = .006                         // metres that a mark stands off the wall

// The lines that a car leaves on the walls that it rubs along: its paint in the middle, and gouged plaster around it.
// One mesh holds them all. A full one overwrites its oldest piece.
function createStrokes(capacity: number) {
  const geometry = new THREE.BufferGeometry()
  const add = (name: string, size: number) => {
    const attribute = new THREE.BufferAttribute(new Float32Array(capacity * 4 * size), size).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    return attribute
  }
  const position = add('position', 3), normal = add('normal', 3), rub = add('rub', 4), plaster = add('plaster', 3)
  const index = new Uint32Array(capacity * 6)
  for (let i = 0; i < capacity; i++) index.set([0, 1, 2, 2, 1, 3].map(k => 4 * i + k), 6 * i)
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const material = marked('wall strokes', `
    attribute vec4 rub;
    attribute vec3 plaster;
    varying vec4 vRub;
    varying vec3 vPlaster;`, 'vRub = rub; vPlaster = plaster;', `
    // Metres along the stroke and height, how deep it goes, and a seed.
    float along = vRub.x, high = vRub.y, depth = vRub.z;
    float row = high * 10.0;
    float line = mix(noise(vec2(along * 1.3, floor(row) * 7.7 + vRub.w)), noise(vec2(along * 1.3, floor(row) * 7.7 + 7.7 + vRub.w)), smoothstep(0.2, 0.8, fract(row)));
    float fine = noise(vec2(along * 3.0, high * 24.0 + vRub.w)), broad = noise(vec2(along * 0.8 + vRub.w, high * 3.0));
    // Fuller in the middle of its height, and frayed at both edges.
    float body = 1.0 - pow(abs(2.0 * high - 1.0), 2.5);
    float force = depth * smoothstep(0.0, 0.3, along) * body;
    float mark = 0.55 * line + 0.25 * fine + 0.2 * broad;
    float cover = smoothstep(0.62 - 0.6 * force, 0.78 - 0.5 * force, mark);
    if (cover * force < 0.02) discard;
    // The paint of the car sits on the bulge of its flank. Deep down the plaster is gone and the brick shows.
    float paint = smoothstep(0.42, 0.6, noise(vec2(along * 0.9 + 31.0, floor(high * 11.0) * 3.1 + vRub.w)) + 0.35 * (0.3 - abs(high - 0.55)));
    float bare = smoothstep(0.66, 0.8, 0.5 * line + 0.5 * fine + 0.3 * (depth - 0.6)) * smoothstep(0.55, 0.9, depth);
    vec3 dug = mix(vPlaster * 1.15 + 0.04, vPlaster * 0.55, smoothstep(0.45, 0.65, fine));
    vec3 color = mix(dug, vec3(0.012, 0.2, 0.26) * (0.7 + 0.6 * fine), paint);
    color = mix(color, vec3(0.3, 0.095, 0.05) * (0.7 + 0.5 * fine), bare);
    diffuseColor = vec4(color, cover * min(1.0, 0.5 + depth));`)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Wall strokes'
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.renderOrder = 1
  let used = 0, slot = -1
  const tint = new THREE.Color()

  function corner(vertex: number, x: number, y: number, z: number, along: number, high: number, depth: number, { outX, outZ }: Spot, seed: number) {
    position.setXYZ(vertex, x + lift * outX, y, z + lift * outZ)
    normal.setXYZ(vertex, outX, 0, outZ)
    rub.setXYZW(vertex, along, high, depth, seed)
    plaster.setXYZ(vertex, tint.r, tint.g, tint.b)
  }
  function touch(from: number) {
    for (const attribute of [position, normal, rub, plaster]) {
      attribute.addUpdateRange(from * attribute.itemSize, 4 * attribute.itemSize)
      attribute.needsUpdate = true
    }
  }

  // The stroke being drawn: where its current piece starts and how long it is by now.
  const now = { along: 0, seed: 0, x: 0, y: 0, z: 0, depth: 0, start: 0 }

  return {
    mesh,
    // Begin a stroke at a spot on the wall.
    begin(spot: Spot, depth: number, seed: number) {
      Object.assign(now, { along: 0, start: 0, seed: seed % 97, x: spot.x, y: spot.y, z: spot.z, depth })
      slot = -1
    },
    // Draw it on to the next spot. `tall` is its height.
    extend(spot: Spot, depth: number, tall: number) {
      const long = Math.hypot(spot.x - now.x, spot.z - now.z)
      if (long < .02) return
      if (slot < 0) {
        slot = used++ % capacity
        geometry.setDrawRange(0, 6 * Math.min(used, capacity))
        mesh.visible = true
      }
      tint.set(spot.color)
      const v = 4 * slot, low = -tall / 2, high = tall / 2, end = now.start + long
      // A quad seen from outside whichever way the car goes.
      const flip = (spot.x - now.x) * spot.outZ - (spot.z - now.z) * spot.outX < 0 ? 1 : 0
      const at = (which: number, top: number, far: boolean) => far
        ? corner(v + which, spot.x, spot.y + top, spot.z, end, top > 0 ? 1 : 0, long < longest ? 0 : depth, spot, now.seed)
        : corner(v + which, now.x, now.y + top, now.z, now.start, top > 0 ? 1 : 0, now.depth, spot, now.seed)
      at(0, flip ? high : low, false)
      at(1, flip ? high : low, true)
      at(2, flip ? low : high, false)
      at(3, flip ? low : high, true)
      touch(v)
      if (long < longest) return
      Object.assign(now, { x: spot.x, y: spot.y, z: spot.z, start: end, depth })
      slot = -1
    },
    clear() {
      used = 0
      slot = -1
      geometry.setDrawRange(0, 0)
      mesh.visible = false
    },
    get count() { return Math.min(used, capacity) },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

// What a blow has done to a wall: scuffed it with paint, knocked its plaster off, cracked it, or gone through it.
export type Harm = 'scuff' | 'chip' | 'crack' | 'breach'
const harms: readonly Harm[] = ['scuff', 'chip', 'crack', 'breach']

// One quad for each blow. Its shader breaks plaster along a ragged edge, and brick along the bricks.
function createPatches(capacity: number) {
  const geometry = new THREE.PlaneGeometry(2, 2), patch = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4), plaster = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  geometry.setAttribute('harm', patch)
  geometry.setAttribute('plaster', plaster)
  const material = marked('wall patches', `
    attribute vec4 harm;
    attribute vec3 plaster;
    varying vec4 vHarm;
    varying vec3 vPlaster;
    varying vec2 vAt;`, 'vHarm = harm; vPlaster = plaster; vAt = position.xy * harm.y;', `
    // What it is, half the size of the quad and the top of the wall in metres, and a seed.
    float kind = vHarm.x, half_ = vHarm.y, seed = vHarm.w;
    vec2 at = vAt;
    if (at.y > vHarm.z) discard;
    float far = length(at), size = kind > 0.5 ? half_ / (kind > 1.5 ? 2.1 : 1.25) : half_;
    float rough = 0.6 * noise(at * 3.2 / size + seed) + 0.4 * noise(at * 9.0 / size + seed);
    float edge = far * (1.0 + 0.12 * sin(3.0 * atan(at.y, at.x) + seed)) - size * (0.55 + 0.7 * rough);
    vec4 color = vec4(0.0);
    if (kind < 0.5) {
      float line = noise(vec2(at.x * 2.0 + seed, floor(at.y * 26.0) * 3.7));
      float cover = smoothstep(0.1, -0.1, edge / size) * smoothstep(0.42, 0.55, line);
      color = vec4(mix(vPlaster * 0.6, vec3(0.012, 0.2, 0.26), step(0.55, line)), cover * 0.9);
    } else {
      // Running bond, larger than life.
      vec2 brick = at / vec2(0.27, 0.1) + seed;
      float row = floor(brick.y);
      brick.x += 0.5 * mod(row, 2.0);
      vec2 cell = vec2(floor(brick.x), row), inside = fract(brick);
      float joint = 1.0 - step(0.05, inside.x) * step(0.13, inside.y), chance = hash(cell + 3.0);
      vec3 clay = mix(vec3(0.3, 0.075, 0.035), vec3(0.47, 0.17, 0.085), chance) * (0.85 + 0.3 * noise(at * 30.0));
      vec3 bare = mix(clay, vec3(0.36, 0.31, 0.25), joint);
      // The broken edge of the plaster is pale, and throws a shadow on the brick below it.
      float lip = step(-0.028, edge), shade = smoothstep(-0.12, -0.03, edge) * smoothstep(-0.2, 0.3, at.y / size);
      vec3 broken = mix(bare * (1.0 - 0.55 * shade), vPlaster * 1.2 + 0.08, lip);
      color = vec4(broken, step(edge, 0.0));
      if (kind > 1.5) {
        // Cracks that run out from the blow and fork.
        for (int i = 0; i < 9; i++) {
          float n = float(i), a = n * 0.698 + 0.5 * hash(vec2(n, seed)), span = half_ * (0.62 + 0.36 * hash(vec2(seed, n)));
          vec2 ray = vec2(cos(a), sin(a));
          float along = dot(at, ray), across = dot(at, vec2(-ray.y, ray.x));
          float bend = 0.2 * (noise(vec2(along * 4.0, n * 9.0 + seed)) - 0.5) + 0.07 * (noise(vec2(along * 17.0, n * 5.0 + seed)) - 0.5);
          float wide = 0.028 * (1.0 - along / span);
          if (along > 0.0 && along < span && abs(across - bend * min(1.0, along * 2.0)) < wide && edge > -0.02) color = vec4(vec3(0.035, 0.028, 0.022), 1.0);
        }
      }
      if (kind > 2.5) {
        // The hole follows the bricks.
        vec2 middle = vec2((cell.x + 0.5 - 0.5 * mod(row, 2.0) - seed) * 0.27, (row + 0.5 - seed) * 0.1);
        float hole = length(middle * vec2(1.0, 1.08)) - size * (0.5 + 0.16 * chance);
        if (hole < 0.0) {
          // Its lower edge catches some light, and behind it is darkness.
          float deep = smoothstep(0.0, 0.5, -hole / size), low = smoothstep(-0.15, -0.55, at.y / size);
          color = vec4(mix(vec3(0.075, 0.045, 0.03) * (1.0 + 2.2 * low), vec3(0.008), deep), 1.0);
        }
      }
    }
    if (color.a < 0.02) discard;
    diffuseColor = color;`)
  material.polygonOffsetFactor = -3
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = 'Wall patches'
  mesh.receiveShadow = true
  mesh.renderOrder = 2
  return { mesh, patch, plaster }
}

// What stands out of a hole, and what lies below it.
function solidPieces(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = name
  mesh.receiveShadow = true
  return mesh
}

const patchCount = 60, breachCount = 10, stubCount = 24, litterCount = 160

// Everything that a crash leaves on the walls. It stays for the rest of the drive.
export function createWallMarks() {
  const group = new THREE.Group(), strokes = createStrokes(1600), { mesh: patches, patch, plaster } = createPatches(patchCount)
  const masonry = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true })
  const rims = solidPieces('Broken edges', rimShape(), masonry, breachCount), heaps = solidPieces('Heaps', heapShape(), masonry, breachCount)
  const stubs = solidPieces('Stubs', stubShape(), masonry, stubCount), litter = solidPieces('Litter', litterShape(), masonry, litterCount)
  const falling = corniceShape(), dropped: THREE.Group[] = []
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color()
  let harmed = 0, breaches = 0, broken = 0, trampled = 0
  const place = (mesh: THREE.InstancedMesh, i: number, scale?: number) => {
    if (scale !== undefined) size.setScalar(scale)
    mesh.setMatrixAt(i, matrix.compose(at, turn, size))
    mesh.instanceMatrix.needsUpdate = true
  }
  const recount = () => {
    patches.count = Math.min(harmed, patchCount)
    rims.count = heaps.count = Math.min(breaches, breachCount)
    stubs.count = Math.min(broken, stubCount)
    litter.count = Math.min(trampled, litterCount)
    patches.visible = harmed > 0
    stubs.visible = broken > 0
    litter.visible = trampled > 0
    rims.visible = heaps.visible = breaches > 0
  }
  for (const mesh of [patches, rims, heaps, stubs, litter]) mesh.frustumCulled = false
  recount()
  group.name = 'Wall marks'
  group.add(strokes.mesh, patches, rims, heaps, stubs, litter)
  strokes.clear()
  return {
    group, strokes,
    // Harm a wall `radius` metres round a spot. `head` is what is left of the wall above it. A hole returns its number.
    harm(harm: Harm, spot: Spot, radius: number, head: number, seed: number) {
      const i = harmed++ % patchCount, kind = harms.indexOf(harm), wide = radius * (kind > 1 ? 2.1 : kind ? 1.25 : 1)
      turn.setFromAxisAngle(up, Math.atan2(spot.outX, spot.outZ))
      // The later one lies on top.
      const stand = lift + .0005 * (i % 12)
      at.set(spot.x + stand * spot.outX, spot.y, spot.z + stand * spot.outZ)
      place(patches, i, wide)
      patch.setXYZW(i, kind, wide, head, seed % 97)
      tint.set(spot.color).toArray(plaster.array, 3 * i)
      patch.needsUpdate = plaster.needsUpdate = true
      let hole = -1
      if (harm === 'breach') {
        hole = breaches++ % breachCount
        place(rims, hole, .62 * radius)
        place(heaps, hole, 0)
      }
      recount()
      return hole
    },
    // Let the heap below a hole grow, 0 to 1. `y` is the ground.
    heap(hole: number, spot: Spot, y: number, wide: number, share: number) {
      turn.setFromAxisAngle(up, Math.atan2(spot.outX, spot.outZ))
      at.set(spot.x, y, spot.z)
      size.set(wide * (.55 + .45 * share), wide * share, wide * (.4 + .6 * share))
      place(heaps, hole)
    },
    // What is left of a piece that broke off a low wall or a hedge. `angle` is that of the wall on the map.
    leave(what: 'stub' | 'litter', x: number, y: number, z: number, angle: number, long: number, wide: number) {
      turn.setFromAxisAngle(up, -angle)
      at.set(x, y, z)
      size.set(long, 1, wide)
      if (what === 'stub') place(stubs, broken++ % stubCount)
      else place(litter, trampled++ % litterCount)
      recount()
    },
    // A piece of cornice, to be moved like anything else that comes loose.
    cornice() {
      const piece = new THREE.Group(), mesh = new THREE.Mesh(falling, masonry)
      mesh.receiveShadow = true
      piece.add(mesh)
      group.add(piece)
      dropped.push(piece)
      return piece
    },
    get counts() { return { patches: patches.count, breaches: rims.count, dropped: dropped.length } },
    clear() {
      strokes.clear()
      harmed = breaches = broken = trampled = 0
      recount()
      for (const piece of dropped.splice(0)) piece.removeFromParent()
    },
    dispose() {
      group.removeFromParent()
      strokes.dispose()
      for (const mesh of [patches, rims, heaps, stubs, litter]) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      ;(patches.material as THREE.Material).dispose()
      masonry.dispose()
      falling.dispose()
    },
  }
}
export type WallMarks = ReturnType<typeof createWallMarks>
