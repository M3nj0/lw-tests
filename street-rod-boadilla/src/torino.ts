import { MathUtils } from 'three'
import { assembly, cockpit, mountCar, tyreAssembly } from './rally-car.ts'
import type { Piece } from './car-parts.ts'

type Builder = ReturnType<typeof assembly>
type Point = [number, number, number]
type Quad = [Point, Point, Point, Point]
const sides = [-1, 1] as const
const red = 0xce1a24, shoulder = 0xe7292c, edge = 0xf64b45, shadow = 0x9d101d
const chrome = 0xd7e3ed, silver = 0x95a3b6, glint = 0xf8fbff, steel = 0x465269
const rubber = 0x1b1b23, recess = 0x0d0e17, leather = 0x292131
const lerp = MathUtils.lerp

function bridge({ panel }: Builder, color: number, a: Point[], b: Point[], reverse = false) {
  for (let i = 1; i < a.length; i++) {
    if (reverse) panel(color, a[i - 1], b[i - 1], b[i], a[i])
    else panel(color, a[i - 1], a[i], b[i], b[i - 1])
  }
}

// Chrome TORINO lettering. Each pair of digits locates one point on a 4 by 6 grid.
function badge({ panel }: Builder, point: (x: number, y: number) => Point) {
  const letters = [
    [[6, 46], [26, 20]], [[0, 6, 46, 40, 0]], [[0, 6, 46, 43, 3], [23, 40]],
    [[20, 26]], [[0, 6, 40, 46]], [[0, 6, 46, 40, 0]],
  ]
  letters.forEach((letter, i) => {
    for (const stroke of letter) {
      for (let j = 1; j < stroke.length; j++) {
        const [a, b] = [stroke[j - 1], stroke[j]].map(p => [i * 6 + Math.floor(p / 10), p % 10])
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
        const corner = ([x, y]: number[], s: number) => point(x - s * .55 * Math.sin(angle), y + s * .55 * Math.cos(angle))
        panel(chrome, corner(a, -1), corner(b, -1), corner(b, 1), corner(a, 1))
      }
    }
  })
}

// The wheel openings are real cutouts in the side, including a return into each wheel housing.
function flanks(parts: Builder) {
  const { as, panel, box, disc } = parts
  const doorFront = -.755, doorBack = .712
  const arch = .398, sill = .263
  for (const s of sides) {
    const flank = s < 0 ? 'Left' : 'Right'
    const side = (width: number, y: number, z: number): Point => [s * width, y, z]
    const strip = (a: Point[], b: Point[], colors: number[]) => {
      for (let i = 1; i < a.length; i++) {
        const quad: Quad = [a[i - 1], a[i], b[i], b[i - 1]]
        panel(colors[i - 1], ...s > 0 ? quad : quad.reverse() as Quad)
      }
    }
    const station = (z: number, bottom = sill) => {
      const taper = Math.max(0, Math.abs(z) - 1.77)
      const width = .91 - .13 * taper
      const top = .924 - .09 * Math.max(0, -z - 1.5) + .022 * Math.max(0, z - .74)
      return [
        side(width - .054 * Math.max(0, .51 - bottom) / .247, bottom, z),
        side(width, Math.max(bottom + .005, .51), z),
        side(width + .008, .783, z),
        side(width - .001, top - .049, z),
        side(width - .027, top - .009, z),
        side(.814, top, z),
      ]
    }
    const colors = [shadow, red, red, shoulder, edge]
    const section = (start: number, end: number) => strip(station(start), station(end), colors)
    section(-2.093, -1.77)
    section(-1.77, -1.22 - arch)
    section(-1.22 + arch, doorFront)
    as(`door${flank}`, () => {
      section(doorFront, doorBack)
      box(shadow, side(.921, .791, .528), [.01, .042, .204], .005)
      box(chrome, side(.932, .799, .53), [.025, .024, .176], .007)
      disc(chrome, side(.924, .744, .595), .014, .01, 'x', 10)
      box(chrome, side(.865, .284, -.021), [.026, .019, 1.46])
      for (const z of [doorFront, doorBack]) {
        const seam = (dz: number) => station(z + dz).map(([x, y, depth]): Point => [x + s * .003, y, depth])
        bridge(parts, 0x640d18, seam(-.004), seam(.004))
      }
    })
    section(doorBack, 1.22 - arch)
    section(1.22 + arch, 1.77)
    section(1.77, 2.094)
    // Door jambs, the dark inner sill and a metal strip on the rocker panel.
    panel(leather, side(.726, sill, doorFront), side(.726, sill, doorBack), side(.726, .923, doorBack), side(.726, .923, doorFront))
    for (const z of [doorFront, doorBack]) {
      panel(shadow, side(.72, sill, z), side(.85, sill, z), side(.87, .92, z), side(.72, .92, z))
    }
    box(shadow, side(.79, .258, 0), [.13, .046, 1.66])
    for (const axle of [-1.22, 1.22]) {
      const lip = (a: number) => {
        const point = (r: number, w: number) => side(w, .34 + r * Math.cos(a), axle + r * Math.sin(a))
        return [point(arch, .643), point(arch, .926), point(arch + .012, .931), point(arch + .028, .915)]
      }
      const sideAt = (a: number) => station(axle + arch * Math.sin(a), .34 + arch * Math.cos(a))
      const rim = [rubber, chrome, edge]
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 16 - Math.PI / 2, b = a + Math.PI / 16
        strip(sideAt(a), sideAt(b), colors)
        strip(lip(a), lip(b), rim)
      }
      for (const end of sides) {
        const z = axle + end * arch
        panel(shadow, side(.66, sill, z), side(.88, sill, z), side(.92, .34, z), side(.66, .34, z))
      }
    }
    // A round stalk mirror and a small tri-colour badge behind the front lamps.
    as(`mirror${flank}`, () => {
      box(silver, side(.915, .957, -.574), [.16, .026, .045], .009)
      disc(chrome, side(.992, .998, -.578), .067, .055, 'z', 16)
      disc(steel, side(.992, .998, -.547), .059, .01, 'z', 16)
      disc(0x9db9ca, side(.992, .998, -.541), .053, .007, 'z', 16)
    })
    for (const [i, color] of [0x58a5d6, glint, 0x58a5d6].entries()) {
      box(color, side(.912, .703, -1.757 + i * .028), [.018, .035, .028])
    }
    badge(parts, (x, y) => side(.926, .686 + y * .0057, -1.566 - s * (x - 17) * .0054))
  }
}

function bonnetPanel() {
  const parts = assembly(), { finish, panel } = parts
  // The bonnet falls towards the grille and has two raised creases running its length.
  const stations = [[-2.096, .842], [-2.025, .886], [-1.83, .91], [-1.11, .934], [-.812, .94]]
  for (const s of sides) {
    const rows = stations.map(([z, y]) =>
      [0, .45, .49, .505, .665].map((x, i): Point => [s * x, y + [.011, 0, .009, .004, -.012][i], z]))
    for (let i = 1; i < rows.length; i++) {
      for (let j = 1; j < rows[i].length; j++) {
        const a = rows[i - 1], b = rows[i]
        const quad: Quad = [a[j - 1], a[j], b[j], b[j - 1]]
        panel([red, shoulder, edge, red][j - 1], ...s < 0 ? quad : quad.reverse() as Quad)
      }
    }
    for (const cut of [rows[0], rows.at(-1)!]) {
      bridge(parts, shadow, cut, cut.map(([x, y, z]): Point => [x, y - .035, z]))
    }
    const outer = rows.map(row => row.at(-1)!)
    bridge(parts, shadow, outer, outer.map(([x, y, z]): Point => [x, y - .035, z]))
  }
  const mesh = finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, .925, -.812)
  mesh.geometry.translate(0, -.925, .812)
  mesh.material.roughness = .36
  return mesh
}

function cabin(parts: Builder) {
  const { as, panel, box, ring, disc } = parts
  // Each pane is a single tagged quad. Trim surrounds the glass, never covering the driver.
  function window(name: Piece, corners: Quad, color: number, inner: number, chromed: number) {
    const centre = [0, 1, 2].map(i => corners.reduce((sum, p) => sum + p[i], 0) / 4)
    function inset(t: number) {
      return corners.map(p => p.map((c, i) => lerp(c, centre[i], t)) as Point) as Quad
    }
    function frame(outer: Quad, inside: Quad, tint: number) {
      bridge(parts, tint, [...outer, outer[0]], [...inside, inside[0]])
    }
    const bright = inset(chromed), seal = inset(inner), glass = inset(inner + .032)
    frame(corners, bright, red)
    frame(bright, seal, chrome)
    frame(seal, glass, rubber)
    as(name, () => panel(color, ...glass))
  }
  for (const s of sides) {
    // The daylight opening is long and almost pillarless, with a swept C-pillar.
    const bottom = (z: number): Point => [s * .814, .924 + .022 * Math.max(0, z - .74), z]
    const top = (z: number): Point => [s * .667, 1.415, z]
    as(`frame${s < 0 ? 'Left' : 'Right'}`, () => {
      window(s < 0 ? 'leftFront' : 'rightFront', [bottom(-.797), bottom(.72), top(.666), top(-.277)], 0x345268, .068, .031)
      const vent = (p: Point): Point => [p[0] + s * .006, p[1], p[2]]
      panel(silver, vent(bottom(-.438)), vent(top(-.21)), vent(top(-.191)), vent(bottom(-.42)))
    })
    window(s < 0 ? 'leftRear' : 'rightRear', [bottom(.72), bottom(1.37), top(.889), top(.666)], 0x2d4559, .084, .046)
    panel(shoulder, bottom(1.37), bottom(1.568), top(1.052), top(.889))
    panel(chrome, bottom(-.81), bottom(1.565), [s * .821, .93, 1.565], [s * .821, .91, -.81])
    box(chrome, [s * .67, 1.415, .39], [.025, .018, 1.346])
  }
  window('windscreen', [[-.814, .924, -.797], [.814, .924, -.797], [.667, 1.415, -.277], [-.667, 1.415, -.277]],
    0x38596b, .076, .033)
  window('rearWindow', [[-.814, .942, 1.568], [.814, .942, 1.568], [.667, 1.415, 1.052], [-.667, 1.415, 1.052]],
    0x314d60, .12, .078)
  // Two overlapping wipers, just above the chrome windscreen surround.
  for (const x of [-.61, .056]) {
    const blade = (dx: number, dy: number): Point => [x + dx, .967 + dy, -.762 + dy * 1.06]
    panel(rubber, blade(0, .012), blade(.588, .043), blade(.588, .056), blade(0, .025))
    panel(steel, blade(.17, -.02), blade(.32, .03), blade(.29, .032), blade(.14, -.018))
  }
  as('roof', () => {
    const row = (z: number, height: number) =>
      [-.667, -.602, 0, .602, .667].map((x, i): Point => [x, 1.415 + [0, .72, 1, .72, 0][i] * height, z])
    const rows = [row(-.277, 0), row(-.19, .035), row(.18, .053), row(.69, .05), row(.97, .035), row(1.052, 0)]
    for (let i = 1; i < rows.length; i++) bridge(parts, i === 1 ? shoulder : red, rows[i - 1], rows[i], true)
  })
  // Dash, seats and steering wheel share the driver rig's seating position.
  as('interior', () => {
    box(rubber, [0, .847, -.473], [1.525, .16, .64], .04)
    box(0x693d24, [0, .849, -.14], [1.42, .11, .047])
    for (const x of [-.48, -.36, -.24]) {
      disc(silver, [x, .88, -.108], .054, .024, 'z', 12)
      disc(recess, [x, .88, -.094], .047, .011, 'z', 12)
    }
    box(rubber, [0, .858, 1.327], [1.59, .14, .465])
    for (const s of sides) {
      box(leather, [s * .36, .362, .56], [.5, .127, .465], .039)
      box(leather, [s * .36, .685, .864], [.5, .61, .134], .051, .18)
      box(0x362b2d, [s * .36, 1.02, .929], [.275, .145, .104], .046, .18)
      for (let i = -2; i < 3; i++) box(0x4b3935, [s * .36 + .073 * i, .696, .789], [.052, .5, .012], 0, .18)
    }
    box(steel, [0, 1.312, -.308], [.205, .064, .028], .012)
  })
  as('steeringWheel', () => {
    const { at: [x, y, z], radius, tilt } = cockpit.wheel
    ring(0x753a22, [x, y, z], radius, .014, tilt)
    box(silver, [x, y, z], [radius * 2, .015, .027], 0, tilt)
    box(silver, [x, y - .066, z + .032], [.023, .017, .15], 0, tilt)
    disc(rubber, [x, y, z], .043, .042)
  })
}

function bumper(parts: Builder, end: -1 | 1) {
  const { box } = parts
  // A polished wraparound blade with a dark reflection under its rolled lip.
  const z = end > 0 ? 2.094 : 2.115
  box(silver, [0, .443, end * z], [1.808, .143, .16], .056)
  box(chrome, [0, .486, end * (z + .02)], [1.79, .068, .135], .031)
  box(steel, [0, .414, end * (z + .081)], [1.657, .027, .01])
  for (const s of sides) {
    box(chrome, [s * .862, .443, end * (z - .115)], [.123, .135, .315], .043)
    box(chrome, [s * .502, .46, end * (z + .071)], [.081, .213, .115], .031)
    box(steel, [s * .502, .451, end * (z + .127)], [.049, .156, .011])
  }
}

function rearBumperBar() {
  const parts = assembly()
  bumper(parts, 1)
  const mesh = parts.finish()
  mesh.name = 'RearBumper'
  mesh.position.set(0, .443, 2.094)
  mesh.geometry.translate(0, -.443, -2.094)
  mesh.material.roughness = .24
  return mesh
}

function nose(parts: Builder) {
  const { box, disc, panel, as } = parts
  box(shadow, [0, .404, -1.902], [1.71, .286, .382], .05)
  box(red, [0, .685, -1.996], [1.739, .359, .201], .066)
  box(recess, [0, .674, -2.092], [1.593, .288, .026], .012)
  as('frontBumper', () => bumper(parts, -1))
  as('grille', () => {
    box(rubber, [0, .674, -2.11], [1.378, .29, .029])
    for (const y of [.544, .806]) box(chrome, [0, y, -2.139], [1.356, .018, .027])
    for (let i = 1; i < 7; i++) box(silver, [0, .544 + i * .0374, -2.134], [1.263, .008, .016])
    box(chrome, [0, .678, -2.148], [.182, .259, .019])
    box(recess, [0, .678, -2.16], [.152, .238, .014])
    disc(silver, [0, .683, -2.172], .054, .012, 'z', 10)
    disc(0x282333, [0, .683, -2.179], .042, .006, 'z', 10)
    panel(glint, [-.029, .707, -2.185], [.029, .707, -2.185], [.007, .66, -2.185], [-.013, .672, -2.185])
  })
  for (const s of sides) {
    // Tall round wings rise above the bonnet before they wrap around the outer headlights.
    const wing = (z: number, x: number, y: number, crown: number): Point[] =>
      [[s * .663, y, z], [s * .711, crown + .015, z], [s * x, crown, z]]
    const wings = [
      wing(-2.093, .814, .83, .871), wing(-2.025, .814, .874, .877),
      wing(-1.83, .814, .898, .895), wing(-1.5, .814, .909, .924),
      wing(-1.11, .814, .922, .924), wing(-.812, .814, .928, .924),
    ]
    for (let i = 1; i < wings.length; i++) bridge(parts, shoulder, wings[i - 1], wings[i], s > 0)
    const gap = wings.map(row => row[0])
    bridge(parts, shadow, gap, gap.map(([x, y, z]): Point => [x - s * .013, y - .005, z]))
    box(rubber, [s * .674, .839, -1.444], [.032, .046, 1.274])
    const side = s < 0 ? 'Left' : 'Right'
    disc(red, [s * .711, .681, -2.064], .18, .123)
    box(shoulder, [s * .67, .854, -2.046], [.09, .04, .128], .018)
    function lamp(piece: Piece, x: number, y: number, r: number) {
      const centre = (z: number): Point => [s * x, y, z]
      disc(recess, centre(-2.123), r + .005, .031)
      as(piece, () => {
        disc(silver, centre(-2.143), r, .029)
        disc(glint, centre(-2.16), r - .01, .012)
        disc(steel, centre(-2.167), r - .017, .009)
        disc(0xb7c9dc, centre(-2.174), r - .026, .009)
        disc(0xe4eeed, centre(-2.18), (r - .026) * .78, .008)
        // The small facets at the bottom of the sealed beam catch the road colour.
        for (let i = -3; i <= 3; i++) {
          const dx = i * r * .19, h = Math.sqrt((r - .033) ** 2 - dx ** 2)
          box(0x9eaec3, [s * x + dx, y - h * .43, -2.186], [.006, h * .78, .006])
        }
        box(0xfffef2, [s * x - .011, y + r * .33, -2.187], [r * .87, .022, .008], 0, -.2)
      })
    }
    lamp(`head${side}`, .713, .683, .165)
    lamp(`spot${side}`, .428, .655, .111)
    box(chrome, [s * .688, .515, -2.169], [.18, .046, .079], .015)
    box(0xff9a32, [s * .69, .515, -2.21], [.133, .036, .01])
  }
}

function tail(parts: Builder) {
  const { as, panel, box, disc } = parts
  box(shadow, [0, .414, 1.905], [1.704, .303, .381], .062)
  box(red, [0, .703, 1.963], [1.725, .401, .259], .052)
  box(rubber, [0, .69, 2.094], [1.636, .249, .026], .012)
  as('tailgate', () => {
    panel(red, [-.712, .943, 1.563], [-.712, .958, 2.097], [.712, .958, 2.097], [.712, .943, 1.563])
    box(red, [0, .872, 2.075], [1.42, .17, .044])
    box(shadow, [0, .807, 2.102], [1.411, .014, .016])
    disc(chrome, [0, .865, 2.106], .032, .023, 'z', 12)
    disc(recess, [0, .865, 2.119], .023, .009, 'z', 12)
  })
  // The removable chrome moulding doubles as the loose deck trim on a rear impact.
  as('spoiler', () => box(chrome, [0, .941, 2.099], [1.469, .024, .023], .008))
  box(chrome, [0, .688, 2.117], [.487, .173, .033])
  box(recess, [0, .688, 2.139], [.454, .154, .019])
  as('plate', () => box(0xfff0cc, [0, .688, 2.154], [.423, .132, .018]))
  for (const s of sides) {
    panel(shoulder, [s * .71, .943, 1.562], [s * .814, .942, 1.562], [s * .814, .954, 2.094], [s * .71, .957, 2.094])
    box(shoulder, [s * .779, .868, 2.057], [.156, .17, .084], .023)
    box(chrome, [s * .55, .689, 2.112], [.528, .208, .028], .012)
    box(recess, [s * .55, .688, 2.13], [.502, .187, .018])
    as(s < 0 ? 'tailLeft' : 'tailRight', () => {
      for (const [x, width, tint] of [[.36, .088, 0xf3ebd8], [.487, .139, 0xfd2636], [.636, .139, 0xf0212f], [.752, .077, 0xff932d]]) {
        box(tint, [s * x, .69, 2.147], [width, .163, .032], .012)
        box(glint, [s * x, .749, 2.164], [width * .84, .008, .003])
        box(0x9b1920, [s * x, .643, 2.164], [width * .9, .009, .004])
      }
    })
  }
}

function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const s of sides) {
    disc(0x191a1d, [s * .12, 0, 0], .292, .008, 'x', 32)
    disc(chrome, [s * .126, 0, 0], .222, .014, 'x', 32)
    disc(steel, [s * .137, 0, 0], .204, .012, 'x', 32)
    disc(recess, [s * .143, 0, 0], .19, .013, 'x', 32)
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * .4
      const centre = (x: number, r: number): Point => [s * x, r * Math.cos(a), r * Math.sin(a)]
      box(chrome, centre(.151, .119), [.014, .17, .054], 0, a)
      box(steel, centre(.161, .127), [.008, .149, .037], 0, a)
      disc(chrome, centre(.163, .064), .011, .018, 'x', 6)
    }
    disc(chrome, [s * .158, 0, 0], .055, .029, 'x', 16)
    disc(rubber, [s * .175, 0, 0], .04, .011, 'x', 12)
    disc(red, [s * .184, 0, 0], .022, .007, 'x', 10)
  }
  return finish()
}

// A long straight-six sits fore and aft under the hinged bonnet.
function engineBlock() {
  const { box, disc, finish } = assembly()
  box(steel, [0, -.048, 0], [.406, .31, .75], .032)
  box(silver, [0, .107, 0], [.419, .053, .77], .014)
  box(red, [0, .162, 0], [.228, .089, .73], .032)
  for (let i = 0; i < 6; i++) {
    const z = i * .109 - .272
    disc(chrome, [-.137, .146, z], .023, .06, 'y', 8)
    box(0x86513c, [.256, .044, z], [.161, .063, .059], .021)
  }
  disc(rubber, [-.241, .135, -.058], .177, .092, 'y')
  disc(silver, [-.241, .189, -.058], .168, .023, 'y')
  disc(steel, [0, -.031, -.407], .133, .075)
  const mesh = finish()
  mesh.name = 'Engine'
  mesh.position.set(0, .654, -1.444)
  mesh.visible = false
  return mesh
}

export function createTorino(fine = false) {
  const parts = assembly(true)
  parts.box(recess, [0, .427, 0], [1.306, .401, 3.707], .044)
  parts.box(rubber, [0, .642, -1.438], [1.37, .059, 1.176])
  parts.box(red, [0, .904, -.802], [1.63, .046, .032])
  flanks(parts)
  cabin(parts)
  nose(parts)
  tail(parts)
  const shell = parts.finish()
  shell.material.roughness = .39
  const car = mountCar(fine, {
    name: 'Torino', shell, bonnet: bonnetPanel(), rearBumper: rearBumperBar(), tyre: wheel(), engine: engineBlock(), glazed: true,
    outlets: [[-.42, .205, 2.14]],
  })
  car.group.scale.setScalar(1.18)
  return car
}
