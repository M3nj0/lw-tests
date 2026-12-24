import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const granite = 0xbeb3a1, fresh = 0xd8cfbe, paving = 0xb39c80, soil = 0x4a3626

// Broken stone, larger than life so that it reads from the chase camera. The outside keeps its weathered
// colour and the fresh break is lighter.
function chunk(shape: THREE.BufferGeometry, skin: number, core: number, squash: (point: THREE.Vector3, i: number) => void) {
  const part = shape.index ? shape.toNonIndexed() : shape
  part.deleteAttribute('uv')
  const { position } = part.attributes, point = new THREE.Vector3(), moved = new Map<string, THREE.Vector3>()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const key = point.toArray().map(value => value.toFixed(4)).join()
    let at = moved.get(key)
    if (!at) {
      at = point.clone()
      squash(at, moved.size)
      moved.set(key, at)
    }
    position.setXYZ(i, at.x, at.y, at.z)
  }
  part.computeVertexNormals()
  const colors = new Float32Array(position.count * 3), tint = new THREE.Color()
  for (let i = 0; i < position.count; i++) tint.set(Math.floor(i / 9) % 3 ? skin : core).toArray(colors, i * 3)
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  if (part !== shape) shape.dispose()
  return part
}

const builders = {
  // A corner knocked off a bollard.
  graniteChip: () => chunk(new THREE.DodecahedronGeometry(.1), granite, fresh, (p, i) => {
    p.multiplyScalar(1 + .3 * Math.sin(i * 4.7))
    p.y *= .6
  }),
  // A flat piece of a paving slab.
  pavingShard: () => chunk(new THREE.CylinderGeometry(.19, .2, .06, 5), paving, fresh, (p, i) => {
    p.x *= 1 + .35 * Math.sin(i * 2.9)
    p.z *= .75 + .2 * Math.cos(i * 5.3)
  }),
  clod: () => chunk(new THREE.IcosahedronGeometry(.08), soil, soil, (p, i) => { p.multiplyScalar(1 + .25 * Math.sin(i * 3.1)) }),
  turf: sod,
  // Larger than a real one, like the rest.
  brick: () => chunk(new THREE.BoxGeometry(.3, .1, .15), 0xa4532f, 0x8a4024, (p, i) => { p.x *= 1 - .22 * (i % 3 === 0 ? 1 : 0) }),
  halfBrick: () => chunk(new THREE.BoxGeometry(.17, .1, .15), 0x95492a, 0xb5643c, (p, i) => { p.x += .05 * Math.sin(i * 2.3) }),
  plasterSlab: () => chunk(new THREE.CylinderGeometry(.22, .23, .045, 6), 0xd9c7a8, 0xeadfca, (p, i) => {
    p.x *= 1 + .4 * Math.sin(i * 3.7)
    p.z *= .7 + .25 * Math.cos(i * 4.9)
  }),
  // What breaks off a low wall.
  masonryBlock: () => chunk(new THREE.BoxGeometry(.48, .34, .4), 0xa7967f, 0xc9b79a, (p, i) => { p.multiplyScalar(1 - .3 * Math.abs(Math.sin(i * 2.3))) }),
  leafClump: () => chunk(new THREE.IcosahedronGeometry(.13), 0x667845, 0x4b5f36, (p, i) => {
    p.multiplyScalar(1 + .4 * Math.sin(i * 3.3))
    p.y *= .6
  }),
  twig: () => chunk(new THREE.CylinderGeometry(.012, .022, .5, 4).rotateZ(Math.PI / 2), 0x4a3626, 0x6b5238, (p, i) => { p.y += .05 * Math.sin(i * 2.1) }),
  // Dark outside and pale where it came off the trunk.
  barkSlab: () => chunk(new THREE.BoxGeometry(.13, .035, .34), 0x5b4130, 0xc9a878, (p, i) => {
    p.x *= 1 + .4 * Math.sin(i * 2.9)
    p.z += .06 * Math.sin(i * 4.1)
    p.y += .03 * Math.cos(p.x * 14)
  }),
  splinter: () => chunk(new THREE.CylinderGeometry(.004, .03, .42, 4).rotateX(Math.PI / 2), 0xd8b98a, 0xe9d2a8, (p, i) => { p.x += .02 * Math.sin(i * 3.3) }),
  glassShard: () => chunk(new THREE.CylinderGeometry(.075, .075, .012, 3), 0xe9f0e4, 0xf6ecc4, (p, i) => { p.x *= 1 + .5 * Math.sin(i * 2.7) }),
  // Of a tail light.
  redShard: () => chunk(new THREE.CylinderGeometry(.06, .06, .014, 3), 0xe63c26, 0xff6a4a, (p, i) => { p.x *= 1 + .5 * Math.sin(i * 2.7) }),
  treadStrip: () => chunk(new THREE.BoxGeometry(.24, .022, .07, 2), 0x1b1b20, 0x2c2c33, (p, i) => { p.y += .03 * Math.sin(i * 1.9) }),
  // What an explosion throws out of a car, and anybody knows.
  steeringWheel: () => tinted(mergeGeometries([new THREE.TorusGeometry(.2, .024, 5, 16), new THREE.BoxGeometry(.38, .035, .02), new THREE.BoxGeometry(.035, .2, .02).translate(0, -.1, 0), new THREE.CylinderGeometry(.05, .05, .04, 8).rotateX(Math.PI / 2)].map(part => part.toNonIndexed()))!, 0x23232a),
  seat: () => tinted(mergeGeometries([new THREE.BoxGeometry(.5, .16, .5), new THREE.BoxGeometry(.48, .6, .14).rotateX(-.25).translate(0, .32, .27), new THREE.BoxGeometry(.26, .16, .1).translate(0, .7, .36)].map(part => part.toNonIndexed()))!, 0x3a2a22),
  // Torn sheet metal, burnt on one side.
  panelShard: () => chunk(new THREE.BoxGeometry(.42, .02, .3, 3, 1, 2), 0x13899b, 0x1a1a1c, (p, i) => {
    p.x *= 1 + .35 * Math.sin(i * 3.1)
    p.y += .07 * Math.sin(i * 1.7) + .25 * p.x * p.x
  }),
  plasterChip: () => chunk(new THREE.CylinderGeometry(.08, .09, .03, 5), 0xd9c7a8, 0xeadfca, (p, i) => { p.x *= 1 + .4 * Math.sin(i * 2.1) }),
}

// One colour, a little lighter on top.
function tinted(part: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  part.deleteAttribute('uv')
  const { normal } = part.attributes, colors = new Float32Array(normal.count * 3), tint = new THREE.Color()
  for (let i = 0; i < normal.count; i++) tint.set(color).multiplyScalar(1 + .3 * normal.getY(i)).toArray(colors, 3 * i)
  part.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return part
}

// A sod: grass on top and soil below.
function sod() {
  const part = chunk(new THREE.IcosahedronGeometry(.11, 1), soil, soil, (p, i) => {
    p.multiplyScalar(1 + .22 * Math.sin(i * 2.7))
    p.y = p.y > .02 ? .035 + .02 * Math.sin(i * 5.1) : p.y * .7
  })
  const { position, color } = part.attributes, green = [new THREE.Color(0x6f8a3c), new THREE.Color(0x566f2c)]
  for (let i = 0; i < position.count; i += 3) {
    if (Math.min(position.getY(i), position.getY(i + 1), position.getY(i + 2)) < .01) continue
    for (let k = i; k < i + 3; k++) green[i / 3 & 1].toArray(color.array, k * 3)
  }
  return part
}

export type StonePart = keyof typeof builders

export function stonePartShapes() {
  return (Object.keys(builders) as StonePart[]).map(name => [name, builders[name]()] as [StonePart, THREE.BufferGeometry])
}
