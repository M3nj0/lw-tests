import * as THREE from 'three'
import type { Elevation } from './corridor-profile.ts'
import { corridorSurfaceAt, type CorridorSurfaces } from './corridor-surfaces.ts'
import type { Point } from './roads.ts'
import { keepsFurniture } from './standing.ts'

export type FixtureAnimation = (seconds: number) => void
// A granite bollard that the game can knock about. The group stands at its foot, and moving it moves the whole stone.
export type Bollard = { corridor: string; point: Point; model: THREE.Group }
// The stone itself, for whoever builds something of the same shape. It is a little thinner at the top.
export const bollardSize = { radius: .15, height: .64 }
// Anything else upright that a corridor draws and a car can hit. The model stands at its foot, like that of a bollard.
// Its parts are marked in `userData.part`: the plate of a sign, the head of a lamp and the glass in it.
export type Fixture = { kind: 'sign' | 'lamppost' | 'tallLamp' | 'mast' | 'plinth' | 'youngTree'; point: Point; radius: number; height: number; model: THREE.Object3D; crown?: number }

// The corridors trace the edge of the road closely, and a few signs of the survey fall just inside it. They stand beside the road.
export function besideAsphalt(surfaces: CorridorSurfaces, [x, z]: Point): Point {
  if (corridorSurfaceAt(surfaces, x, z) !== 'asphalt') return [x, z]
  let best: Point = [x, z], nearest = Infinity
  for (const ring of surfaces.asphalt) for (const [i, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(i + 1) % ring.length], dx = bx - ax, dz = bz - az
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    const px = ax + t * dx, pz = az + t * dz, distance = Math.hypot(px - x, pz - z)
    if (distance >= nearest || !distance) continue
    const beyond = 1 + .4 / distance, spot: Point = [x + (px - x) * beyond, z + (pz - z) * beyond]
    if (corridorSurfaceAt(surfaces, ...spot) === 'asphalt') continue
    nearest = distance
    best = spot
  }
  return best
}

export function removeOverlappingRoadFurniture(model: THREE.Group, surfaces: CorridorSurfaces | undefined, roundabout: Point, continuations: CorridorSurfaces[] = []) {
  const matrix = new THREE.Matrix4()
  const color = new THREE.Color()
  model.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || !object.instanceColor) return
    let remaining = 0
    for (let index = 0; index < object.count; index++) {
      object.getMatrixAt(index, matrix)
      object.getColorAt(index, color)
      if (!keepsFurniture({ nacedero: surfaces, roundabout, bands: continuations }, color.getHex(), matrix.elements)) continue
      if (remaining !== index) {
        object.setMatrixAt(remaining, matrix)
        object.setColorAt(remaining, color)
      }
      remaining++
    }
    if (remaining === object.count) return
    object.count = remaining
    object.instanceMatrix.needsUpdate = true
    object.instanceColor.needsUpdate = true
    object.computeBoundingSphere()
  })
}

export function createJunctionFixtures(surfaces: CorridorSurfaces, ground: Elevation, animations?: FixtureAnimation[], bollards?: Omit<Bollard, 'corridor'>[], fixtures?: Fixture[]) {
  const group = new THREE.Group()
  const steel = new THREE.MeshLambertMaterial({ color: 0x87908d })
  const attach = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  // A model of its own for something that a car can knock about, with its foot at the origin.
  const stand = (kind: Fixture['kind'], [x, z]: Point, radius: number, height: number, parts: [mesh: THREE.Mesh, y: number, part?: string][]) => {
    const model = new THREE.Group()
    model.name = kind
    model.position.set(x, ground(x, z), z)
    for (const [mesh, y, part] of parts) {
      model.add(attach(mesh, mesh.position.x, y, mesh.position.z))
      mesh.userData.part = part
    }
    group.add(model)
    fixtures?.push({ kind, point: [x, z], radius, height, model })
  }
  const flag = surfaces.flagRoundabout
  if (flag) {
    const [x, z] = flag.pole
    const y = ground(x, z)
    const base = new THREE.MeshLambertMaterial({ color: 0xb7a58a })
    const block = attach(new THREE.Mesh(new THREE.BoxGeometry(1.75, .32, 1.75), base), x, y + .14, z)
    const pole = attach(new THREE.Mesh(new THREE.CylinderGeometry(.076, .17, 18, 12), steel), x, y + 9.16, z)
    fixtures?.push({ kind: 'plinth', point: [x, z], radius: .95, height: .3, model: block }, { kind: 'mast', point: [x, z], radius: .17, height: 18, model: pole })
    const colors = [new THREE.Color(0xad2333), new THREE.Color(0xe9b933)]
    const positions: number[] = []
    const tints: number[] = []
    const bands = [0, .74, 2.22, 2.96]
    const clothWidth = 4.65
    const hoist = .07
    const edge = (u: number, v: number) => [
      clothWidth * u + hoist,
      17.88 - v - .71 * u + .22 * Math.sin(u * 7.7),
      -.61 * u + Math.sin(u * 9.93) * u * .34 + .084 * Math.sin(v * 1.6) * u,
    ]
    for (let i = 0; i < bands.length - 1; i++) {
      for (let j = 0; j < 20; j++) {
        const a = edge(j / 20, bands[i])
        const b = edge((j + 1) / 20, bands[i])
        const c = edge((j + 1) / 20, bands[i + 1])
        const d = edge(j / 20, bands[i + 1])
        for (const point of [a, d, b, d, c, b]) {
          positions.push(...point)
          tints.push(...colors[i % 2].toArray())
        }
      }
    }
    const cloth = new THREE.BufferGeometry()
    const vertices = new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)
    cloth.setAttribute('position', vertices)
    cloth.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3))
    cloth.computeVertexNormals()
    cloth.computeBoundingSphere()
    // Include the moving edge in the culling bounds.
    cloth.boundingSphere!.radius += 1
    const fabric = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))
    fabric.name = 'Spanish flag cloth'
    attach(fabric, x, y + .16, z)
    animations?.push(seconds => {
      const gust = .43 + .19 * Math.sin(seconds * 1.35)
      for (let i = 0; i < positions.length; i += 3) {
        const u = (positions[i] - hoist) / clothWidth
        const phase = 10 * u - 5.2 * seconds + (17.88 - positions[i + 1]) * .3
        const height = positions[i + 1] + .19 * u * Math.sin(.8 * phase + .3)
        const depth = positions[i + 2] + u * (.55 + .45 * u) * (gust * Math.sin(phase) + .18 * Math.sin(2 * phase - 2 * u))
        vertices.array[i + 1] = height
        vertices.array[i + 2] = depth
      }
      vertices.needsUpdate = true
      cloth.computeVertexNormals()
    })
  }

  const designs = new Map<'crossing' | 'yield', THREE.MeshLambertMaterial>()
  for (const { point, facing: [dx, dz], kind } of surfaces.signs ?? []) {
    let material = designs.get(kind)
    if (!material) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 96
      const ctx = canvas.getContext('2d')!
      const triangle = (a: [number, number], b: [number, number], c: [number, number], color: string) => {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(...a)
        ctx.lineTo(...b)
        ctx.lineTo(...c)
        ctx.fill()
      }
      if (kind === 'yield') {
        triangle([4, 12], [92, 12], [48, 89], '#a92c36')
        triangle([18, 21], [78, 21], [48, 73], '#f4eee0')
      } else {
        ctx.fillStyle = '#e9e9df'
        ctx.fillRect(1, 1, 94, 94)
        ctx.fillStyle = '#224e81'
        ctx.fillRect(5, 5, 86, 86)
        triangle([11, 77], [85, 77], [48, 16], '#f4eee0')
        ctx.fillStyle = ctx.strokeStyle = '#333b3d'
        ctx.fillRect(27, 69, 42, 3)
        ctx.beginPath()
        ctx.arc(49, 39, 4, 0, Math.PI * 2)
        ctx.fill()
        ctx.lineWidth = 3.8
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(46, 48)
        ctx.lineTo(41, 58)
        ctx.lineTo(35, 67)
        ctx.moveTo(41, 58)
        ctx.lineTo(51, 65)
        ctx.moveTo(38, 51)
        ctx.lineTo(46, 48)
        ctx.lineTo(55, 55)
        ctx.stroke()
      }
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      material = new THREE.MeshLambertMaterial({ map: texture, alphaTest: .5, side: THREE.DoubleSide })
      designs.set(kind, material)
    }
    const face = new THREE.Mesh(new THREE.PlaneGeometry(.58, .58), material)
    face.position.set(.035 * dx, 0, .035 * dz)
    face.rotation.y = Math.atan2(dx, dz)
    stand('sign', besideAsphalt(surfaces, point), .035, 2.6, [[new THREE.Mesh(new THREE.CylinderGeometry(.027, .035, 2.27, 8), steel), 1.135], [face, 2.32, 'plate']])
  }
  if (surfaces.bollards?.length) {
    const granite = new THREE.MeshLambertMaterial({ color: 0xbeb3a1 })
    const shaft = new THREE.CylinderGeometry(.112, .152, .59, 8)
    const bevel = new THREE.CylinderGeometry(.082, .112, .07, 8)
    for (const [x, z] of surfaces.bollards) {
      const model = new THREE.Group()
      model.name = 'Bollard'
      model.position.set(x, ground(x, z), z)
      model.add(attach(new THREE.Mesh(shaft, granite), 0, .275, 0), attach(new THREE.Mesh(bevel, granite), 0, .605, 0))
      group.add(model)
      bollards?.push({ point: [x, z], model })
    }
  }
  if (surfaces.streetLights?.length) {
    const iron = new THREE.MeshLambertMaterial({ color: 0x4a4b41 })
    const glass = new THREE.MeshLambertMaterial({ color: 0xe7dcb7 })
    const stem = new THREE.CylinderGeometry(.056, .098, 3.8, 8)
    const foot = new THREE.CylinderGeometry(.11, .16, .43, 8)
    const lantern = new THREE.CylinderGeometry(.19, .134, .35, 4)
    const cover = new THREE.CylinderGeometry(.043, .193, .18, 4)
    const collar = new THREE.CylinderGeometry(.157, .08, .11, 4)
    for (const point of surfaces.streetLights) stand('lamppost', point, .13, 4.3, [
      [new THREE.Mesh(stem, iron), 1.89], [new THREE.Mesh(foot, iron), .18], [new THREE.Mesh(collar, iron), 3.745, 'head'],
      [new THREE.Mesh(lantern, glass), 3.961, 'glass'], [new THREE.Mesh(cover, iron), 4.226, 'head'],
    ])
  }
  if (surfaces.flowerBeds?.length) {
    const clusterCounts = surfaces.flowerBeds.map(({ radii: [rx, rz] }) => Math.max(7, Math.ceil(15 * Math.PI * rx * rz)))
    const plants = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1), new THREE.MeshLambertMaterial(),
      clusterCounts.reduce((total, count) => total + count, 0))
    plants.name = 'Street flower beds'
    plants.receiveShadow = true
    const transform = new THREE.Object3D()
    const colors = [0x597044, 0x8b2f3b, 0xc13e46, 0xd35458, 0xb22a3a].map(color => new THREE.Color(color))
    let index = 0
    for (const [bed, { point: [x, z], radii: [rx, rz] }] of surfaces.flowerBeds.entries()) {
      const count = clusterCounts[bed]
      const canopy = Math.min(.25, .08 + .32 * Math.min(rx, rz))
      for (let i = 0; i < count; i++) {
        const angle = i * 2.39996 + bed
        const radius = Math.sqrt((i + .5) / count)
        const px = x + Math.cos(angle) * radius * rx
        const pz = z + Math.sin(angle) * radius * rz
        const size = canopy * (1 - .25 * radius)
        transform.position.set(px, ground(px, pz) + .54 * size, pz)
        transform.rotation.y = angle
        transform.scale.set(size, size * .5, size * .86)
        transform.updateMatrix()
        plants.setMatrixAt(index, transform.matrix)
        plants.setColorAt(index, colors[(i + bed) % colors.length])
        index++
      }
    }
    group.add(plants)
  }
  return group
}

export function createRoundaboutFurniture(surfaces: CorridorSurfaces, ground: Elevation, fixtures?: Fixture[]) {
  const group = new THREE.Group()
  group.name = 'Mártires island and lighting'
  const island = surfaces.asphaltHoles?.[0]
  const lights = surfaces.islandLights
  if (!island || !lights?.length) return group

  const center: Point = [0, 0]
  for (const [x, z] of island) {
    center[0] += x / island.length
    center[1] += z / island.length
  }
  const stone = [0xcac1ae, 0x494945].map(color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))
  const steel = new THREE.MeshLambertMaterial({ color: 0x909897 })
  const glass = new THREE.MeshLambertMaterial({ color: 0xf2e5b7 })
  const reflector = new THREE.MeshLambertMaterial({ color: 0xd58d35 })
  const shrubColors = [0x495927, 0x4c6028, 0x3f582a, 0x547030].map(color => new THREE.MeshLambertMaterial({ color }))

  function place(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  const stud = new THREE.SphereGeometry(.055, 8, 5)
  for (let i = 0; i < island.length; i++) {
    const a = island[i]
    const b = island[(i + 1) % island.length]
    const aInner: Point = [THREE.MathUtils.lerp(a[0], center[0], .065), THREE.MathUtils.lerp(a[1], center[1], .065)]
    const bInner: Point = [THREE.MathUtils.lerp(b[0], center[0], .065), THREE.MathUtils.lerp(b[1], center[1], .065)]
    const geometry = new THREE.BufferGeometry()
    const points = [a, b, bInner, aInner].flatMap(([x, z], index) => [x, ground(x, z) + (index < 2 ? .015 : .11), z])
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setIndex([0, 2, 1, 0, 3, 2])
    geometry.computeVertexNormals()
    place(geometry, stone[i % stone.length], 0, 0, 0)
    if (i % 2 === 0) place(stud, reflector, a[0], ground(...a) + .038, a[1]).scale.y = .45
  }

  const pole = new THREE.CylinderGeometry(.065, .105, 6.3, 10)
  const arms = new THREE.BoxGeometry(1.05, .09, .11)
  const heads = new THREE.BoxGeometry(.37, .1, .23)
  const lamps = lights.map(([x, z]) => {
    const direction = new THREE.Vector2(x - center[0], z - center[1]).normalize()
    const heading = Math.atan2(-direction.y, direction.x), model = new THREE.Group()
    model.name = 'tallLamp'
    model.position.set(x, ground(x, z), z)
    const arm = place(arms, steel, direction.x * .4, 6.2, direction.y * .4), head = place(heads, glass, direction.x * .95, 6.15, direction.y * .95)
    arm.rotation.y = head.rotation.y = heading
    arm.userData.part = 'head'
    head.userData.part = 'glass'
    model.add(place(pole, steel, 0, 3.15, 0), arm, head)
    group.add(model)
    fixtures?.push({ kind: 'tallLamp', point: [x, z], radius: .105, height: 6.3, model })
    return model
  })

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#eceef2'
  ctx.fillRect(0, 0, 96, 96)
  ctx.translate(48, 48)
  ctx.fillStyle = '#204f9d'
  ctx.beginPath()
  ctx.arc(0, 0, 44, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = ctx.fillStyle = '#f6f7f5'
  ctx.lineWidth = 6
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    ctx.arc(0, 0, 26, -1.17, .17)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(32, 1)
    ctx.lineTo(22, 0)
    ctx.lineTo(24, 13)
    ctx.closePath()
    ctx.fill()
    ctx.rotate(Math.PI * 2 / 3)
  }
  const signTexture = new THREE.CanvasTexture(canvas)
  signTexture.colorSpace = THREE.SRGBColorSpace
  const signMaterial = new THREE.MeshLambertMaterial({ map: signTexture })
  // It hangs on the southernmost lamp.
  const carrier = lamps.reduce((south, lamp) => lamp.position.z > south.position.z ? lamp : south)
  const sign = place(new THREE.CircleGeometry(.29, 24), signMaterial, -.08, 2.25, .09)
  sign.rotation.y = -.43
  carrier.add(sign)

  const planting = [[-.8, -.45, 4.5, 1.15], [.75, -.4, 3.7, 1.05], [.05, .8, 3.2, 1.0], [-1.4, .45, 2.45, .8]]
  for (const [index, [dx, dz, height, radius]] of planting.entries()) {
    const x = center[0] + dx
    const z = center[1] + dz
    const profile = [[0, 0], [.51, .06], [1, .23], [.9, .39], [.66, .64], [.3, .88], [0, 1]]
    const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r * radius, h * height)), 13)
    const model = place(geometry, shrubColors[index], x, ground(x, z), z)
    fixtures?.push({ kind: 'youngTree', point: [x, z], radius: .12, height, model, crown: radius })
  }
  return group
}
