import type { Scene } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { RoadSection } from './roads.ts'

export function createStreetHighlight(scene: Scene, ground: (x: number, z: number) => number) {
  const material = new LineMaterial({ color: 0xffc460, linewidth: 4, transparent: true, opacity: .94, depthWrite: false })
  let line: LineSegments2 | undefined

  function show(sections: RoadSection[]) {
    if (line) {
      scene.remove(line)
      line.geometry.dispose()
      line = undefined
    }
    if (!sections.length) return

    const positions = []
    for (const section of sections) {
      const [[x, z], [endX, endZ]] = section.points
      const dx = endX - x
      const dz = endZ - z
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 4))
      for (let step = 0; step < steps; step++) {
        for (const t of [step / steps, (step + 1) / steps]) {
          const px = x + dx * t
          const pz = z + dz * t
          positions.push(px, ground(px, pz) + .3, pz)
        }
      }
    }
    const geometry = new LineSegmentsGeometry().setPositions(positions)
    line = new LineSegments2(geometry, material)
    line.renderOrder = 5
    scene.add(line)
  }

  return {
    show,
    dispose() {
      show([])
      material.dispose()
    },
  }
}
