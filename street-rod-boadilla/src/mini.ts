import { assembly, cockpit, mountCar, tyreAssembly } from './rally-car.ts'
import type { Piece } from './car-parts.ts'

type Builder = ReturnType<typeof assembly>
type Point = [number, number, number]
type Quad = [Point, Point, Point, Point]
const sides = [-1, 1] as const
const green = 0x006246, light = 0x108060, shade = 0x004431, ivory = 0xfff3d9
const chrome = 0xd4e1ec, steel = 0x788898, rubber = 0x1c2026, black = 0x0d1016, leather = 0x582e1d

function band({ panel }: Builder, color: number, a: Point[], b: Point[]) {
  for (let i = 1; i < a.length; i++) panel(color, a[i - 1], a[i], b[i], b[i - 1])
}

// Skin the front and rear wings around the tyre openings, with a rolled black flare and a polished lip.
function sidesAndDoors(parts: Builder) {
  const { as, panel, box, disc } = parts
  for (const s of sides) {
    const suffix = s < 0 ? 'Left' : 'Right'
    const at = (x: number, y: number, z: number): Point => [s * x, y, z]
    const section = (z: number, bottom = .25) => {
      const w = .881 - Math.max(0, Math.abs(z) - 1.59) * .27
      return [at(w - .032, bottom, z), at(w, Math.max(bottom + .005, .42), z),
        at(w, .813, z), at(w - .009, .877, z), at(.823, .904, z)]
    }
    const skin = (a: Point[], b: Point[]) => {
      for (const [i, color] of [shade, green, green, light].entries()) panel(color, a[i], a[i + 1], b[i + 1], b[i])
    }
    for (const axle of [-1.22, 1.22]) {
      const flare = (angle: number, r: number, w: number) => at(w, .34 + r * Math.cos(angle), axle + r * Math.sin(angle))
      const arch = (r: number, w: number) => Array.from({ length: 19 }, (_, i) => flare((i - 9) * Math.PI / 18, r, w))
      const edge = arch(.39, .882)
      const curve = edge.map(([, y, z]) => section(z, y))
      for (let i = 1; i < curve.length; i++) skin(curve[i - 1], curve[i])
      const inner = arch(.374, .924), lip = arch(.379, .936)
      const well = arch(.374, .61)
      band(parts, black, well, inner)
      band(parts, black, well, well.map(([x, , z]) => [x, .254, z]))
      band(parts, chrome, inner, lip)
      band(parts, rubber, lip, arch(.42, .91))
      band(parts, rubber, arch(.42, .91), arch(.434, .879))
    }
    for (const [a, b] of [[-1.756, -1.61], [-.83, -.727], [.65, .83], [1.61, 1.756]]) skin(section(a), section(b))
    box(rubber, at(.777, .266, 0), [.18, .056, 1.67])
    box(chrome, at(.871, .282, 0), [.026, .021, 1.672])
    box(black, at(.754, .572, -.042), [.024, .632, 1.41])
    as(`door${suffix}`, () => {
      skin(section(-.727), section(.65))
      for (const z of [-.727, .65]) box(shade, at(.882, .59, z), [.007, .561, .011])
      for (const y of [.426, .765]) {
        box(light, at(.893, y, -.716), [.038, .048, .11], .012)
        disc(chrome, at(.913, y, -.731), .014, .062, 'y', 8)
      }
      box(shade, at(.889, .777, .447), [.019, .046, .211], .009)
      box(chrome, at(.911, .785, .452), [.041, .023, .176], .007)
      disc(chrome, at(.901, .716, .497), .018, .013, 'x', 12)
    })
    box(chrome, at(.876, .872, .434), [.015, .016, 2.353])
    as(`mirror${suffix}`, () => {
      box(steel, at(.915, .928, -.549), [.193, .023, .04], .009)
      disc(chrome, at(.991, .985, -.551), .077, .064, 'z', 18)
      disc(rubber, at(.991, .985, -.515), .066, .012, 'z', 18)
      disc(0xacc7d8, at(.991, .985, -.506), .06, .008, 'z', 18)
    })
    if (s < 0) {
      disc(black, at(.896, .8, 1.435), .057, .038, 'x', 16)
      disc(chrome, at(.919, .8, 1.435), .046, .022, 'x', 16)
      box(steel, at(.933, .8, 1.435), [.012, .016, .075])
    }
  }
}

function cabin(parts: Builder) {
  const { box, panel, as, disc, ring } = parts
  // The pane remains a single tagged quad for the crack shader. The surrounds belong to their frames.
  function window(name: Piece, corners: Quad, inset: number, tint: number) {
    const mid = [0, 1, 2].map(i => corners.reduce((sum, p) => sum + p[i], 0) / 4)
    let previous = corners
    for (const [amount, color] of [[inset, green], [inset + .023, chrome], [inset + .059, rubber]]) {
      const frame = corners.map(p => p.map((c, i) => c + (mid[i] - c) * amount) as Point) as Quad
      band(parts, color, [...previous, previous[0]], [...frame, frame[0]])
      previous = frame
    }
    as(name, () => panel(tint, ...previous))
  }
  for (const s of sides) {
    const low = (z: number): Point => [s * .823, .904, z]
    const high = (z: number): Point => [s * .747, 1.472, z]
    as(s < 0 ? 'frameLeft' : 'frameRight', () => {
      window(s < 0 ? 'leftFront' : 'rightFront', [low(-.732), low(.65), high(.65), high(-.453)], .055, 0x426371)
      const vent = ([x, y, z]: Point): Point => [x + .006 * s, y, z]
      panel(chrome, vent(low(-.386)), vent(low(-.37)), vent(high(-.241)), vent(high(-.257)))
    })
    window(s < 0 ? 'leftRear' : 'rightRear', [low(.65), low(1.536), high(1.416), high(.65)], .073, 0x345260)
    panel(green, low(1.536), low(1.713), high(1.529), high(1.416))
    // The seams of the pressed body run up the windscreen posts and rear pillars.
    for (const [base, top] of [[-.732, -.453], [1.682, 1.5]]) {
      panel(light, [s * .835, .904, base], [s * .835, .904, base + .023],
        [s * .759, 1.472, top + .023], [s * .759, 1.472, top])
    }
  }
  window('windscreen', [[-.823, .904, -.732], [.823, .904, -.732], [.747, 1.472, -.453], [-.747, 1.472, -.453]], .052, 0x42606f)
  window('rearWindow', [[-.823, .904, 1.713], [.823, .904, 1.713], [.747, 1.472, 1.529], [-.747, 1.472, 1.529]], .091, 0x385361)
  for (const x of [-.631, .022]) {
    const wipe = (dx: number, dy: number): Point => [x + dx, .934 + dy, -.73 + dy * .49]
    panel(black, wipe(0, .04), wipe(.573, .067), wipe(.573, .084), wipe(0, .057))
    panel(steel, wipe(.175, -.012), wipe(.191, -.012), wipe(.312, .06), wipe(.278, .06))
  }
  as('roof', () => {
    box(chrome, [0, 1.475, .538], [1.581, .04, 2.058], .019)
    box(ivory, [0, 1.495, .538], [1.55, .058, 2.034], .028)
    const row = (z: number, h: number, w: number) =>
      [-1, -.92, -.73, 0, .73, .92, 1].map((x, i): Point => [x * w, 1.516 + [0, .61, .83, 1, .83, .61, 0][i] * h, z])
    const rows = [row(-.479, 0, .737), row(-.396, .053, .771), row(.37, .088, .771),
      row(1.296, .064, .771), row(1.477, .04, .765), row(1.555, 0, .737)]
    for (let i = 1; i < rows.length; i++) band(parts, ivory, rows[i], rows[i - 1])
  })
  as('interior', () => {
    box(rubber, [0, .811, -.433], [1.578, .171, .551], .04)
    box(0x844826, [0, .815, -.148], [1.43, .148, .04], .013)
    for (const x of [-.157, 0, .157]) {
      const r = x ? .057 : .083
      disc(chrome, [x, .839, -.109], r, .054)
      disc(ivory, [x, .839, -.079], r - .01, .012)
      box(black, [x, .86, -.066], [.006, .042, .006])
    }
    box(leather, [0, .734, 1.481], [1.495, .351, .288], .063)
    for (const s of sides) {
      box(leather, [s * .36, .366, .557], [.538, .126, .491], .048)
      box(leather, [s * .36, .669, .857], [.514, .577, .144], .061, .139)
      for (let i = -2; i < 3; i++) box(0x76452c, [s * .36 + .077 * i, .671, .779], [.069, .462, .014], 0, .139)
    }
    box(rubber, [0, 1.347, -.417], [.235, .079, .032], .012)
  })
  as('steeringWheel', () => {
    const { at: [x, y, z], radius, tilt } = cockpit.wheel
    ring(leather, [x, y, z], radius, .016, tilt)
    box(chrome, [x, y, z], [.297, .019, .036], 0, tilt)
    box(steel, [x, y - .067, z + .03], [.024, .016, .147], 0, tilt)
    disc(black, [x, y, z], .036, .039)
  })
}

// The painted stripes converge toward the chrome grille. Each stripe is part of the hinged panel.
function bonnet() {
  const parts = assembly(), { panel, box, disc } = parts
  for (const s of sides) {
    const row = (z: number, y: number, offset: number) =>
      [0, offset, offset + .157, .498, .531].map((x, i): Point => [x * s, y - [0, .003, .011, .019, .031][i], z])
    const rows = [row(-1.781, .835, .122), row(-1.726, .871, .132), row(-1.556, .907, .148),
      row(-1.143, .937, .191), row(-.738, .938, .234)]
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i]
      for (let j = 0; j < a.length - 1; j++) panel(j === 1 ? ivory : green, a[j], b[j], b[j + 1], a[j + 1])
    }
    const edge = rows.map(r => r.at(-1)!)
    band(parts, shade, edge, edge.map(([x, y, z]) => [x, y - .052, z]))
    box(chrome, [s * .079, .864, -1.751], [.097, .019, .033], .007, -.46)
  }
  disc(chrome, [0, .873, -1.751], .046, .016, 'y', 16)
  disc(black, [0, .882, -1.751], .036, .01, 'y', 16)
  const mesh = parts.finish()
  mesh.name = 'Bonnet'
  mesh.position.set(0, .911, -.738)
  mesh.geometry.translate(0, -.911, .738)
  mesh.material.roughness = .33
  return mesh
}

function bumper({ box }: Builder, end: number) {
  box(steel, [0, .365, end * 1.808], [1.759, .105, .122], .044)
  box(chrome, [0, .387, end * 1.82], [1.746, .055, .12], .026)
  for (const s of sides) {
    box(chrome, [s * .835, .375, end * 1.723], [.102, .092, .197], .038)
    box(chrome, [s * .496, .381, end * 1.869], [.069, .168, .083], .028)
    box(steel, [s * .496, .378, end * 1.91], [.047, .107, .008])
  }
}

function nose(parts: Builder) {
  const { as, disc, box } = parts
  box(shade, [0, .369, -1.685], [1.631, .236, .181], .052)
  box(green, [0, .626, -1.69], [1.664, .421, .17], .067)
  as('frontBumper', () => bumper(parts, -1))
  as('grille', () => {
    box(chrome, [0, .625, -1.776], [1.013, .432, .078], .038)
    box(black, [0, .626, -1.812], [.966, .38, .027], .013)
    for (let i = 0; i < 9; i++) {
      const y = .462 + i * .041
      box(chrome, [0, y, -1.831], [.966 - .008 * Math.abs(i - 4), .014, .016])
    }
    box(chrome, [0, .831, -1.789], [1.039, .026, .085], .013)
  })
  for (const s of sides) {
    const suffix = s < 0 ? 'Left' : 'Right'
    // Round, proud headlamp nacelles with a rolled shoulder flowing back to the scuttle.
    const crown = (z: number, r: number) => Array.from({ length: 11 }, (_, i): Point =>
      [s * (.675 - .153 * Math.cos(i * Math.PI / 10)), .892 + r * Math.sin(i * Math.PI / 10), z])
    const rows = [crown(-1.731, .032), crown(-1.36, .053), crown(-.732, .014)]
    for (let i = 1; i < rows.length; i++) band(parts, light, rows[i], rows[i - 1])
    box(green, [s * .672, .829, -1.232], [.319, .147, 1.012], .033)
    disc(green, [s * .673, .748, -1.711], .176, .158)
    const lamp = (piece: Piece, x: number, y: number, z: number, r: number, tint: number) => as(piece, () => {
      disc(black, [s * x, y, z + .039], r + .005, .103)
      disc(chrome, [s * x, y, z - .013], r, .047)
      disc(steel, [s * x, y, z - .041], r - .014, .013)
      disc(tint, [s * x, y, z - .05], r - .023, .012)
      disc(0xfff9df, [s * x, y, z - .058], r * .616, .008)
      for (let i = -2; i <= 2; i++) {
        box(tint, [s * x + i * r * .218, y - r * .259, z - .066], [.007, (.71 - Math.abs(i) * .132) * r, .006])
      }
      box(0xfffffa, [s * x, y + r * .383, z - .064], [r * .773, .012, .008])
    })
    lamp(`head${suffix}`, .673, .748, -1.792, .158, 0xbecfdb)
    box(black, [s * .309, .471, -1.848], [.048, .196, .044])
    lamp(`spot${suffix}`, .309, .556, -1.862, .101, 0xffc15e)
    disc(chrome, [s * .67, .5, -1.774], .062, .046)
    disc(0xff932d, [s * .67, .5, -1.802], .048, .018)
  }
}

function tail(parts: Builder) {
  const { as, disc, box } = parts
  box(shade, [0, .384, 1.677], [1.656, .253, .218], .044)
  box(green, [0, .677, 1.678], [1.683, .452, .202], .063)
  box(black, [0, .663, 1.772], [1.206, .452, .041], .019)
  as('tailgate', () => {
    box(green, [0, .665, 1.787], [1.18, .429, .046], .022)
    box(chrome, [0, .76, 1.816], [.527, .044, .079], .015)
    disc(steel, [0, .82, 1.826], .029, .045, 'z', 12)
    box(chrome, [0, .82, 1.852], [.137, .019, .018], .008)
    for (const s of sides) box(chrome, [s * .418, .451, 1.835], [.049, .079, .031], .009)
  })
  as('spoiler', () => box(chrome, [0, .898, 1.76], [1.53, .021, .04], .009))
  box(chrome, [0, .621, 1.814], [.541, .191, .036], .016)
  box(black, [0, .621, 1.837], [.515, .169, .02])
  as('plate', () => box(ivory, [0, .621, 1.85], [.479, .15, .017]))
  for (const s of sides) {
    box(chrome, [s * .723, .626, 1.778], [.187, .367, .067], .032)
    box(black, [s * .723, .626, 1.808], [.163, .337, .041], .02)
    as(s < 0 ? 'tailLeft' : 'tailRight', () => {
      for (const [y, h, color] of [[.729, .101, 0xff881a], [.608, .126, 0xef1530], [.506, .059, 0xf6f2e4]]) {
        box(color, [s * .723, y, 1.837], [.143, h, .046], .017)
        box(0xffddbc, [s * .723, y + h * .23, 1.861], [.112, .007, .005])
      }
    })
  }
  const bar = assembly()
  bumper(bar, 1)
  const mesh = bar.finish()
  mesh.name = 'RearBumper'
  mesh.position.set(0, .365, 1.808)
  mesh.geometry.translate(0, -.365, -1.808)
  return mesh
}

function wheel() {
  const { box, disc, finish } = tyreAssembly()
  for (const s of sides) {
    disc(chrome, [s * .123, 0, 0], .205, .019, 'x')
    disc(black, [s * .135, 0, 0], .185, .015, 'x')
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4
      box(steel, [s * .145, .109 * Math.cos(a), .109 * Math.sin(a)], [.037, .167, .053], .012, a)
      if (i % 2 === 0) disc(chrome, [s * .17, .053 * Math.cos(a), .053 * Math.sin(a)], .011, .023, 'x', 6)
    }
    disc(chrome, [s * .151, 0, 0], .061, .041, 'x', 16)
    disc(black, [s * .178, 0, 0], .037, .016, 'x', 12)
  }
  return finish()
}

export function createMini(fine = false) {
  const parts = assembly(true)
  parts.box(black, [0, .404, 0], [1.255, .351, 3.435], .032)
  parts.box(rubber, [0, .573, -1.178], [1.34, .058, 1.135])
  parts.box(green, [0, .886, -.734], [1.638, .054, .05])
  sidesAndDoors(parts)
  cabin(parts)
  nose(parts)
  const rearBumper = tail(parts), shell = parts.finish()
  shell.material.roughness = .34
  const car = mountCar(fine, {
    name: 'Mini Cooper', shell, bonnet: bonnet(), rearBumper, tyre: wheel(), glazed: true,
    outlets: [[-.42, .205, 1.88]],
  })
  car.parts.engine.position.z = -1.212
  car.parts.engine.scale.set(.93, .93, .797)
  car.group.scale.setScalar(.943)
  return car
}
