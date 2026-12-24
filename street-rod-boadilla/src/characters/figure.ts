import * as THREE from 'three'
import { skinnedAssembly, type Loft, type Piece, type Point } from './loft.ts'
import type { Pose } from './pose.ts'

// Everything that makes one character. Metres, Y up, facing +Z, with the character's left along +X.
export type Figure = {
  name: string
  height: number                             // in metres. The tables are drawn for `drawnHeight` and scaled to this
  drawnHeight: number
  detail: number                             // 1 draws the rings as they are, 2 rounds them with twice as many
  tone: number                               // multiplies every colour, to fit the light of the scene
  palette: Record<string, number>
  joints: Record<string, { parent?: string; at: Point }>
  scales?: Record<string, number>            // joints drawn larger or smaller, with everything they carry
  lofts: readonly Loft[]
  pieces: readonly Piece[]
  faces: Record<string, readonly string[]>   // the joints that show for each expression. All others of these joints hide
  soles: readonly { joint: string; at: Point }[]  // the points that can touch the ground
  tail?: readonly string[]                   // joints of the hair that swings, from the root to the tip
  tailTip?: Point
}

const degrees = Math.PI / 180
const hidden = 1e-4

export function buildFigure(figure: Figure) {
  const names = Object.keys(figure.joints)
  const tints = new Map(Object.entries(figure.palette).map(([name, hex]) => [name, new THREE.Color(hex).multiplyScalar(figure.tone)]))
  const assembly = skinnedAssembly(names, name => {
    const tint = tints.get(name)
    if (!tint) throw new Error(`${figure.name} has no colour called ${name}.`)
    return tint
  }, figure.detail)
  figure.lofts.forEach(assembly.loft)
  figure.pieces.forEach(assembly.piece)
  const geometry = assembly.finish()

  const group = new THREE.Group()
  group.name = figure.name
  const body = new THREE.Group()
  body.scale.setScalar(figure.height / figure.drawnHeight)
  group.add(body)
  const bones: Record<string, THREE.Bone> = {}
  for (const name of names) {
    const { parent, at } = figure.joints[name]
    const bone = bones[name] = new THREE.Bone()
    bone.name = name
    bone.rotation.order = 'ZXY'
    bone.position.set(...at)
    if (parent) {
      const from = figure.joints[parent].at
      bone.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2])
      bones[parent].add(bone)
    } else body.add(bone)
  }
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }))
  mesh.name = `${figure.name} body`
  // The pose moves the figure out of its bind bounds.
  mesh.frustumCulled = false
  body.add(mesh)
  body.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(names.map(name => bones[name])))

  for (const [name, scale] of Object.entries(figure.scales ?? {})) bones[name].scale.setScalar(scale)

  const switches = new Set(Object.values(figure.faces).flat())
  const sole = new THREE.Vector3()

  function setFace(name: string) {
    for (const joint of switches) bones[joint].scale.setScalar(figure.faces[name].includes(joint) ? 1 : hidden)
  }

  // Applies a pose and stands the figure on its lowest foot, `lift` metres above the ground.
  function setPose(pose: Pose) {
    for (const name of names) {
      if (figure.tail?.includes(name)) continue
      const [x, y, z] = pose.turns[name] ?? [0, 0, 0]
      bones[name].rotation.set(x * degrees, y * degrees, z * degrees)
    }
    body.position.y = 0
    group.updateMatrixWorld(true)
    let lowest = Infinity
    for (const { joint, at } of figure.soles) {
      const from = figure.joints[joint].at
      bones[joint].localToWorld(sole.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]))
      lowest = Math.min(lowest, group.worldToLocal(sole).y)
    }
    body.position.y = (pose.lift ?? 0) - lowest
    group.updateMatrixWorld(true)
  }

  setFace(Object.keys(figure.faces)[0])
  return {
    group, mesh, bones, setFace, setPose,
    triangles: geometry.attributes.position.count / 3,
    dispose() {
      group.removeFromParent()
      geometry.dispose()
      mesh.material.dispose()
      mesh.skeleton.dispose()
    },
  }
}

export type BuiltFigure = ReturnType<typeof buildFigure>
