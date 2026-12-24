import * as THREE from 'three'

export type Ball = {
  x: number; y: number; z: number      // centre, metres
  radius: number                       // metres at full size
  life?: number                        // seconds
  rise?: number                        // m/s
  vx?: number; vz?: number             // m/s at the start
}

const noise = `
  float hash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float value(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`

const vertexShader = `
  uniform float age, life, seed, radius;
  varying float swell, depth;
  varying vec3 at, facing, towards;
  ${noise}
  void main() {
    at = position * 1.6 + seed + vec3(0.0, -1.2 * age, 0.0);
    swell = value(at) * 0.67 + value(at * 2.1) * 0.33;
    float size = radius * (1.0 - exp(-age / 0.1)) * (1.0 + 0.25 * age / life);
    vec4 mv = modelViewMatrix * vec4(position * size * (0.6 + 0.75 * swell), 1.0);
    facing = normalMatrix * position;
    towards = -mv.xyz;
    depth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`

const fragmentShader = `
  #include <common>
  uniform float age, life;
  varying float swell, depth;
  varying vec3 at, facing, towards;
  ${noise}
  void main() {
    float f = age / life;
    // Finer noise than the shape has, so the surface boils.
    float n = swell * 0.6 + value(at * 3.7) * 0.28 + value(at * 8.1) * 0.12;
    float heat = clamp(0.6 + 0.6 * exp(-age / 0.07) - 0.75 * f + 2.4 * (n - 0.5), 0.0, 1.0);
    vec3 color = mix(vec3(0.03), vec3(0.7, 0.12, 0.02), smoothstep(0.12, 0.3, heat));
    color = mix(color, vec3(1.7, 0.55, 0.06), smoothstep(0.3, 0.6, heat));
    color = mix(color, vec3(2.4, 1.7, 0.7), smoothstep(0.68, 0.95, heat));
    float rim = max(0.0, dot(normalize(facing), normalize(towards)));
    float opacity = smoothstep(0.0, 0.5, rim) * (1.0 - smoothstep(0.75, 1.0, f)) * smoothstep(0.6, 2.5, depth);
    // It breaks into shreds instead of fading as a whole.
    float torn = 1.1 * smoothstep(0.3, 1.0, f);
    opacity *= smoothstep(torn - 0.2, torn, n + 0.12);
    if (opacity < 0.002) discard;
    color = linearToOutputTexel(vec4(color, 1.0)).rgb;
    // Hot areas add light and soot covers.
    gl_FragColor = vec4(color * opacity, opacity * (1.0 - 0.6 * smoothstep(0.3, 0.8, heat)));
  }`

// Rolling balls of fire: spheres pushed out of shape by moving noise, from white-hot to a ball of soot.
export function createFireballs(count = 3) {
  const group = new THREE.Group()
  group.name = 'Fireballs'
  const geometry = new THREE.IcosahedronGeometry(1, 12)
  const balls = Array.from({ length: count }, () => {
    const uniforms = { age: { value: 0 }, life: { value: 1 }, seed: { value: 0 }, radius: { value: 1 } }
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, fog: false, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.visible = false
    mesh.frustumCulled = false
    // Before the particles, so sparks and flames stay in front.
    mesh.renderOrder = 9
    group.add(mesh)
    return { mesh, uniforms, material, rise: 0, vx: 0, vz: 0 }
  })

  return {
    group,
    ignite({ x, y, z, radius, life = 1.2, rise = 2, vx = 0, vz = 0 }: Ball) {
      const ball = balls.find(({ mesh }) => !mesh.visible)
        ?? balls.reduce((oldest, other) => other.uniforms.age.value > oldest.uniforms.age.value ? other : oldest)
      ball.mesh.position.set(x, y, z)
      ball.mesh.visible = true
      Object.assign(ball, { rise, vx, vz })
      ball.uniforms.age.value = 0
      ball.uniforms.life.value = life
      ball.uniforms.radius.value = radius
      ball.uniforms.seed.value = Math.random() * 50
    },
    advance(seconds: number) {
      for (const { mesh, uniforms: { age, life }, rise, vx, vz } of balls) {
        if (!mesh.visible) continue
        // Exact travel of a speed that dies away as exp(-t / 2).
        const slide = 2 * (Math.exp(-age.value / 2) - Math.exp(-(age.value + seconds) / 2))
        mesh.position.x += vx * slide
        mesh.position.y += rise * seconds
        mesh.position.z += vz * slide
        age.value += seconds
        if (age.value >= life.value) mesh.visible = false
      }
    },
    clear() { for (const { mesh } of balls) mesh.visible = false },
    dispose() {
      group.removeFromParent()
      geometry.dispose()
      for (const { material } of balls) material.dispose()
    },
  }
}

export type Fireballs = ReturnType<typeof createFireballs>
