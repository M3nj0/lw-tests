import type { Garment } from './cloth.ts'
import type { Figure } from './figure.ts'
import type { Loft, Piece, Point, Ring } from './loft.ts'
import type { Pose } from './pose.ts'

// Pamela gives the start of the race. She is the model for later characters: copy this file to make another one.
// The colours are darker than they look in the game, because its sun brightens them and nothing limits the exposure.
const palette = {
  skin: 0xc2a18f, skinShade: 0xb38f7d, navel: 0x7d5748, lip: 0xb0525e, lipLight: 0xbd6670, mouth: 0x4e1c24, white: 0xbdb9b2,
  iris: 0x4f9fd6, pupil: 0x16181e, lash: 0x3a2a20, lid: 0xb48a86, brow: 0x80633a,
  hair: 0xc9a656, hairLight: 0xd8bc72, hairShade: 0xa58140,
  tee: 0xb9b4ad, stripeA: 0xc4327a, stripeB: 0xbf9f30,
  denim: 0x4a76b0, denimLight: 0x7c9ecb, lining: 0x2c4470, belt: 0xb9b4ad, gold: 0xb08a2c,
  warmer: 0xbf9f30, warmerShade: 0xa68626, shoe: 0xb9b4ad, sole: 0x9a948a, pink: 0xc4327a,
}
type Color = keyof typeof palette

const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, .93, 0] },
  spine: { parent: 'hips', at: [0, 1.06, 0] },
  chest: { parent: 'spine', at: [0, 1.22, 0] },
  neck: { parent: 'chest', at: [0, 1.41, -.008] },
  head: { parent: 'neck', at: [0, 1.46, 0] },
  smile: { parent: 'head', at: [0, 1.503, .08] },
  laugh: { parent: 'head', at: [0, 1.503, .08] },
  open: { parent: 'head', at: [0, 1.58, .08] },
  blink: { parent: 'head', at: [0, 1.58, .08] },
  tail0: { parent: 'head', at: [-.03, 1.68, -.09] },
  tail1: { parent: 'tail0', at: [-.05, 1.728, -.14] },
  tail2: { parent: 'tail1', at: [-.088, 1.66, -.186] },
  tail3: { parent: 'tail2', at: [-.102, 1.57, -.186] },
}
for (const [side, x] of [['L', 1], ['R', -1]] as const) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [.05 * x, 1.375, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [.15 * x, 1.35, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [.15 * x, 1.1, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [.15 * x, .865, 0] }
  joints[`fingers${side}`] = { parent: `hand${side}`, at: [.15 * x, .785, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [.085 * x, .88, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [.085 * x, .48, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [.085 * x, .09, 0] }
}

const lofts: Loft[] = []
const pieces: Piece[] = []
const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { z?: number; x?: number; color?: Color } = {}): Ring => {
  const { z = 0, x = 0, ...more } = rest
  return { at: [x, y, z], rx, front, ...more }
}
const piece = (color: Color, bone: string, at: Point, shape: { box: Point; bevel?: number } | { plate: [number, number][]; depth: number } | { hoop: [number, number]; sides?: number }, turn?: Point) =>
  pieces.push({ color, bone, at, turn, ...shape })
const oval = (rx: number, ry: number, sides: number): [number, number][] =>
  Array.from({ length: sides }, (_, i) => {
    const a = 2 * Math.PI * (i + .5) / sides
    return [rx * Math.cos(a), ry * Math.sin(a)]
  })

// Bare waist between the top and the skirt.
lofts.push({
  sides: 14, color: 'skin', bones: 'spine', detail: 3,
  rings: [
    ring(.99, .142, .1, { back: .108, bones: 'hips' }),
    ring(1.025, .123, .094, { back: .095, bones: [['hips', .4], ['spine', .6]] }),
    ring(1.07, .108, .088, { back: .083, bones: 'spine' }),
    ring(1.115, .109, .089, { back: .084, bones: [['spine', .5], ['chest', .5]] }),
    ring(1.16, .12, .095, { back: .089, bones: 'chest' }),
    ring(1.2, .128, .1, { back: .092 }),
  ],
})
// A soft hollow with a small shadow under its upper edge.
piece('skinShade', 'spine', [0, 1.058, .0906], { plate: oval(.0072, .0112, 14), depth: .004 }, [-7, 0, 0])
piece('navel', 'spine', [0, 1.0598, .0914], { plate: [[0, .0072], [.0026, .0048], [.0034, .001], [.0022, -.0034], [0, -.0052], [-.0022, -.0034], [-.0034, .001], [-.0026, .0048]], depth: .004 }, [-7, 0, 0])
// One number makes the chest fuller or flatter.
const bust = 1.3
// Striped cropped top with a wide, high neck.
lofts.push({
  sides: 16, color: 'tee', bones: 'chest', detail: 3,
  rings: [
    ring(1.146, .128, .128, { back: .096, color: 'stripeA', pair: .024 * bust }),
    ring(1.162, .13, .134, { back: .097, color: 'tee', pair: .042 * bust }),
    ring(1.186, .137, .141, { back: .098, color: 'stripeA', pair: .06 * bust }),
    ring(1.213, .146, .146, { back: .099, color: 'tee', pair: .064 * bust }),
    ring(1.243, .151, .143, { back: .1, color: 'stripeB', pair: .056 * bust }),
    ring(1.275, .154, .132, { back: .1, color: 'tee', pair: .036 * bust }),
    ring(1.31, .16, .112, { back: .098, pair: .013 * bust }),
    ring(1.345, .18, .084, { back: .078, z: -.002, pair: .004 * bust }),
    ring(1.368, .164, .06, { back: .064, z: -.004 }),
    ring(1.392, .112, .054, { back: .06, z: -.006 }),
    ring(1.41, .068, .05, { back: .054, z: -.007 }),
  ],
})
// Short denim skirt, cut in an A line.
lofts.push({
  sides: 16, color: 'denimLight', bones: 'hips', detail: 3,
  rings: [
    ring(.665, .236, .172, { back: .192, legs: .7 }),
    ring(.687, .235, .17, { back: .191, legs: .7, color: 'denim' }),
    ring(.78, .232, .155, { back: .188, legs: .6 }),
    ring(.86, .224, .138, { back: .18, legs: .3 }),
    ring(.92, .205, .123, { back: .16 }),
    ring(.97, .168, .109, { back: .126 }),
    ring(1.0, .14, .1, { back: .106 }),
  ],
})
lofts.push({
  sides: 16, color: 'lining', bones: 'hips', end: 'flat',
  rings: [ring(.671, .23, .166, { back: .186, legs: .7 }), ring(.74, .19, .134, { back: .15, legs: .5 })],
})
lofts.push({
  sides: 16, color: 'belt', bones: 'hips', start: 'flat', end: 'flat',
  rings: [ring(.982, .162, .11, { back: .121 }), ring(1.018, .137, .103, { back: .108 })],
})
piece('gold', 'hips', [0, 1.003, .108], { box: [.05, .036, .012], bevel: .004 })
for (const x of [-1, 1]) piece('denimLight', 'hips', [.1 * x, .93, .1], { box: [.062, .006, .01] }, [0, 38 * x, -24 * x])
piece('denimLight', 'hips', [0, .825, .142], { box: [.005, .24, .004] }, [-10, 0, 0])

// Neck and head.
lofts.push({
  sides: 10, color: 'skinShade', bones: 'chest',
  rings: [
    ring(1.38, .066, .044, { z: -.01 }),
    ring(1.415, .047, .044, { z: -.01, bones: 'neck' }),
    ring(1.445, .043, .043, { z: -.008 }),
    ring(1.5, .044, .044, { z: -.004, bones: 'head' }),
  ],
})
lofts.push({
  sides: 14, color: 'skin', bones: 'head', detail: 3, start: [0, 1.453, .05], end: [0, 1.686, -.01],
  rings: [
    // A square jaw: wide down to its angle, then a broad, flat chin.
    ring(1.459, .027, .028, { back: .034, z: .047, square: .5 }),
    ring(1.477, .044, .05, { back: .054, z: .031, square: .5 }),
    ring(1.5, .059, .068, { back: .068, z: .015, square: .45 }),
    ring(1.53, .071, .08, { back: .08, z: .006, square: .2 }),
    ring(1.556, .0755, .084, { back: .088, z: .003 }),
    ring(1.585, .075, .083, { back: .092, z: .002 }),
    ring(1.612, .074, .087, { back: .094 }),
    ring(1.645, .067, .078, { back: .088, z: -.003 }),
    ring(1.672, .044, .05, { back: .06, z: -.008 }),
  ],
})
const eyeSize = 1.28
for (const x of [-1, 1]) {
  const eye: Point = [.032 * x, 1.573, .083]
  const turn: Point = [0, 13 * x, 0]
  // Outlines are drawn for her left eye, from the nose outwards.
  const outward = (plate: [number, number][]): [number, number][] => x > 0 ? plate : plate.map(([a, b]): [number, number] => [-a, b]).reverse()
  // The blue is a little larger than life, so it survives the distance to the camera.
  const layer = (color: Color, bone: string, dx: number, dy: number, dz: number, plate: [number, number][]) =>
    piece(color, bone, [eye[0] + dx, eye[1] + dy, eye[2] + dz], { plate: plate.map(([a, b]) => [a * eyeSize, b * eyeSize]), depth: .006 }, turn)
  layer('white', 'head', 0, 0, 0, outward([[-.0165, -.001], [-.011, -.0055], [-.003, -.0075], [.006, -.0068], [.013, -.003], [.0178, .003], [.012, .0062], [.004, .0078], [-.005, .0074], [-.012, .0042]]))
  // The upper lid covers the top of the blue, which keeps her look relaxed.
  layer('iris', 'head', -.001 * x, .0012, .0015, oval(.009, .009, 14))
  layer('pupil', 'head', -.001 * x, .0012, .0028, oval(.004, .004, 10))
  layer('white', 'head', .0025 - .001 * x, .0042, .004, oval(.002, .002, 6))
  layer('lash', 'open', 0, 0, .0045, outward([[-.0168, -.0005], [-.012, .0042], [-.005, .0072], [.004, .0074], [.012, .0056], [.0178, .0026], [.0232, .0064], [.0138, .0092], [.004, .0108], [-.005, .01], [-.0125, .0066]]))
  layer('lid', 'open', 0, 0, .0032, outward([[-.0125, .0066], [-.005, .01], [.004, .0108], [.0138, .0092], [.02, .0074], [.0138, .0128], [.004, .0144], [-.0055, .0136]]))
  layer('skinShade', 'blink', 0, 0, .0052, [[-.018, -.006], [.018, -.006], [.0175, .006], [.0095, .0105], [-.0095, .0105], [-.0175, .006]])
  layer('lash', 'blink', 0, -.006, .0062, [[-.0185, -.0025], [.0185, -.0025], [.0165, .0015], [-.0165, .0015]])
  piece('brow', 'head', [.034 * x, 1.6, .087], { plate: outward([[-.0165, -.003], [-.006, .0012], [.007, .0042], [.022, .0018], [.0075, .0082], [-.006, .0066], [-.017, .0028]]), depth: .008 }, turn)
  // Ears and big earrings.
  piece('skinShade', 'head', [.075 * x, 1.558, -.004], { box: [.012, .036, .022], bevel: .004 }, [0, 0, -6 * x])
  piece('stripeA', 'head', [.082 * x, 1.521, 0], { plate: [[-.013, .014], [0, -.016], [.013, .014]], depth: .004 }, [0, 55 * x, 0])
}
// Nose: a small wedge whose tip turns up.
lofts.push({
  sides: 4, color: 'skin', bones: 'head', start: [0, 1.534, .087], end: [0, 1.572, .082],
  rings: [ring(1.5375, .0098, .0125, { z: .086, back: .01, color: 'skinShade' }), ring(1.543, .0084, .0152, { z: .086, back: .01, color: 'skin' }), ring(1.558, .005, .0062, { z: .084, back: .01 })],
})
// A fuller lower lip under a darker upper one, with the corners turned up.
piece('lipLight', 'smile', [0, 1.5045, .085], { plate: [[-.019, .0036], [-.012, .0008], [0, -.001], [.012, .0008], [.019, .0036], [.013, -.0058], [.006, -.0092], [0, -.01], [-.006, -.0092], [-.013, -.0058]], depth: .01 })
piece('lip', 'smile', [0, 1.5045, .0855], { plate: [[-.021, .0042], [-.012, .0012], [0, -.0006], [.012, .0012], [.021, .0042], [.012, .0052], [.0045, .0072], [0, .0058], [-.0045, .0072], [-.012, .0052]], depth: .01 })
piece('mouth', 'smile', [0, 1.5045, .086], { plate: [[-.0195, .0042], [-.012, .0006], [0, -.0012], [.012, .0006], [.0195, .0042], [.012, .0016], [0, -.0002], [-.012, .0016]], depth: .01 })
piece('lip', 'laugh', [0, 1.506, .0855], { plate: [[-.0265, .008], [-.02, -.01], [-.009, -.021], [.009, -.021], [.02, -.01], [.0265, .008], [.009, .0055], [-.009, .0055]], depth: .012 })
piece('mouth', 'laugh', [0, 1.506, .0868], { plate: [[-.021, .0045], [-.0155, -.0085], [-.007, -.0165], [.007, -.0165], [.0155, -.0085], [.021, .0045], [.008, .0025], [-.008, .0025]], depth: .012 })
piece('white', 'laugh', [0, 1.506, .0878], { plate: [[-.0205, .0042], [-.0165, -.0045], [.0165, -.0045], [.0205, .0042], [.008, .0025], [-.008, .0025]], depth: .012 })

// Big hair: a teased crown, a fringe and a high ponytail.
lofts.push({
  sides: 14, color: 'hairShade', bones: 'head', start: 'flat', end: [0, 1.736, -.026],
  rings: [
    ring(1.468, .05, .02, { back: .05, z: -.05 }),
    ring(1.505, .074, .028, { back: .07, z: -.042, color: 'hair' }),
    ring(1.56, .088, .036, { back: .084, z: -.034 }),
    ring(1.605, .094, .06, { back: .094, z: -.026, color: 'hairLight' }),
    ring(1.635, .094, .106, { back: .1, z: -.022, color: 'hair' }),
    ring(1.672, .087, .108, { back: .097, z: -.021, color: 'hairLight' }),
    ring(1.705, .069, .088, { back: .08, z: -.022, color: 'hair' }),
    ring(1.727, .04, .05, { back: .048, z: -.024, color: 'hairLight' }),
  ],
})
const lock = (color: Color, from: Point, to: Point, width: number, depth: number, bulge = 0) => {
  const along = (k: number, i: 0 | 1 | 2) => from[i] + (to[i] - from[i]) * k
  // A lock swells in the middle and ends blunt, so a row of them reads as hair and not as spikes.
  lofts.push({
    sides: 5, color, bones: 'head', start: from, end: to,
    rings: [
      { at: [from[0], from[1] - .004, from[2]], rx: width, front: depth },
      { at: [along(.45, 0), along(.45, 1), along(.45, 2) + bulge], rx: width * 1.15, front: depth * 1.1 },
      { at: [along(.86, 0), along(.86, 1), along(.86, 2) + bulge * .35], rx: width * .55, front: depth * .6 },
    ],
  })
}
const fringe: [Color, number, number, number, number][] = [
  // colour, x at the top, x at the tip, height of the tip, depth of the tip
  ['hair', -.07, -.084, 1.572, .04], ['hairLight', -.054, -.064, 1.602, .068], ['hair', -.034, -.036, 1.617, .087],
  ['hairLight', -.012, -.01, 1.623, .094], ['hair', .01, .016, 1.626, .094], ['hairLight', .032, .042, 1.622, .086],
  ['hair', .052, .064, 1.606, .068], ['hairLight', .068, .085, 1.572, .04],
]
for (const [color, top, tip, y, z] of fringe) lock(color, [top * .8, 1.7, .056 - Math.abs(top) * .5], [tip, y, z], .018, .011, .01)
for (const x of [-1, 1]) {
  lock('hair', [.08 * x, 1.63, .024], [.088 * x, 1.475, .026], .012, .018)
  lock('hairShade', [.082 * x, 1.61, -.002], [.082 * x, 1.455, -.012], .012, .02)
}
piece('pink', 'tail0', [-.034, 1.692, -.1], { hoop: [.026, .014], sides: 8 }, [50, 0, 18])
lofts.push({
  sides: 8, color: 'hair', bones: 'tail0', start: [-.03, 1.67, -.08], end: [-.112, 1.4, -.15],
  rings: [
    ring(1.695, .024, .024, { x: -.034, z: -.105 }),
    ring(1.728, .04, .034, { x: -.05, z: -.14, bones: 'tail1', color: 'hairLight' }),
    ring(1.7, .056, .044, { x: -.072, z: -.172, bones: [['tail1', .5], ['tail2', .5]], color: 'hair' }),
    ring(1.645, .06, .048, { x: -.09, z: -.186, bones: 'tail2', color: 'hairLight' }),
    ring(1.57, .054, .044, { x: -.102, z: -.186, bones: 'tail3', color: 'hair' }),
    ring(1.485, .036, .032, { x: -.108, z: -.172, color: 'hairShade' }),
  ],
})

for (const [side, x] of [['L', 1], ['R', -1]] as const) {
  const arm = .15 * x, leg = .085 * x
  const upper = `upperArm${side}`, fore = `foreArm${side}`, hand = `hand${side}`, fingers = `fingers${side}`
  const thigh = `thigh${side}`, shin = `shin${side}`, foot = `foot${side}`
  // The round top of the sleeve turns inside the shoulder.
  lofts.push({
    sides: 8, color: 'tee', bones: upper, detail: 3, start: [arm, 1.374, 0], end: 'flat',
    rings: [
      ring(1.366, .028, .034, { x: arm }), ring(1.344, .044, .05, { x: arm }), ring(1.31, .049, .055, { x: arm }),
      ring(1.262, .052, .057, { x: arm, color: 'stripeA' }), ring(1.236, .053, .058, { x: arm }),
    ],
  })
  lofts.push({
    sides: 8, color: 'skin', bones: upper, detail: 3,
    rings: [
      ring(1.26, .041, .043, { x: arm }), ring(1.18, .037, .04, { x: arm }),
      ring(1.13, .033, .035, { x: arm, bones: [[upper, .8], [fore, .2]] }),
      ring(1.1, .032, .034, { x: arm, bones: [[upper, .5], [fore, .5]] }),
      ring(1.07, .034, .036, { x: arm, bones: [[upper, .2], [fore, .8]] }),
      ring(1.03, .035, .037, { x: arm, bones: fore }), ring(.95, .028, .031, { x: arm }),
      ring(.885, .0195, .024, { x: arm }), ring(.862, .018, .025, { x: arm, bones: hand }),
      ring(.835, .0165, .033, { x: arm }), ring(.792, .0155, .034, { x: arm, bones: [[hand, .5], [fingers, .5]] }),
      ring(.745, .013, .03, { x: arm, bones: fingers }), ring(.705, .009, .021, { x: arm }),
    ],
    end: [arm, .695, 0],
  })
  lofts.push({
    sides: 5, color: 'skin', bones: hand, start: [arm, .85, .016], end: [arm - .012 * x, .757, .052],
    rings: [ring(.838, .011, .012, { x: arm, z: .026 }), ring(.8, .0105, .011, { x: arm - .006 * x, z: .046 }), ring(.772, .008, .008, { x: arm - .011 * x, z: .052 })],
  })
  if (side === 'R') for (const [y, color] of [[.905, 'stripeB'], [.921, 'pink'], [.937, 'stripeB']] as const) {
    piece(color, fore, [arm, y, 0], { hoop: [.032, .006] })
  }
  lofts.push({
    sides: 10, color: 'skin', bones: thigh, detail: 3, start: 'flat',
    rings: [
      ring(.78, .091, .098, { x: leg }), ring(.66, .084, .091, { x: leg }), ring(.57, .069, .075, { x: leg, z: .002 }),
      ring(.505, .056, .061, { x: leg, z: .004, bones: [[thigh, .8], [shin, .2]] }),
      ring(.48, .054, .06, { x: leg, z: .006, bones: [[thigh, .5], [shin, .5]] }),
      ring(.45, .051, .055, { x: leg, z: .003, bones: [[thigh, .15], [shin, .85]] }),
      ring(.4, .053, .053, { back: .06, x: leg, z: -.003, bones: shin }), ring(.345, .056, .053, { back: .067, x: leg, z: -.004 }),
      ring(.29, .052, .05, { back: .06, x: leg, z: -.003 }),
    ],
  })
  // Slouched leg warmers.
  lofts.push({
    sides: 10, color: 'warmer', bones: shin, start: 'flat', end: 'flat',
    rings: [
      ring(.312, .057, .058, { back: .064, x: leg }), ring(.3, .066, .066, { back: .073, x: leg, z: -.002, color: 'warmerShade' }),
      ring(.262, .058, .059, { back: .063, x: leg, color: 'warmer' }), ring(.232, .067, .068, { back: .072, x: leg, color: 'warmerShade' }),
      ring(.198, .055, .057, { back: .06, x: leg, color: 'warmer' }), ring(.165, .065, .068, { back: .069, x: leg, z: .002, color: 'warmerShade' }),
      ring(.132, .056, .06, { back: .061, x: leg, z: .003, color: 'warmer', bones: [[shin, .6], [foot, .4]] }),
      ring(.108, .06, .066, { back: .064, x: leg, z: .004, bones: foot }),
    ],
  })
  // High-top trainers.
  lofts.push({
    sides: 12, color: 'sole', bones: foot, start: 'flat', end: 'flat',
    rings: [ring(0, .046, .14, { back: .09, x: leg, z: .03 }), ring(.028, .048, .144, { back: .092, x: leg, z: .03 })],
  })
  lofts.push({
    sides: 12, color: 'shoe', bones: foot, end: 'flat',
    rings: [
      ring(.026, .044, .134, { back: .086, x: leg, z: .03 }), ring(.05, .043, .124, { back: .086, x: leg, z: .028 }),
      ring(.072, .041, .092, { back: .083, x: leg, z: .022 }), ring(.095, .041, .054, { back: .064, x: leg, z: .006 }),
      ring(.13, .043, .048, { back: .05, x: leg }),
    ],
  })
  piece('sole', foot, [leg, .042, .143], { box: [.06, .026, .034], bevel: .01 }, [-16, 0, 0])
  for (const out of [-1, 1]) piece('pink', foot, [leg + .0405 * out, .056, .018], { box: [.008, .017, .07] }, [16, 0, 0])
  for (const [y, z] of [[.076, .098], [.088, .076]]) piece('pink', foot, [leg, y, z], { box: [.04, .006, .009] }, [35, 0, 0])
}

export const pamela: Figure = {
  name: 'Pamela', height: 2.11, drawnHeight: 1.686, detail: 2, tone: 1,
  palette, joints, lofts, pieces, scales: { head: 1.07 },
  faces: { smile: ['smile', 'open'], laugh: ['laugh', 'open'], blink: ['smile', 'blink'], laughBlink: ['laugh', 'blink'] },
  soles: ['L', 'R'].flatMap(side => [[0, -.062], [0, .174], [.044, .03], [-.044, .03]].map(([dx, z]) => (
    { joint: `foot${side}`, at: [(side === 'L' ? .085 : -.085) + dx, 0, z] as const }))),
  pelvis: 'hips', legs: ['L', 'R'].map(side => ({ thigh: `thigh${side}`, shin: `shin${side}`, foot: `foot${side}` })),
  tail: ['tail0', 'tail1', 'tail2', 'tail3'], tailTip: [-.112, 1.4, -.15],
}

// Her own jacket, the flag of the race. Its size is for the height she is drawn at.
export const jacket: Garment = {
  size: [.5, .56], grid: [9, 9], grip: [3, 4, 5], sleeve: { width: .13, length: .48, rows: 7 },
  colors: { outside: 0xc4327a, inside: 0xbf9f30, trim: 0xb9b4ad }, tone: 1,
}

export const poses = {
  // The jacket hangs by her side.
  idle: {
    // Her weight is on her right leg, so that hip is the higher one and the pelvis sits over that foot.
    sway: [-.04, -.012, 0],
    turns: {
      hips: [0, 0, -4], spine: [1, 0, 5], chest: [-3, 0, 1], neck: [2, 0, 0], head: [-1, 0, -2],
      thighL: [-9, 9, 6], shinL: [13, 0, 0], footL: [-4, 8, -4], thighR: [0, -5, -4], footR: [0, -5, 1],
      upperArmL: [-4, 0, 17], foreArmL: [-14, 0, 0], fingersL: [0, 0, -75],
      upperArmR: [6, 0, -13], foreArmR: [-20, 0, 0], fingersR: [0, 0, 22],
    },
  },
  // The same with her weight on the other leg.
  idleOther: {
    sway: [.04, -.012, 0],
    turns: {
      hips: [0, 0, 4], spine: [1, 0, -5], chest: [-3, 0, -1], neck: [2, 0, 0], head: [-1, 0, 2],
      thighR: [-9, -9, -6], shinR: [13, 0, 0], footR: [-4, -8, 4], thighL: [0, 5, 4], footL: [0, 5, -1],
      upperArmL: [-2, 0, 19], foreArmL: [-10, 0, 0], fingersL: [0, 0, -75],
      upperArmR: [2, 0, -12], foreArmR: [-26, 0, 0], fingersR: [0, 0, 22],
    },
  },
  // Up on her toes with the jacket high.
  raised: {
    turns: {
      hips: [0, 0, -2], spine: [-3, 0, 3], chest: [-5, 0, 4], neck: [-2, 0, 0], head: [-5, 0, -4],
      shoulderL: [0, 0, 20], upperArmL: [-6, 0, 142], foreArmL: [-12, 0, 0], fingersL: [0, 0, -75],
      upperArmR: [4, 0, -38], foreArmR: [-38, 0, 0], fingersR: [0, 0, 16],
      thighL: [-3, 5, 5], thighR: [2, -5, -5], footL: [24, 6, 0], footR: [22, -6, 0],
    },
  },
  // Stretched and still: get ready.
  ready: {
    turns: {
      spine: [-4, 0, 2], chest: [-8, 0, 3], head: [0, 0, -3],
      shoulderL: [0, 0, 22], upperArmL: [8, 0, 152], fingersL: [0, 0, -75],
      upperArmR: [14, 0, -24], foreArmR: [-30, 0, 0], fingersR: [0, 0, 30],
      thighL: [0, 4, 4], thighR: [0, -4, -4], footL: [30, 4, 0], footR: [30, -4, 0],
    },
  },
  // The jacket is down: go.
  drop: {
    turns: {
      hips: [6, 0, 0], spine: [10, 0, -3], chest: [16, 0, -7], neck: [-8, 0, 0], head: [-16, 0, 0],
      upperArmL: [-26, 0, 22], foreArmL: [-10, 0, 0], fingersL: [0, 0, -75],
      upperArmR: [30, 0, -42], foreArmR: [-24, 0, 0], fingersR: [0, 0, 16],
      thighL: [-24, 5, 7], shinL: [39, 0, 0], footL: [-21, 4, -6], thighR: [-20, -5, -7], shinR: [36, 0, 0], footR: [-22, -4, 6],
    },
  },
  // Both arms up, for the jump after the start.
  cheer: {
    turns: {
      spine: [-4, 0, 0], chest: [-8, 0, 0], head: [-6, 0, 0],
      shoulderL: [0, 0, 16], upperArmL: [-8, 0, 138], foreArmL: [-20, 0, 0], fingersL: [0, 0, -75],
      shoulderR: [0, 0, -16], upperArmR: [-8, 0, -140], foreArmR: [-30, 0, 0], fingersR: [0, 0, 80],
      thighL: [-12, 5, 6], shinL: [24, 0, 0], footL: [20, 0, 0], thighR: [4, -5, -6], shinR: [40, 0, 0], footR: [24, 0, 0],
    },
  },
  // Walking. The legs follow the feet, which whoever walks her places.
  walk: {
    turns: {
      spine: [3, 0, 0], chest: [2, 0, 0], head: [-3, 0, 0], thighL: [0, 5, 0], thighR: [0, -5, 0],
      upperArmL: [2, 0, 11], foreArmL: [-12, 0, 0], fingersL: [0, 0, -75],
      upperArmR: [4, 0, -9], foreArmR: [-22, 0, 0], fingersR: [0, 0, 22],
    },
  },
  // Greets the car as it arrives, with her free hand.
  greet: {
    sway: [-.04, -.012, 0],
    turns: {
      hips: [0, 0, -4], spine: [0, 0, 5], chest: [-4, 0, 3], head: [-2, 0, -4],
      thighL: [-9, 9, 6], shinL: [13, 0, 0], footL: [-4, 8, -4], thighR: [0, -5, -4], footR: [0, -5, 1],
      upperArmL: [-4, 0, 17], foreArmL: [-14, 0, 0], fingersL: [0, 0, -75],
      shoulderR: [0, 0, -10], upperArmR: [-10, 0, -118], foreArmR: [-20, 0, -40], fingersR: [0, 0, 8],
    },
  },
} satisfies Record<string, Pose>
