import * as THREE from 'three'
import type { Track, TrackPoint } from './track.ts'

const spacing = 12
const elevation = .5
const tip: TrackPoint = [0, 1]
const notch: TrackPoint = [0, .35]
const left: TrackPoint = [-1, -.4]
const innerLeft: TrackPoint = [-.67, -.65]
const right: TrackPoint = [1, -.4]
const innerRight: TrackPoint = [.67, -.65]
const footprint = [tip, left, innerLeft, tip, innerLeft, notch,
  tip, notch, innerRight, tip, innerRight, right]

export function createTrackArrows(track: Track, ground: (x: number, z: number) => number) {
  const positions: number[] = []
  for (const leg of track.legs) {
    const count = Math.max(1, Math.ceil(leg.lengthMeters / spacing))
    for (let i = 0; i < count; i++) {
      const { point: [x, z], direction: [dx, dz] } = leg.sample(leg.lengthMeters * (i + .5) / count)
      for (const [across, ahead] of footprint) {
        const px = x + dx * ahead - dz * across
        const pz = z + dz * ahead + dx * across
        positions.push(px, ground(px, pz) + elevation, pz)
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const material = new THREE.MeshBasicMaterial({ color: 0xffe6aa, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = `Track arrows: ${track.name}`
  return mesh
}
