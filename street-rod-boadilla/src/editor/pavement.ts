import * as THREE from 'three'

export function createPavementMaterial() {
  const material = new THREE.MeshLambertMaterial({ color: 0x746f6a, side: THREE.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec2 pavementPoint;\n${shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\npavementPoint = position.xz;',
    )}`
    shader.fragmentShader = `
      varying vec2 pavementPoint;

      float pavementHash(vec2 tile) {
        vec3 h = fract(vec3(tile.xyx) * vec3(0.1031, 0.1030, 0.0973));
        h += dot(h, h.yxz + 31.32);
        return fract((h.x + h.y) * h.z);
      }

      float pavementNoise(vec2 point) {
        vec2 cell = floor(point);
        vec2 u = smoothstep(vec2(0.0), vec2(1.0), fract(point));
        return mix(mix(pavementHash(cell), pavementHash(cell + vec2(1.0, 0.0)), u.x),
          mix(pavementHash(cell + vec2(0.0, 1.0)), pavementHash(cell + vec2(1.0, 1.0)), u.x), u.y);
      }

      ${shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        float pixelSpan = length(fwidth(pavementPoint));
        float grain = (pavementNoise(pavementPoint * 13.0) - 0.5)
          * (1.0 - smoothstep(0.05, 0.24, pixelSpan));
        float variation = (pavementNoise(pavementPoint * 0.61) - 0.5) * 0.07
          + (pavementNoise(pavementPoint * 0.08) - 0.5) * 0.09;
        diffuseColor.rgb *= 1.0 + variation + 0.12 * grain;
      `)}
    `
  }
  return material
}
