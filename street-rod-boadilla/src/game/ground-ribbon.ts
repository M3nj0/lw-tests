import * as THREE from 'three'

const tracks = 6 // strips that can be laid at the same time

// A fading strip laid on the driving surface, joined from cross-sections like the
// tyre marks. `fragment` sets gl_FragColor from `tread` (side, strength times fade),
// `road` (world x and z), `age` in seconds and the clock `now`.
export function createGroundRibbon({ capacity, lifetime, fade, fragment, premultiplied = false, spacing = .12 }: {
  capacity: number                // segments, at most 16383
  lifetime: number; fade: number  // seconds
  fragment: string
  premultiplied?: boolean         // the colour already includes the opacity, so it can also add light
  spacing?: number                // metres between two cross-sections
}) {
  const geometry = new THREE.BufferGeometry()
  const indices = new Uint16Array(capacity * 6)
  for (let i = 0; i < capacity; i++) {
    const j = i * 4
    indices.set([j, j + 1, j + 2, j + 2, j + 1, j + 3], i * 6)
  }
  geometry.setIndex(new THREE.BufferAttribute(indices, 1))
  const buffer = new THREE.InterleavedBuffer(new Float32Array(capacity * 4 * 6), 6)
  buffer.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
  geometry.setAttribute('trace', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
  const now = { value: 0 }
  const material = new THREE.ShaderMaterial({
    uniforms: { now, lifetime: { value: lifetime }, fade: { value: fade } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, premultipliedAlpha: premultiplied,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec3 trace;
      uniform float now, lifetime, fade;
      varying vec2 tread, road;
      varying float age;
      void main() {
        age = now - trace.y;
        tread = vec2(trace.x, trace.z * (1.0 - smoothstep(lifetime - fade, lifetime, age)));
        road = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float now;
      varying vec2 tread, road;
      varying float age;
      void main() {
        ${fragment}
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  const previous = Array.from({ length: tracks }, () => new Float32Array(12))
  const joined = previous.map(() => false)
  let next = 0, last = 0

  function clear() {
    mesh.visible = false
    now.value = next = last = 0
    geometry.setDrawRange(0, 0)
    joined.fill(false)
    buffer.clearUpdateRanges()
  }
  clear()

  return {
    mesh, clear,
    lay(track: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, strength: number) {
      const pair = previous[track]
      const distance = Math.hypot(lx - pair[0], lz - pair[2])
      if (joined[track] && distance < spacing) return
      const join = joined[track] && distance < 1
      const start = next * 24
      if (join) buffer.array.set(pair, start)
      pair.set([lx, ly, lz, -1, now.value, strength, rx, ry, rz, 1, now.value, strength])
      joined[track] = true
      if (!join) return
      buffer.array.set(pair, start + 12)
      // Keep one dirty range. Upload everything only if the cursor wraps before the next draw.
      const dirty = buffer.updateRanges[0]
      if (!dirty) buffer.addUpdateRange(start, 24)
      else if (start === 0) {
        dirty.start = 0
        dirty.count = buffer.array.length
      } else dirty.count = Math.max(dirty.count, start + 24 - dirty.start)
      buffer.needsUpdate = true
      geometry.drawRange.count = Math.min(capacity * 6, geometry.drawRange.count + 6)
      mesh.visible = true
      last = now.value
      next = (next + 1) % capacity
    },
    // Break the strip of this track.
    lift(track: number) { joined[track] = false },
    advance(seconds: number) {
      now.value += seconds
      if (mesh.visible && now.value - last >= lifetime) clear()
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export type GroundRibbon = ReturnType<typeof createGroundRibbon>

// Glossy black oil with a blotchy edge.
export function createOilTrail() {
  return createGroundRibbon({
    capacity: 512, lifetime: 30, fade: 5,
    fragment: `
      vec3 q = fract(floor(road * 6.0).xyx * 0.1031);
      q += dot(q, q.yzx + 33.33);
      float n = fract((q.x + q.y) * q.z);
      float edge = 1.0 - smoothstep(0.55 + 0.35 * n, 1.0, abs(tread.x));
      gl_FragColor = vec4(0.012, 0.011, 0.014, tread.y * 0.85 * edge);`,
  })
}

// Fuel burning on the road for five seconds. It leaves a scorched line.
export function createFireTrail() {
  return createGroundRibbon({
    capacity: 1200, lifetime: 20, fade: 4, premultiplied: true,
    fragment: `
      vec2 p = road * 3.0;
      float n = 0.5 + 0.25 * sin(p.x * 2.1 + 9.0 * now) + 0.25 * sin(p.y * 2.7 - 7.0 * now + 2.0 * sin(p.x));
      float tongue = 0.5 + 0.5 * sin(road.x * 7.3 + road.y * 5.1 + 3.0 * n + 5.0 * now);
      float edge = 1.0 - smoothstep(0.15 + 0.5 * tongue, 0.6 + 0.4 * tongue, abs(tread.x));
      float fire = tread.y * edge * (0.45 + 0.55 * n) * sqrt(max(0.0, 1.0 - age / 5.0));
      float scorch = 0.5 * tread.y * edge * smoothstep(4.0, 5.0, age);
      vec3 flame = mix(vec3(1.0, 0.12, 0.01), vec3(1.0, 0.5, 0.12), n * (1.0 - abs(tread.x)));
      gl_FragColor = vec4(flame * fire, scorch + 0.3 * fire);`,
  })
}
