import * as THREE from 'three'

const kinds = { ring: 0, glow: 1, scorch: 2, pool: 3 } as const
export type DecalKind = keyof typeof kinds

const vertexShader = `
  attribute vec4 a0, a1;
  attribute vec2 a2;
  uniform float time;
  varying vec2 disc;
  varying vec4 look;
  void main() {
    float t = time - a0.w, f = t / a1.w, kind = a2.x;
    disc = position.xy;
    look = vec4(kind, f, a2.y, t);
    if (t < 0.0 || f >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // a1.xy is the slope of the ground along x and z.
    vec2 flat_ = position.xy * a1.z * (kind < 0.5 ? sqrt(f) : kind > 2.5 ? 0.12 + 0.88 * (1.0 - exp(-t / 5.0)) : 1.0);
    vec4 mv = viewMatrix * vec4(a0.xyz + vec3(flat_.x, dot(flat_, a1.xy) + 0.02, flat_.y), 1.0);
    gl_Position = projectionMatrix * mv;
    // The road is not flat. Test the depth a little closer to the camera, so it does not cut the decal.
    mv.z += min(kind > 1.5 ? 0.35 : 1.0, -mv.z * 0.4);
    vec4 front = projectionMatrix * mv;
    gl_Position.z = front.z / front.w * gl_Position.w;
  }`

const fragmentShader = `
  #include <common>
  varying vec2 disc;
  varying vec4 look;
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  void main() {
    float kind = look.x, f = look.y, radius = length(disc);
    float n = noise(disc * 5.0 + look.z * 40.0) * 0.65 + noise(disc * 12.0 + look.z * 40.0) * 0.35;
    vec3 color;
    float opacity, cover;
    if (kind < 0.5) {
      float width = mix(0.3, 0.08, f);
      opacity = (1.0 - smoothstep(1.0 - 0.4 * width, 1.0, radius)) * smoothstep(1.0 - width, 1.0 - 0.4 * width, radius) * (1.0 - f) * (0.4 + 0.6 * n);
      color = vec3(0.9, 0.72, 0.5);
      cover = 0.3;
    } else if (kind < 1.5) {
      opacity = pow(max(0.0, 1.0 - radius), 1.5) * (1.0 - f);
      color = vec3(1.6, 0.75, 0.25);
      cover = 0.0;
    } else if (kind > 2.5) {
      // A film with a crooked edge and a dull shine of the sky.
      opacity = 0.8 * (1.0 - smoothstep(0.7, 0.8, radius + 0.5 * (n - 0.5))) * (1.0 - smoothstep(0.97, 1.0, f));
      color = mix(vec3(0.02, 0.018, 0.016), vec3(0.22, 0.2, 0.24), 0.55 * smoothstep(0.5, 0.75, noise(disc * 3.0 + look.z * 17.0)));
      cover = 1.0;
    } else {
      opacity = 0.75 * (1.0 - smoothstep(0.35, 1.0, radius + 0.55 * (n - 0.5))) * min(1.0, look.w / 0.3) * (1.0 - smoothstep(0.95, 1.0, f));
      color = vec3(0.012);
      cover = 1.0;
    }
    if (opacity < 0.002) discard;
    color = linearToOutputTexel(vec4(color, 1.0)).rgb;
    gl_FragColor = vec4(color * opacity, opacity * cover);
  }`

const missing = -50

// Marks and light on the ground. Each one is written once and the shader ages it.
export function createGroundDecals(ground: (x: number, z: number) => number, capacity = 8) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const places = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const shapes = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  const looks = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2)
  geometry.setAttribute('a0', places)
  geometry.setAttribute('a1', shapes)
  geometry.setAttribute('a2', looks)
  const uniforms = { time: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader, side: THREE.DoubleSide,
    transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ground decals'
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  let next = 0, last = 0

  function clear() {
    next = last = 0
    uniforms.time.value = 0
    geometry.instanceCount = 0
    mesh.visible = false
  }
  clear()

  return {
    mesh, clear,
    stamp(kind: DecalKind, x: number, z: number, radius: number, life: number) {
      const reach = Math.min(1, radius / 2)
      const [here, east, south] = [ground(x, z), ground(x + reach, z), ground(x, z + reach)]
      if (![here, east, south].every(height => Number.isFinite(height) && height !== missing)) return
      const time = uniforms.time.value
      places.setXYZW(next, x, here, z, time)
      shapes.setXYZW(next, (east - here) / reach, (south - here) / reach, radius, life)
      looks.setXY(next, kinds[kind], Math.random())
      for (const attribute of [places, shapes, looks]) attribute.needsUpdate = true
      next = (next + 1) % capacity
      geometry.instanceCount = Math.min(capacity, Math.max(geometry.instanceCount, next || capacity))
      last = Math.max(last, time + life)
      mesh.visible = true
    },
    advance(seconds: number) {
      if (!mesh.visible) return
      uniforms.time.value += seconds
      if (uniforms.time.value >= last) clear()
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export type GroundDecals = ReturnType<typeof createGroundDecals>
