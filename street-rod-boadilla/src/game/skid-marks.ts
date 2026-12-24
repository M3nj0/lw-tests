import * as THREE from 'three'
import type { Drive } from './course.ts'
import { foldedDrop, foldedReach } from './dynamics.ts'
import { surfaces } from './surfaces.ts'

// Enough for all four wheels at 120 Hz throughout the eight-second fade.
const capacity = 4096
const lifetime = 8
const halfWidth = .11

export function createSkidMarks() {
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
    uniforms: { now, lifetime: { value: lifetime } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: `
      attribute vec3 trace;
      uniform float now, lifetime;
      varying vec2 tread, road;
      void main() {
        float fade = 1.0 - smoothstep(lifetime - 3.0, lifetime, now - trace.y);
        tread = vec2(trace.x, trace.z * fade);
        road = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 tread, road;
      void main() {
        float width = abs(tread.x);
        float edge = 1.0 - smoothstep(0.72, 1.0, width);
        float groove = smoothstep(0.01, 0.1, abs(width - 0.38));
        float grain = fract(dot(floor(road * 70.0), vec2(0.7549, 0.5698)));
        float alpha = tread.y * edge * (0.32 + 0.15 * groove + 0.12 * grain);
        gl_FragColor = vec4(0.005, 0.004, 0.004, alpha);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  const previous = Array.from({ length: 4 }, () => new Float32Array(12))
  let next = 0, lastMark = 0

  function clear() {
    mesh.visible = false
    next = 0
    geometry.setDrawRange(0, 0)
    for (const pair of previous) pair.fill(0)
    buffer.clearUpdateRanges()
  }
  clear()

  function update(car: Drive) {
    now.value = car.activeTime
    if (mesh.visible && now.value - lastMark >= lifetime) clear()
    const dx = Math.cos(car.heading), dz = Math.sin(car.heading)
    for (let i = 0; i < car.wheels.length; i++) {
      const { ahead, skid, contact, recovering, load, surface } = car.wheels[i]
      // A folded front wheel lies outside its usual track.
      const reach = ahead > 0 ? foldedReach * car.frontDrop / foldedDrop : 0
      const right = car.wheels[i].right + Math.sign(car.wheels[i].right) * reach
      const pair = previous[i]
      if (car.airborne || !contact || recovering || !load || skid < .08 || surfaces[surface].loose) {
        pair[5] = 0
        continue
      }
      const x = car.point[0] + ahead * dx - right * dz
      const z = car.point[1] + ahead * dz + right * dx
      const yaw = car.heading - (ahead > 0 ? car.steering : 0)
      const wx = -halfWidth * Math.sin(yaw), wz = halfWidth * Math.cos(yaw)
      const left = car.ground(x - wx, z - wz), rightY = car.ground(x + wx, z + wz)
      if (!Number.isFinite(left + rightY) || left === -50 || rightY === -50) {
        pair[5] = 0
        continue
      }
      // Reuse the exact previous cross section so bends have no seams.
      const distance = Math.hypot(x - wx - pair[0], z - wz - pair[2])
      if (pair[5] && distance < .12) continue
      const join = pair[5] && distance < 1
      const start = next * 24
      if (join) buffer.array.set(pair, start)
      pair.set([x - wx, left + .012, z - wz, -1, now.value, skid,
        x + wx, rightY + .012, z + wz, 1, now.value, skid])
      if (!join) continue
      buffer.array.set(pair, start + 12)
      // Physics can take many steps between renders. Keep one dirty range,
      // uploading the full buffer only if it wraps before the next draw.
      const dirty = buffer.updateRanges[0]
      if (!dirty) buffer.addUpdateRange(start, 24)
      else if (start === 0) {
        dirty.start = 0
        dirty.count = buffer.array.length
      } else dirty.count = Math.max(dirty.count, start + 24 - dirty.start)
      buffer.needsUpdate = true
      geometry.drawRange.count = Math.min(capacity * 6, geometry.drawRange.count + 6)
      mesh.visible = true
      lastMark = now.value
      next = (next + 1) % capacity
    }
  }

  return {
    mesh, update, clear,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
