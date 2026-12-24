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
  pelvis?: string                            // the joint a pose moves with `sway`
  legs?: readonly { thigh: string; shin: string; foot: string }[]  // straight down in the bind pose. They keep their feet in place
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
  const pelvis = figure.pelvis ? bones[figure.pelvis] : undefined
  const pelvisHome = pelvis?.position.clone()
  const legs = (figure.legs ?? []).map(({ thigh, shin, foot }) => ({
    thigh: bones[thigh], shin: bones[shin], foot: bones[foot], name: foot, twist: thigh,
    upper: bones[shin].position.length(), lower: bones[foot].position.length(),
    ankle: new THREE.Vector3(), flat: new THREE.Quaternion(), ground: 0,
  }))
  const reach = new THREE.Vector3(), bent = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(1, 0, 0)
  const swing = new THREE.Quaternion(), twist = new THREE.Quaternion(), frame = new THREE.Quaternion(), knee = new THREE.Quaternion()

  // The legs of the pose say where the feet stand, with the pelvis level. Then the pelvis moves and turns,
  // and each leg bends to keep its foot there. Without this the body would hang from a fixed pelvis.
  function plant(pose: Pose) {
    if (!pelvis || !pelvisHome) return
    const turned = pelvis.quaternion.clone()
    pelvis.quaternion.identity()
    pelvis.position.copy(pelvisHome)
    group.updateMatrixWorld(true)
    for (const leg of legs) {
      const [x, y, z] = pose.steps?.[leg.name] ?? [0, 0, 0]
      body.worldToLocal(leg.foot.getWorldPosition(leg.ankle)).add(reach.set(x, y, z))
      leg.foot.getWorldQuaternion(leg.flat)
      const footing = pose.feet?.[leg.name]
      leg.ground = footing ? footing.at[1] + (footing.lift ?? 0) : 0
      if (footing) {
        twist.setFromAxisAngle(up, footing.yaw * degrees)
        leg.ankle.applyQuaternion(twist).add(reach.set(footing.at[0], leg.ground, footing.at[2]))
        leg.flat.premultiply(twist)
      }
    }
    const [x, y, z] = pose.sway ?? [0, 0, 0]
    pelvis.quaternion.copy(turned)
    pelvis.position.set(pelvisHome.x + x, pelvisHome.y + y, pelvisHome.z + z)
    group.updateMatrixWorld(true)
    pelvis.getWorldQuaternion(frame)
    for (const leg of legs) {
      pelvis.worldToLocal(body.localToWorld(reach.copy(leg.ankle))).sub(leg.thigh.position)
      const { upper, lower } = leg
      const far = THREE.MathUtils.clamp(reach.length(), Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4)
      const flex = Math.PI - Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - far * far) / (2 * upper * lower), -1, 1))
      // Where the ankle is from the hip with the thigh straight down and the knee bent.
      twist.setFromAxisAngle(up, (pose.turns[leg.twist]?.[1] ?? 0) * degrees)
      bent.set(0, -upper - lower * Math.cos(flex), -lower * Math.sin(flex)).applyQuaternion(twist).normalize()
      leg.thigh.quaternion.copy(swing.setFromUnitVectors(bent, reach.normalize())).multiply(twist)
      leg.shin.quaternion.copy(knee.setFromAxisAngle(across, flex))
      // The sole stays as flat as the pose left it.
      leg.foot.quaternion.copy(frame).multiply(leg.thigh.quaternion).multiply(knee).invert().multiply(leg.flat)
    }
  }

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
    plant(pose)
    group.updateMatrixWorld(true)
    let lowest = Infinity
    for (const { joint, at } of figure.soles) {
      const from = figure.joints[joint].at
      bones[joint].localToWorld(sole.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]))
      // Each foot stands on its own ground, which matters on a kerb.
      const ground = legs.find(leg => leg.name === joint)?.ground ?? 0
      lowest = Math.min(lowest, group.worldToLocal(sole).y - ground * body.scale.y)
    }
    body.position.y = (pose.lift ?? 0) * body.scale.y - lowest
    group.updateMatrixWorld(true)
  }

  setFace(Object.keys(figure.faces)[0])
  return {
    group, mesh, bones, setFace, setPose,
    scale: figure.height / figure.drawnHeight,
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
