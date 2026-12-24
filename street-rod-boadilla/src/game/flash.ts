import * as THREE from 'three'

const seconds = .18
const rest = 1

// A flash of light over the whole picture, drawn inside the scene. One explosion gives one,
// it is never brighter than 35% and never comes twice within a second.
export function createFlash() {
  const uniforms = { opacity: { value: 0 } }
  const geometry = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec2 place;
      void main() {
        place = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform float opacity;
      varying vec2 place;
      void main() {
        gl_FragColor = vec4(1.0, 0.93, 0.8, opacity * (1.0 - 0.45 * distance(place, vec2(0.5))));
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Flash'
  mesh.frustumCulled = false
  mesh.renderOrder = 1000
  mesh.visible = false
  let age = Infinity, peak = 0

  function clear() {
    age = Infinity
    mesh.visible = false
  }

  return {
    mesh, clear,
    flash(strength: number) {
      if (age < rest) return
      age = 0
      peak = uniforms.opacity.value = .35 * strength
      mesh.visible = true
    },
    advance(elapsed: number, reduced: boolean) {
      age += elapsed
      mesh.visible = !reduced && age < seconds
      if (mesh.visible) uniforms.opacity.value = peak * (1 - age / seconds) ** 2
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}

export type Flash = ReturnType<typeof createFlash>
