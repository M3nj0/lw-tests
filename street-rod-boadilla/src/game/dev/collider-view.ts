import * as THREE from 'three'
import { footprint, type Obstacle } from '../collision.ts'
import type { Drive } from '../course.ts'

const sides = 16
const capacity = 6000

// Development only. Draws the outline of the car, the obstacles around it and the last contact.
export function createColliderView(ground: (x: number, z: number) => number) {
  const positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
  const colors = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', colors)
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }))
  lines.name = 'Colliders'
  lines.frustumCulled = false
  lines.renderOrder = 900
  lines.visible = false
  const found: Obstacle[] = []
  const green = new THREE.Color(0x40ff70), white = new THREE.Color(0xffffff), red = new THREE.Color(0xff3020)
  let count = 0

  function line(ax: number, ay: number, az: number, bx: number, by: number, bz: number, color: THREE.Color) {
    if (count + 2 > capacity) return
    positions.setXYZ(count, ax, ay, az)
    positions.setXYZ(count + 1, bx, by, bz)
    for (let i = 0; i < 2; i++) colors.setXYZ(count++, color.r, color.g, color.b)
  }

  function obstacleLines({ ax, az, bx, bz, radius, base, bottom, top }: Obstacle) {
    for (const y of [base + bottom + .02, base + top]) {
      for (const [x, z] of ax === bx && az === bz ? [[ax, az]] : [[ax, az], [bx, bz]]) for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides, b = (i + 1) * 2 * Math.PI / sides
        line(x + radius * Math.cos(a), y, z + radius * Math.sin(a), x + radius * Math.cos(b), y, z + radius * Math.sin(b), green)
      }
      if (ax !== bx || az !== bz) line(ax, y, az, bx, y, bz, green)
    }
    line(ax, base + bottom, az, ax, base + top, az, green)
  }

  return {
    lines,
    show(on: boolean) { lines.visible = on },
    update(drive: Drive) {
      if (!lines.visible) return
      count = 0
      const { point: [x, z], heading, bodyY } = drive
      const cos = Math.cos(heading), sin = Math.sin(heading)
      const at = (ahead: number, right: number) => [x + ahead * cos - right * sin, z + ahead * sin + right * cos] as const
      found.length = 0
      for (const obstacle of drive.obstacles.near(x, z, 40, found)) obstacleLines(obstacle)
      const { length, width, bottom, top } = footprint
      const corners = [at(length, -width), at(length, width), at(-length, width), at(-length, -width)]
      for (const y of [bodyY + bottom, bodyY + top]) corners.forEach(([cx, cz], i) => {
        const [nx, nz] = corners[(i + 1) % 4]
        line(cx, y, cz, nx, y, nz, white)
      })
      const contact = drive.contacts[drive.contacts.length - 1]
      if (contact) {
        const { ahead, right, toAhead, toRight, normalAhead, normalRight } = contact
        const y = bodyY + .5, [px, pz] = at(ahead, right), [qx, qz] = at(toAhead, toRight)
        const [ex, ez] = at(ahead + normalAhead, right + normalRight)
        line(px, y, pz, ex, y, ez, red)
        line(px, y, pz, qx, y, qz, red)
        line(px, ground(px, pz), pz, px, y + 1, pz, red)
      }
      geometry.setDrawRange(0, count)
      positions.needsUpdate = colors.needsUpdate = true
    },
    dispose() {
      lines.removeFromParent()
      geometry.dispose()
      lines.material.dispose()
    },
  }
}
