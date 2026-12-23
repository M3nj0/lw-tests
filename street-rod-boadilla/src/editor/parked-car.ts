import { BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three'
import { createRallyCar } from '../rally-car.ts'

// First marked diagonal space behind the Track 1 crossing, nose toward the road.
export function parkedRallyCar(ground: (x: number, z: number) => number) {
  const { group, wheels } = createRallyCar()
  const x = 883.87984, z = 70.32755
  const back = new Vector3(-1.621, 0, 4.46).normalize()
  const right = new Vector3(back.z, 0, -back.x)
  const slope = (v: Vector3) => (ground(x + v.x, z + v.z) - ground(x - v.x, z - v.z)) / 2
  back.y = slope(back)
  right.y = slope(right)
  group.position.set(x, ground(x, z), z)
  group.up.crossVectors(back, right).normalize()
  group.lookAt(back.add(group.position))
  for (const { pivot } of wheels) {
    const contact = group.localToWorld(pivot.position.clone().setY(0))
    pivot.position.y += (ground(contact.x, contact.z) - contact.y) / group.up.y
  }
  // A soft contact shadow follows the pavement even outside the sun shadow map.
  const plane = new PlaneGeometry(2.16, 4.42, 12, 16).rotateX(-Math.PI / 2)
  const vertices = plane.attributes.position
  const colors = new BufferAttribute(new Float32Array(vertices.count * 4), 4)
  for (let i = 0; i < vertices.count; i++) {
    const point = new Vector3().fromBufferAttribute(vertices, i)
    const edge = Math.max(Math.abs(point.x) / 1.08, Math.abs(point.z) / 2.21)
    colors.setXYZW(i, 0, 0, 0, Math.min(.54, (1 - edge) * 2))
    group.localToWorld(point)
    vertices.setY(i, (ground(point.x, point.z) - point.y + .012) / group.up.y)
  }
  plane.setAttribute('color', colors)
  group.add(new Mesh(plane, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })))
  return group
}
