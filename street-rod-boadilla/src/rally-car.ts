import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bodywork, restOf } from './car-bodywork.ts'
import { carve, pieceIndex, pieceMaterial, sortPieces, type Cut, type Piece } from './car-parts.ts'
import { paintwork, refine } from './car-paintwork.ts'
import { registerCarBody } from './car-registration.ts'

export type { Graze, Scratch, SootArea } from './car-paintwork.ts'

const radius = .34
const paint = 0x13899b, highlight = 0x35afb7, cream = 0xffedc4, gold = 0xffa634
const rubber = 0x20212a, trim = 0x303443, glass = 0x365568, cabin = 0x0b0c11, steel = 0x989baa
type Point = [number, number, number]

// Places on the car where failure effects start.
export const anchors = {
  engine: [0, .72, -1.5],
  grille: [0, .72, -2],
  nose: [0, .95, -1.9],
  sump: [0, .2, -1.45],
  cowl: [0, .95, -1.14],
  arches: [[-.9, .55, -1.22], [.9, .55, -1.22]],
  frontContacts: [[-.754, .03, -1.22], [.754, .03, -1.22]],
  rearContacts: [[-.754, .03, 1.22], [.754, .03, 1.22]],
  tank: [0, .5, 1.75],
  roof: [0, 1.75, .35],
  rearArches: [[-.9, .55, 1.22], [.9, .55, 1.22]],
} as const satisfies Record<string, Point | readonly Point[]>

// Outlet centres in car space. Smoke and flames leave along +Z.
export const tailpipes: readonly Point[] = [[-.42, .205, 2.14], [.42, .205, 2.14]]

// Bake rigid pieces together. The shell and each spinning wheel need one draw apiece.
export function assembly(tagged = false) {
  const parts: THREE.BufferGeometry[] = []
  let piece: Piece = 'body'
  function add(shape: THREE.BufferGeometry, color: number) {
    const part = shape.index ? shape.toNonIndexed() : shape
    part.deleteAttribute('uv')
    const rgb = new THREE.Color(color)
    const colors = new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    part.setAttribute('color', colors)
    if (tagged) {
      // Where a corner lies on a pane, and the piece that it belongs to.
      const tags = new THREE.BufferAttribute(new Float32Array(3 * colors.count), 3)
      for (let i = 0; i < colors.count; i++) tags.setXYZ(i, [0, 1, 1, 1, 0, 0][i % 6], [0, 0, 1, 1, 1, 0][i % 6], pieceIndex[piece])
      part.setAttribute('tag', tags)
    }
    parts.push(part)
    return part
  }
  function box(color: number, center: Point, size: Point, bevel = 0, tilt = 0) {
    const part = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new THREE.BoxGeometry(...size)
    add(part, color).rotateX(tilt).translate(...center)
  }
  function disc(color: number, center: Point, r: number, depth: number, axis: 'x' | 'y' | 'z' = 'z', sides = 24) {
    const part = new THREE.CylinderGeometry(r, r, depth, sides)
    if (axis === 'x') part.rotateZ(Math.PI / 2)
    else if (axis === 'z') part.rotateX(Math.PI / 2)
    add(part, color).translate(...center)
  }
  // Lies flat unless it is tilted.
  function ring(color: number, center: Point, r: number, thickness: number, tilt = 0) {
    add(new THREE.TorusGeometry(r, thickness, 5, 12).rotateX(Math.PI / 2 + tilt), color).translate(...center)
  }
  function panel(color: number, a: Point, b: Point, c: Point, d: Point) {
    const shape = new THREE.BufferGeometry()
    shape.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...c, ...d, ...a], 3))
    shape.computeVertexNormals()
    add(shape, color)
  }
  function finish() {
    return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, side: THREE.DoubleSide,
    }))
  }
  // Everything that `draw` adds belongs to a piece that can move on its own.
  function as(name: Piece, draw: () => void) {
    const previous = piece
    piece = name
    draw()
    piece = previous
  }
  return { box, disc, ring, panel, finish, as }
}

// Both cars share the tyre and its damage boundary. Each builds its own rim after the tread.
export function tyreAssembly() {
  const parts = assembly(), { box, disc } = parts
  disc(rubber, [0, 0, 0], radius - .012, .235, 'x')
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16
    box(0x292931, [0, .33 * Math.cos(a), .33 * Math.sin(a)], [.217, .02, .052], 0, a)
  }
  return parts
}

function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const side of [-1, 1]) {
    disc(cream, [.12 * side, 0, 0], .213, .013, 'x')
    disc(trim, [.13 * side, 0, 0], .181, .011, 'x')
    for (let i = 0; i < 5; i++) {
      box(cream, [.139 * side, 0, 0], [.016, .39, .041], 0, i * Math.PI / 5)
    }
    disc(steel, [.15 * side, 0, 0], .073, .021, 'x')
    disc(gold, [.162 * side, 0, 0], .042, .01, 'x')
  }
  return finish()
}

// The vertices of the tyre and its tread come first.
const tyreEnd = 288 + 32 * 36

// What is left at a corner that has lost its wheel.
function brake() {
  const { box, disc, finish } = assembly()
  disc(0x8b8e97, [0, 0, 0], .15, .024, 'x')
  disc(trim, [0, 0, 0], .07, .07, 'x')
  box(0xb8322a, [0, .07, .09], [.075, .11, .07])
  return finish()
}

function bumper(box: ReturnType<typeof assembly>['box'], end: -1 | 1) {
  box(trim, [0, .44, end * 1.919], [1.76, .269, .21], .066)
  box(highlight, [0, .302, end * 1.917], [1.735, .106, .201], .036)
  box(rubber, [0, .452, end * 2.021], [.95, .15, .023])
}

function rearBumperBar() {
  const { box, finish } = assembly()
  bumper(box, 1)
  const mesh = finish()
  mesh.name = 'RearBumper'
  mesh.geometry.translate(0, -.44, -1.92)
  mesh.position.set(0, .44, 1.92)
  return mesh
}

// The doors are cut out of the flanks. What the bumpers, the grille and the plate cover is dark, for the day when they are gone.
const door = { y: [.345, .925], z: [-.7, .46] } as const
const end = (nose: boolean) => (_: number, nz: number) => nose ? nz < -.5 : nz > .5
const level = (nx: number, nz: number) => Math.abs(nx) < .3 && Math.abs(nz) < .3
// The seats of the car hang in a tub below the windows, so that one sees the driver down to his chest.
const tub = { x: .63, y: [.245, .925], z: [-.86, 1.12] } as const
const cuts: readonly Cut[] = [
  { x: [-tub.x + .005, tub.x - .005], y: [tub.y[0] + .005, .93], z: [tub.z[0] + .005, tub.z[1] - .005], open: true, faces: () => true },
  { ...door, x: [.77, .9], piece: 'doorRight', faces: (nx, _, x) => nx > .3 || x > .85 },
  { ...door, x: [-.9, -.77], piece: 'doorLeft', faces: (nx, _, x) => nx < -.3 || x < -.85 },
  // The edges of the two boxes that the flank is made of.
  { ...door, x: [.65, .9], piece: 'doorRight', faces: level },
  { ...door, x: [-.9, -.65], piece: 'doorLeft', faces: level },
  { x: [-.9, .9], y: [.2, .575], z: [-2, -1.9], color: cabin, faces: end(true) },
  { x: [-.9, .9], y: [.2, .575], z: [1.9, 1.9595], color: cabin, faces: end(false) },
  { x: [-.35, .35], y: [.61, .83], z: [-1.965, -1.9], color: cabin, faces: end(true) },
  { x: [-.205, .205], y: [.635, .757], z: [1.9, 1.9595], color: cabin, faces: end(false) },
]

// Where the driver sits and what he holds, in the space of the car: his hips, and the middle, the radius and the tilt of the steering wheel.
export const cockpit = { hips: [-.36, .425, .62], wheel: { at: [-.36, .945, .02], radius: .15, tilt: 65 * Math.PI / 180 } } as const

// The inside of a car with see-through windows.
function cabinet({ box, ring, panel, as }: ReturnType<typeof assembly>) {
  const { x, y: [low, high], z: [front, back] } = tub, lining = 0x191b22
  panel(cabin, [-x, low, front], [x, low, front], [x, low, back], [-x, low, back])
  for (const s of [-x, x]) panel(cabin, [s, low, front], [s, low, back], [s, high, back], [s, high, front])
  for (const z of [front, back]) panel(cabin, [-x, low, z], [x, low, z], [x, high, z], [-x, high, z])
  // The sills beside the tub, the shelf behind it and the lining of the roof.
  for (const s of [-1, 1]) panel(lining, [s * x, high, -1.05], [s * .8, high, -1.05], [s * .8, high, 1.78], [s * x, high, 1.78])
  panel(lining, [-x, high, back], [x, high, back], [x, high, 1.78], [-x, high, 1.78])
  panel(lining, [-x, high, -1.05], [x, high, -1.05], [x, high, front], [-x, high, front])
  as('roof', () => panel(lining, [-.66, 1.38, -.36], [.66, 1.38, -.36], [.66, 1.38, 1.3], [-.66, 1.38, 1.3]))
  as('interior', () => {
    box(trim, [0, .905, -.72], [1.24, .13, .3])
    box(cabin, [-.36, .985, -.66], [.34, .07, .16])
    for (const s of [-1, 1]) {
      box(0x3a3d49, [s * .36, .36, .56], [.44, .14, .46])
      box(0x3a3d49, [s * .36, .6, .86], [.44, .56, .1], 0, .16)
      box(0xb4501f, [s * .36, .6, .806], [.12, .5, .014], 0, .16)
    }
  })
  const { at, radius, tilt } = cockpit.wheel, [wx, wy, wz] = at
  as('steeringWheel', () => {
    ring(0x24252c, [wx, wy, wz], radius, .016, tilt)
    const along = (up: number, right: number): Point => [wx + right, wy + up * Math.sin(tilt), wz - up * Math.cos(tilt)]
    for (const [up, right, wide, tall] of [[0, 0, 2 * radius, .026], [-.07, 0, .028, .14]]) box(steel, along(up, right), [wide, .012, tall], 0, tilt)
    box(gold, along(0, 0), [.06, .02, .06], 0, tilt)
  })
}

function body(hollow: boolean) {
  const parts = assembly(true), { box, disc, panel, finish, as } = parts
  if (hollow) cabinet(parts)
  box(rubber, [0, .44, 0], [1.29, .45, 3.73], .07)
  // The shell stays open above the engine, between the wing tops. The bonnet covers it.
  box(paint, [0, .814, .42], [1.74, .216, 3.08], .092)
  box(paint, [0, .814, -1.905], [1.74, .216, .11], .05)
  box(trim, [0, .72, -1.49], [1.36, .03, .74])
  box(paint, [0, .508, 0], [1.71, .537, 1.65], .055)
  for (const end of [-1, 1]) {
    box(paint, [0, .54, end * 1.79], [1.684, .5, .338], .045)
  }
  as('frontBumper', () => bumper(box, -1))

  // Tapered cabin, separate panes and pillars.
  as('roof', () => box(highlight, [0, 1.432, .47], [1.394, .102, 1.762], .048))
  for (const [bottom, top, direction] of [[-1.12, -.38, -1], [1.817, 1.3, 1]]) {
    const edge = (fraction: number, out = .009) => THREE.MathUtils.lerp(bottom, top, fraction) + direction * out
    const outer: Point[] = [[-.826, .88, bottom], [.826, .88, bottom], [.672, 1.43, top], [-.672, 1.43, top]]
    const pane = (out?: number): Point[] => [[-.75, .935, edge(.1, out)], [.75, .935, edge(.1, out)], [.622, 1.375, edge(.9, out)], [-.622, 1.375, edge(.9, out)]]
    const inner = pane(0)
    const frame = () => {
      if (hollow) outer.forEach((corner, i) => panel(trim, corner, outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]))
      else panel(trim, outer[0], outer[1], outer[2], outer[3])
    }
    if (direction < 0) frame()
    else {
      as('tailgate', frame)
      // The dark hole that it closes.
      if (!hollow) panel(cabin, [.8, .89, bottom - .02], [-.8, .89, bottom - .02], [-.66, 1.42, top - .02], [.66, 1.42, top - .02])
    }
    // A dark cabin behind the glass, unless there is a real one.
    const [a, b, c, d] = pane(.004), [e, f, g, h] = pane()
    if (!hollow) panel(cabin, a, b, c, d)
    as(direction < 0 ? 'windscreen' : 'rearWindow', () => panel(glass, e, f, g, h))
  }
  for (const s of [-1, 1]) {
    const side = (y: number, z: number, offset = 0): Point => [s * (.82 - (y - .9) * .28 + offset), y, z]
    const flank = s < 0 ? 'Left' : 'Right'
    if (hollow) {
      const strip = (...corners: [number, number][]) => {
        const [a, b, c, d] = corners.map(([y, z]) => side(y, z))
        panel(trim, a, b, c, d)
      }
      strip([.88, -1.12], [1.43, -.38], [1.37, -.357], [.95, -.958])
      strip([1.43, -.38], [1.43, 1.3], [1.37, 1.256], [1.37, -.357])
      strip([1.43, 1.3], [.88, 1.817], [.95, 1.632], [1.37, 1.256])
      strip([.88, 1.817], [.88, .46], [.95, .46], [.95, 1.632])
      strip([.88, .46], [1.37, .46], [1.37, .507], [.88, .507])
      // This part swings with the door.
      as(`frame${flank}`, () => {
        strip([.88, .46], [.88, -1.12], [.95, -.958], [.95, .46])
        strip([.95, .426], [1.37, .426], [1.37, .46], [.95, .46])
      })
    } else panel(trim, side(.88, -1.12), side(1.43, -.38), side(1.43, 1.3), side(.88, 1.817))
    const windows = [[[.95, -.958], [1.37, -.357], [1.37, .426], [.95, .426]], [[.95, .507], [1.37, .507], [1.37, 1.256], [.95, 1.632]]]
    windows.forEach((corners, i) => {
      const pane = (color: number, out: number) => {
        const [a, b, c, d] = corners.map(([y, z]) => side(y, z, out))
        panel(color, a, b, c, d)
      }
      if (!hollow) pane(cabin, .004)
      as(`${s < 0 ? 'left' : 'right'}${i ? 'Rear' : 'Front'}`, () => pane(glass, .008))
    })
    as(`mirror${flank}`, () => {
      box(trim, [s * .848, .997, -.741], [.202, .065, .088])
      box(paint, [s * .929, 1.021, -.739], [.174, .124, .169], .047)
      box(steel, [s * .929, 1.021, -.654], [.139, .079, .013])
    })
    as(`door${flank}`, () => box(trim, [s * .872, .814, .281], [.025, .042, .185]))
    // The dark inside of the car, behind the door.
    const [low, high, front, back] = [door.y[0], door.y[1], door.z[0], door.z[1]], deep = s * .63, out = s * .84
    panel(cabin, [deep, low, front], [deep, low, back], [deep, high, back], [deep, high, front])
    for (const z of [front, back]) panel(cabin, [deep, low, z], [out, low, z], [out, high, z], [deep, high, z])
    for (const y of [low, high]) panel(cabin, [deep, y, front], [out, y, front], [out, y, back], [deep, y, back])
    box(trim, [s * .861, .29, 0], [.067, .105, 1.66])
    box(cream, [s * .862, .465, 0], [.019, .168, 1.64])
    panel(gold, [s * .878, .382, .06], [s * .878, .382, .39],
      [s * .878, .881, .924], [s * .878, .881, .594])

    // Flared wheel arches follow the tyre, leaving the underside open.
    for (const z of [-1.22, 1.22]) {
      for (let i = -4; i <= 4; i++) {
        const a = i * Math.PI / 9
        box(paint, [s * .78, radius + .438 * Math.cos(a), z + .438 * Math.sin(a)],
          [.265, .104, .174], .016, a)
        box(trim, [s * .9, radius + .403 * Math.cos(a), z + .403 * Math.sin(a)],
          [.042, .048, .154], 0, a)
      }
    }
    box(rubber, [s * .749, .266, 1.597], [.283, .346, .035])
    box(paint, [s * .775, .814, -1.54], [.19, .216, .84], .06)
    as('roof', () => box(cream, [s * .46, 1.486, .47], [.118, .013, 1.686]))
    box(trim, [s * .58, .724, -1.958], [.461, .203, .055], .026)
    const lit = s < 0 ? 'Left' : 'Right'
    // Each unit has its wire behind it, hidden until it comes out.
    as(`head${lit}`, () => {
      box(cream, [s * .521, .73, -1.988], [.284, .144, .033], .016)
      box(gold, [s * .732, .73, -1.988], [.097, .144, .032], .013)
      box(cabin, [s * .56, .73, -1.86], [.016, .016, .23])
    })
    as('frontBumper', () => disc(trim, [s * .235, .594, -2.03], .144, .126))
    as(`spot${lit}`, () => disc(0xffda7c, [s * .235, .594, -2.098], .113, .018))
    box(trim, [s * .589, .722, 1.953], [.455, .21, .061], .025)
    as(`tail${lit}`, () => {
      box(0xe63c26, [s * .539, .734, 1.986], [.294, .139, .031], .013)
      box(gold, [s * .743, .734, 1.986], [.088, .139, .031])
      box(cabin, [s * .58, .734, 1.86], [.016, .016, .23])
    })
    as('spoiler', () => {
      box(trim, [s * .546, 1.053, 1.834], [.065, .383, .117], .016, .19)
      box(paint, [s * .792, 1.249, 1.847], [.041, .154, .342], .017, -.12)
    })
  }
  as('spoiler', () => box(highlight, [0, 1.246, 1.847], [1.584, .078, .315], .027, -.12))
  as('grille', () => {
    box(trim, [0, .719, -1.959], [.706, .224, .055])
    for (const y of [.68, .74, .8]) box(steel, [0, y, -1.99], [.637, .012, .014])
  })
  as('plate', () => box(cream, [0, .696, 1.969], [.418, .128, .02]))
  as('roof', () => {
    box(paint, [0, 1.506, -.026], [.503, .084, .338], .035)
    box(trim, [0, 1.517, -.194], [.412, .04, .013])
  })
  return finish()
}

function exhausts(outlets: readonly Point[]) {
  const { disc, finish } = assembly()
  for (const [x, y, z] of outlets) {
    disc(steel, [x, y, z - .21], .05, .42)
    disc(0xd7d9e2, [x, y, z - .05], .058, .1)
    disc(0x08080a, [x, y, z + .001], .045, .004)
  }
  const mesh = finish()
  mesh.name = 'Exhausts'
  // Put the origin at the front hanger so the pipes can hang from it.
  const [, height, tip] = outlets[0], hanger = (100 * tip - 42) / 100
  mesh.geometry.translate(0, -height, -hanger)
  mesh.position.set(0, height, hanger)
  return mesh
}

// The silencer that joins both pipes. The body hides it, so it only shows on an exhaust that has left the car.
function silencer() {
  const { box, disc, finish } = assembly()
  box(0x6f727b, [0, .02, -.1], [1.02, .13, .34])
  disc(steel, [0, 0, -.5], .05, .5)
  const mesh = finish()
  mesh.name = 'Silencer'
  mesh.visible = false
  return mesh
}

// Built around its hinge line under the windscreen. A positive turn about X lifts the front edge.
function bonnetPanel() {
  const { box, finish } = assembly()
  box(paint, [0, .005, -.4], [1.52, .04, .8], .018)
  box(trim, [0, -.018, -.4], [1.44, .012, .74])
  for (const s of [-1, 1]) box(cream, [s * .46, .028, -.4], [.118, .012, .78])
  const mesh = finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, .905, -1.13)
  return mesh
}

function engineBlock() {
  const { box, disc, finish } = assembly()
  box(0x5b5e6b, [0, -.06, 0], [.62, .34, .46])
  box(0xb8322a, [0, .16, 0], [.5, .1, .28], .03)
  for (let i = 0; i < 4; i++) box(gold, [-.18 + .12 * i, .22, 0], [.05, .04, .05])
  disc(steel, [.2, .18, .17], .09, .07)
  box(trim, [-.42, -.1, 0], [.24, .26, .34])
  const mesh = finish()
  mesh.name = 'Engine'
  mesh.position.set(0, .66, -1.5)
  mesh.visible = false
  return mesh
}

// Local forward is -Z. Steering is yaw in radians, positive to the driver's left.
// `fine` cuts the lower bodywork and the tops finely, so that it can show scratches, and opens the cabin for a driver behind glass that one sees through.
export function createRallyCar(fine = false) {
  return mountCar(fine, {
    name: 'Rally hatch', shell: body(fine), bonnet: bonnetPanel(), rearBumper: rearBumperBar(), tyre: wheel(), cuts,
  })
}

type Panel = ReturnType<ReturnType<typeof assembly>['finish']>

// Keep moving parts, plate registration and damage handling identical across body styles.
export function mountCar(fine: boolean, { name, shell, bonnet, rearBumper, tyre, cuts, engine = engineBlock(), glazed = fine, outlets = tailpipes }: {
  name: string; shell: Panel; bonnet: Panel; rearBumper: Panel; tyre: Panel; cuts?: readonly Cut[]; engine?: Panel; glazed?: boolean
  outlets?: readonly Point[]
}) {
  const group = new THREE.Group()
  group.name = name
  const pipes = exhausts(outlets), muffler = silencer()
  pipes.add(muffler)
  if (fine) for (const mesh of [shell, bonnet, rearBumper]) mesh.geometry = refine(mesh.geometry, mesh.position)
  if (fine && cuts) carve(shell.geometry, cuts)
  const ranges = sortPieces(shell.geometry), skin = glazed ? pieceMaterial(shell.material) : undefined
  registerCarBody(group, shell, ranges[pieceIndex.plate], glazed)
  group.add(shell, pipes, bonnet, engine, rearBumper)
  const wheels = [-1.22, 1.22].flatMap(z => [-.754, .754].map(x => {
    const pivot = new THREE.Group()
    pivot.position.set(x, radius, z)
    const axle = tyre.clone()
    pivot.add(axle)
    group.add(pivot)
    return { pivot, axle }
  }))
  const panels = [shell, bonnet, rearBumper], rests = panels.map(restOf), colours = paintwork(panels, rests), { dent, crush, beat } = bodywork(panels, rests, colours.shade)
  const rim = new THREE.BufferGeometry(), stump = fine ? brake() : undefined
  for (const [name, attribute] of Object.entries(tyre.geometry.attributes)) rim.setAttribute(name, attribute)
  rim.setDrawRange(tyreEnd, Infinity)
  const stumps = wheels.map(() => undefined as THREE.Mesh | undefined)
  return {
    // Show a wheel whole, with a flat tyre, without its tyre or not at all.
    setWheel(index: number, state: 'whole' | 'flat' | 'rim' | 'lost') {
      const { pivot, axle } = wheels[index], lost = state === 'lost'
      axle.geometry = state === 'rim' ? rim : tyre.geometry
      axle.visible = !lost
      // The tyre bulges out where it is squashed.
      pivot.scale.set(state === 'flat' ? 1.22 : 1, state === 'flat' ? .8 : 1, 1)
      if (lost && !stumps[index]) {
        // The spring gives in further than the disc needs to touch the road.
        const mesh = stumps[index] = stump!.clone()
        mesh.position.y = .075
        pivot.add(mesh)
      }
      if (stumps[index]) stumps[index]!.visible = lost
    },
    group, wheels, outlets, parts: { exhausts: pipes, bonnet, engine, rearBumper }, silencer: muffler, ...colours,
    // The pipes and the wheels have colours of their own, and they burn too.
    char(nose: number, all: number) {
      colours.char(nose, all)
      ;(pipes.material as THREE.MeshStandardMaterial).color.setScalar(1 - .93 * all)
      ;(tyre.material as THREE.MeshStandardMaterial).color.setScalar(1 - .85 * all)
    },
    dent, crush, beat, skin, ranges,
    // Radians from shut. The engine only shows while something uncovers it.
    setBonnet(angle: number) {
      bonnet.rotation.x = angle
      engine.visible = angle > .02 || bonnet.parent !== group || !bonnet.visible
    },
    setSteering(radians: number) {
      for (const { pivot } of wheels) if (pivot.position.z < 0) pivot.rotation.y = radians
    },
    roll(metres: number) {
      for (const { axle } of wheels) axle.rotation.x -= metres / (radius * group.scale.x)
    },
  }
}
