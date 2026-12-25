import * as THREE from 'three'

export type Particle = {
  x: number; y: number; z: number      // world position at birth, metres
  vx: number; vy: number; vz: number   // world velocity at birth, m/s
  life: number                         // seconds, above zero
  age?: number                         // seconds already lived when emitted
  size: number; grow: number           // diameter at birth and at death, metres
  r: number; g: number; b: number      // linear colour
  alpha: number                        // peak opacity or peak intensity
  drag?: number                        // 1/s
  lift?: number                        // vertical acceleration, m/s², positive rises
  shape?: 0 | 1 | 2 | 3                // puff, streak, disc or leaf
  glow?: number                        // 0 lit and blended, 1 unlit and additive
  spin?: number                        // rad/s
}

const stride = 20

const vertexShader = `
  attribute vec4 a0, a1, a2, a3, a4;
  uniform float time;
  uniform vec3 wind, sunDirection;
  varying vec2 disc, facing;
  varying vec4 tint, look;
  varying vec3 sunView;
  varying float depth;
  void main() {
    float t = time - a0.w, f = t / a1.w;
    float size = a2.x, grow = a2.y, drag = a2.z, lift = a2.w;
    float shape = a4.x, seed = a4.z;
    disc = position.xy;
    tint = a3;
    look = vec4(shape, a4.y, seed, f);
    sunView = (viewMatrix * vec4(sunDirection, 0.0)).xyz;
    if (t < 0.0 || f >= 1.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    // Closed-form motion. Smoke that has lost its own speed drifts with the wind.
    float fade = drag > 0.001 ? exp(-drag * t) : 1.0;
    float k = drag > 0.001 ? (1.0 - fade) / drag : t;
    vec3 center = a0.xyz + a1.xyz * k + wind * (t - k) * step(0.001, drag) + vec3(0.0, 0.5 * lift * t * t, 0.0);
    float diameter = mix(size, grow, 1.0 - (1.0 - f) * (1.0 - f));
    vec4 mv = viewMatrix * vec4(center, 1.0);
    vec2 offset;
    if (shape > 0.5 && shape < 1.5) {
      // Only the motion across the view stretches a streak.
      vec2 motion = (viewMatrix * vec4(a1.xyz * fade + vec3(0.0, lift * t, 0.0), 0.0)).xy;
      float speed = length(motion);
      vec2 along = speed > 0.001 ? motion / speed : vec2(0.0, 1.0);
      offset = along * position.y * max(diameter, speed * 0.035) + vec2(along.y, -along.x) * position.x * diameter;
    } else {
      float angle = seed * 6.283 + a4.w * t;
      // A leaf turns over as it falls, so it shows its edge now and then.
      vec2 plane = shape > 2.5 ? position.xy * vec2(sin(seed * 40.0 + (4.0 + 5.0 * seed) * t), 1.0) : position.xy;
      offset = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * plane * diameter;
    }
    facing = offset / diameter;
    mv.xy += offset * 0.5;
    depth = -mv.z;
    gl_Position = projectionMatrix * mv;
    // Pull the depth test towards the camera, so the road does not slice low puffs.
    // A disc is a flash of light. It tests at 40% of its distance, so it also draws over nearer bodywork.
    mv.z += shape > 1.5 && shape < 2.5 ? depth * 0.6 : min(min(diameter * 1.5, 1.0), depth * 0.5);
    vec4 front = projectionMatrix * mv;
    gl_Position.z = front.z / front.w * gl_Position.w;
  }`

const fragmentShader = `
  #include <common>
  uniform vec3 sun, ambient;
  varying vec2 disc, facing;
  varying vec4 tint, look;
  varying vec3 sunView;
  varying float depth;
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
  float fbm(vec2 p) {
    return (noise(p) * 0.5 + noise(p * 2.03 + 17.0) * 0.25 + noise(p * 4.01 + 41.0) * 0.125) / 0.875;
  }
  void main() {
    float shape = look.x, glow = look.y, seed = look.z, f = look.w;
    float radius = length(disc), density, opacity;
    if (shape < 0.5) {
      // Raise the threshold with age so a puff breaks into wisps.
      float n = fbm(disc * 2.2 + seed * 37.0 + vec2(0.0, -f * 0.6));
      float e = mix(0.15, 0.8, f);
      density = (1.0 - smoothstep(0.35, 1.0, radius)) * smoothstep(e, e + 0.3, n + 0.35);
      opacity = density * smoothstep(0.0, 0.08, f) * pow(1.0 - f, 1.5);
    } else if (shape < 1.5) {
      density = (1.0 - abs(disc.x)) * (1.0 - smoothstep(0.2, 1.0, abs(disc.y)));
      opacity = density * (1.0 - f);
    } else if (shape > 2.5) {
      // Pointed at both ends, with a rib.
      float blade = 0.52 * (1.0 - disc.y * disc.y);
      density = 1.0 - smoothstep(blade - 0.1, blade, abs(disc.x));
      opacity = density * (1.0 - smoothstep(0.85, 1.0, f));
    } else {
      density = pow(1.0 - min(radius, 1.0), 2.0);
      opacity = density * (1.0 - f);
    }
    opacity *= tint.a * smoothstep(0.6, 2.5, depth);
    if (opacity < 0.002) discard;
    vec3 color;
    if (glow > 0.5) {
      float heat = density * (1.0 - f);
      color = shape < 0.5 ? mix(tint.rgb * vec3(1.0, 0.35, 0.1), tint.rgb * 2.4, heat) : tint.rgb * 2.0;
    } else {
      vec3 normal = vec3(facing, sqrt(max(0.0, 1.0 - dot(facing, facing))));
      float wrap = shape > 2.5 ? (0.45 + 0.5 * fract(seed * 7.3)) * (0.7 + 0.3 * smoothstep(0.02, 0.12, abs(disc.x))) : 0.5 + 0.5 * dot(normal, sunView);
      // Same diffuse scale as the lit materials around the smoke.
      color = tint.rgb * RECIPROCAL_PI * (ambient + sun * wrap);
    }
    color = linearToOutputTexel(vec4(color, 1.0)).rgb;
    gl_FragColor = vec4(color * opacity, opacity * (1.0 - glow));
  }`

// Every particle is written once at birth and the shader moves it from its age.
// A full pool overwrites the oldest particle, so the memory and the draw stay bounded.
export function createParticles(capacity = 2048) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride)
  buffer.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < 5; i++) geometry.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4))
  const uniforms = {
    time: { value: 0 },
    wind: { value: new THREE.Vector3(.8, 0, .35) },
    sunDirection: { value: new THREE.Vector3(0, 1, 0) },
    sun: { value: new THREE.Color(2, 2, 2) },
    ambient: { value: new THREE.Color(1, 1, 1) },
  }
  // Premultiplied output with zero alpha adds light and with full alpha covers,
  // so smoke, flames and sparks share this material and one draw call.
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Particles'
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  let time = 0, next = 0, emitted = 0

  function clear() {
    time = next = emitted = 0
    uniforms.time.value = 0
    geometry.instanceCount = 0
    mesh.visible = false
    buffer.clearUpdateRanges()
  }
  clear()

  return {
    mesh, clear,
    emit(particle: Particle) {
      const { x, y, z, vx, vy, vz, life, age = 0, size, grow, r, g, b, alpha,
        drag = 0, lift = 0, shape = 0, glow = 0, spin = 0 } = particle
      const start = next * stride
      const data = buffer.array
      data[start] = x
      data[start + 1] = y
      data[start + 2] = z
      data[start + 3] = time - age
      data[start + 4] = vx
      data[start + 5] = vy
      data[start + 6] = vz
      data[start + 7] = life
      data[start + 8] = size
      data[start + 9] = grow
      data[start + 10] = drag
      data[start + 11] = lift
      data[start + 12] = r
      data[start + 13] = g
      data[start + 14] = b
      data[start + 15] = alpha
      data[start + 16] = shape
      data[start + 17] = glow
      data[start + 18] = Math.random()
      data[start + 19] = spin
      // One dirty range per draw. Upload everything only if the cursor wraps first.
      const dirty = buffer.updateRanges[0]
      if (!dirty) buffer.addUpdateRange(start, stride)
      else if (start === 0) {
        dirty.start = 0
        dirty.count = data.length
      } else dirty.count = Math.max(dirty.count, start + stride - dirty.start)
      buffer.needsUpdate = true
      emitted++
      next = (next + 1) % capacity
      geometry.instanceCount = Math.min(capacity, emitted)
      mesh.visible = true
    },
    advance(seconds: number) {
      time += seconds
      uniforms.time.value = time
    },
    setLighting(sunDirection: THREE.Vector3, sun: THREE.Color, ambient: THREE.Color) {
      uniforms.sunDirection.value.copy(sunDirection).normalize()
      uniforms.sun.value.copy(sun)
      uniforms.ambient.value.copy(ambient)
    },
    stats() {
      let live = 0
      for (let i = 0; i < geometry.instanceCount; i++) {
        const start = i * stride
        if (time - buffer.array[start + 3] < buffer.array[start + 7]) live++
      }
      return { capacity, live, emitted }
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export type Particles = ReturnType<typeof createParticles>
