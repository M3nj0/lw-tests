import * as THREE from 'three'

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

// Everything that a crash leaves on the walls. It stays for the rest of the drive.
export function createWallMarks() {
  const group = new THREE.Group(), strokes = createStrokes(1600)
  group.name = 'Wall marks'
  group.add(strokes.mesh)
  strokes.clear()
  return {
    group, strokes,
    clear() { strokes.clear() },
    dispose() {
      group.removeFromParent()
      strokes.dispose()
    },
  }
}
export type WallMarks = ReturnType<typeof createWallMarks>
