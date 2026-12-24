import type { Figure } from './figure.ts'
import type { Loft, Piece, Point, Ring } from './loft.ts'

// The driver of the car: an adult in a helmet, overalls, gloves and boots. An original character, built like Pamela.
// He is drawn 1.86 m tall with his helmet on. His poses are in driver-poses.ts, because he moves with a rig of his own.
const palette = {
  suit: 0xa8402a, suitShade: 0x863020, band: 0xc9bda6, belt: 0x2a2b33, zip: 0xc9bda6,
  glove: 0x2a2b33, boot: 0x23242b, sole: 0x55504c,
  helmet: 0xd2c8b4, helmetStripe: 0xbf6a1e, visor: 0x171c26, trim: 0x2a2b33,
  skin: 0xb08a72, skinShade: 0x97725c, hair: 0x33241c, white: 0xb9b5ae, eye: 0x1d1a1a,
}
type Color = keyof typeof palette

const joints: Figure['joints'] = {
  root: { at: [0, 0, 0] },
  hips: { parent: 'root', at: [0, .98, 0] },
  spine: { parent: 'hips', at: [0, 1.1, 0] },
  chest: { parent: 'spine', at: [0, 1.27, 0] },
  neck: { parent: 'chest', at: [0, 1.5, -.012] },
  head: { parent: 'neck', at: [0, 1.555, 0] },
  helmet: { parent: 'head', at: [0, 1.7, 0] },
  bare: { parent: 'head', at: [0, 1.7, 0] },
}
for (const [side, x] of [['L', 1], ['R', -1]] as const) {
  joints[`shoulder${side}`] = { parent: 'chest', at: [.06 * x, 1.46, 0] }
  joints[`upperArm${side}`] = { parent: `shoulder${side}`, at: [.2 * x, 1.43, 0] }
  joints[`foreArm${side}`] = { parent: `upperArm${side}`, at: [.2 * x, 1.15, 0] }
  joints[`hand${side}`] = { parent: `foreArm${side}`, at: [.2 * x, .89, 0] }
  joints[`thigh${side}`] = { parent: 'hips', at: [.1 * x, .94, 0] }
  joints[`shin${side}`] = { parent: `thigh${side}`, at: [.1 * x, .51, 0] }
  joints[`foot${side}`] = { parent: `shin${side}`, at: [.1 * x, .09, 0] }
}

const lofts: Loft[] = []
const pieces: Piece[] = []
const ring = (y: number, rx: number, front: number, rest: Partial<Ring> & { z?: number; x?: number; color?: Color } = {}): Ring => {
  const { z = 0, x = 0, ...more } = rest
  return { at: [x, y, z], rx, front, ...more }
}

// The overalls, from the seat to the collar. A light band across the chest and the back shows from behind the car.
lofts.push({
  sides: 12, color: 'suit', bones: 'hips', detail: 2, start: [0, .87, 0],
  rings: [
    ring(.885, .1, .085, { back: .1 }), ring(.93, .165, .118, { back: .135 }), ring(.99, .17, .122, { back: .132 }),
    ring(1.04, .16, .118, { back: .118, color: 'belt' }), ring(1.075, .157, .117, { back: .115, color: 'suit', bones: [['hips', .4], ['spine', .6]] }),
    ring(1.14, .162, .122, { back: .115, bones: 'spine' }), ring(1.22, .176, .13, { back: .122, bones: [['spine', .5], ['chest', .5]] }),
    ring(1.29, .19, .137, { back: .13, bones: 'chest', color: 'band' }), ring(1.36, .2, .134, { back: .133, color: 'suit' }),
    ring(1.42, .205, .112, { back: .122 }), ring(1.465, .176, .088, { back: .1, z: -.004 }),
    ring(1.495, .11, .074, { back: .078, z: -.008, color: 'band' }), ring(1.525, .078, .07, { back: .07, z: -.008 }),
  ],
})
pieces.push({ color: 'zip', bone: 'spine', at: [0, 1.16, .126], box: [.012, .2, .008], turn: [-3, 0, 0] })
for (const x of [-1, 1]) pieces.push({ color: 'suitShade', bone: 'chest', at: [.095 * x, 1.4, .122], box: [.075, .05, .012], turn: [-14, 12 * x, 0] })

// Neck and head. The helmet hides them until he takes it off.
lofts.push({
  sides: 8, color: 'skinShade', bones: 'chest',
  rings: [ring(1.49, .06, .052, { z: -.01 }), ring(1.53, .054, .05, { z: -.008, bones: 'neck' }), ring(1.6, .054, .052, { z: -.004, bones: 'head' })],
})
lofts.push({
  sides: 12, color: 'skin', bones: 'head', detail: 2, start: [0, 1.548, .05], end: [0, 1.795, -.01],
  rings: [
    ring(1.556, .036, .034, { back: .036, z: .046, square: .6 }), ring(1.576, .056, .056, { back: .056, z: .03, square: .6 }),
    ring(1.605, .069, .076, { back: .07, z: .014, square: .45 }), ring(1.645, .077, .086, { back: .086, z: .004, square: .15 }),
    ring(1.7, .078, .088, { back: .096 }), ring(1.75, .07, .078, { back: .088, z: -.003 }), ring(1.782, .042, .046, { back: .056, z: -.008 }),
  ],
})
for (const x of [-1, 1]) {
  pieces.push({ color: 'white', bone: 'head', at: [.032 * x, 1.688, .085], box: [.03, .016, .008], turn: [0, 14 * x, 0] })
  pieces.push({ color: 'eye', bone: 'head', at: [.031 * x, 1.688, .09], box: [.013, .015, .006], turn: [0, 14 * x, 0] })
  pieces.push({ color: 'hair', bone: 'head', at: [.034 * x, 1.713, .088], box: [.042, .012, .012], turn: [0, 14 * x, -5 * x] })
  pieces.push({ color: 'skinShade', bone: 'head', at: [.08 * x, 1.672, -.004], box: [.014, .042, .026], bevel: .005 })
}
lofts.push({
  sides: 4, color: 'skin', bones: 'head', start: [0, 1.638, .09], end: [0, 1.69, .084],
  rings: [ring(1.643, .014, .02, { z: .086, back: .01, color: 'skinShade' }), ring(1.652, .011, .023, { z: .086, back: .01, color: 'skin' }), ring(1.672, .007, .009, { z: .084, back: .01 })],
})
// A moustache and a mouth under it.
pieces.push({ color: 'hair', bone: 'head', at: [0, 1.626, .093], plate: [[-.036, -.012], [-.02, -.006], [0, -.002], [.02, -.006], [.036, -.012], [.026, .008], [.008, .013], [-.008, .013], [-.026, .008]], depth: .02 })
pieces.push({ color: 'skinShade', bone: 'head', at: [0, 1.607, .084], box: [.036, .007, .012] })
// Short hair, which only shows without the helmet.
lofts.push({
  sides: 12, color: 'hair', bones: 'bare', detail: 2, start: 'flat', end: [0, 1.822, -.016],
  rings: [
    ring(1.6, .06, .0, { back: .064, z: -.036 }), ring(1.64, .08, .0, { back: .082, z: -.022 }), ring(1.7, .087, .012, { back: .09, z: -.016 }),
    ring(1.735, .087, .07, { back: .088, z: -.014 }), ring(1.765, .08, .098, { back: .084, z: -.012 }), ring(1.8, .054, .066, { back: .06, z: -.014 }),
  ],
})

// The helmet: a light shell with a stripe, a dark visor that stands out at the front, and a peak over it.
lofts.push({
  sides: 14, color: 'helmet', bones: 'helmet', detail: 2, start: 'flat', end: [0, 1.862, -.008],
  rings: [
    ring(1.545, .092, .1, { back: .098, color: 'trim' }), ring(1.56, .104, .126, { back: .112, color: 'helmet' }), ring(1.61, .121, .147, { back: .132, z: -.002 }),
    ring(1.68, .13, .148, { back: .146, z: -.004 }), ring(1.745, .128, .14, { back: .146, z: -.006, color: 'helmetStripe' }), ring(1.79, .112, .12, { back: .128, z: -.008, color: 'helmet' }),
    ring(1.835, .07, .075, { back: .083, z: -.008 }), ring(1.853, .036, .038, { back: .044, z: -.008 }),
  ],
})
lofts.push({
  sides: 14, color: 'visor', bones: 'helmet', detail: 2, start: 'flat', end: 'flat',
  rings: [ring(1.647, .122, .148, { back: .02 }), ring(1.66, .13, .157, { back: .02 }), ring(1.725, .131, .153, { back: .02 }), ring(1.742, .122, .143, { back: .02 })],
})
pieces.push({ color: 'trim', bone: 'helmet', at: [0, 1.764, .158], box: [.18, .012, .075], bevel: .005, turn: [14, 0, 0] })

for (const [side, x] of [['L', 1], ['R', -1]] as const) {
  const arm = .2 * x, leg = .1 * x
  const upper = `upperArm${side}`, fore = `foreArm${side}`, hand = `hand${side}`, thigh = `thigh${side}`, shin = `shin${side}`, foot = `foot${side}`
  lofts.push({
    sides: 8, color: 'suit', bones: upper, detail: 2, start: [arm, 1.47, 0], end: 'flat',
    rings: [
      ring(1.455, .04, .048, { x: arm }), ring(1.42, .058, .066, { x: arm }), ring(1.36, .06, .067, { x: arm, color: 'band' }), ring(1.315, .058, .064, { x: arm, color: 'suit' }),
      ring(1.22, .052, .056, { x: arm }), ring(1.15, .049, .053, { x: arm, bones: [[upper, .5], [fore, .5]] }), ring(1.08, .048, .052, { x: arm, bones: fore }),
      ring(.98, .041, .045, { x: arm }), ring(.925, .038, .042, { x: arm, color: 'glove' }), ring(.905, .044, .048, { x: arm }), ring(.895, .036, .04, { x: arm }),
    ],
  })
  // A half closed glove.
  lofts.push({
    sides: 8, color: 'glove', bones: hand, detail: 2, start: 'flat', end: [arm, .725, .022],
    rings: [ring(.9, .034, .038, { x: arm }), ring(.86, .034, .05, { x: arm, z: .004 }), ring(.81, .033, .052, { x: arm, z: .008 }), ring(.765, .03, .042, { x: arm, z: .014 }), ring(.737, .02, .026, { x: arm, z: .02 })],
  })
  lofts.push({
    sides: 5, color: 'glove', bones: hand, start: [arm, .872, .02], end: [arm - .012 * x, .778, .076],
    rings: [ring(.852, .015, .018, { x: arm, z: .04 }), ring(.81, .014, .016, { x: arm - .006 * x, z: .066 }), ring(.79, .01, .011, { x: arm - .011 * x, z: .073 })],
  })
  lofts.push({
    sides: 10, color: 'suit', bones: thigh, detail: 2, start: [leg, 1.0, 0],
    rings: [
      ring(.97, .076, .09, { x: leg }), ring(.9, .1, .112, { x: leg }), ring(.76, .094, .103, { x: leg }), ring(.62, .08, .088, { x: leg }),
      ring(.51, .069, .078, { x: leg, z: .003, bones: [[thigh, .5], [shin, .5]] }), ring(.44, .067, .068, { back: .075, x: leg, bones: shin }),
      ring(.34, .066, .063, { back: .078, x: leg, z: -.004 }), ring(.22, .058, .056, { back: .066, x: leg }), ring(.17, .066, .068, { back: .07, x: leg }), ring(.155, .05, .052, { x: leg }),
    ],
  })
  // Boots.
  lofts.push({
    sides: 10, color: 'sole', bones: foot, start: 'flat', end: 'flat',
    rings: [ring(0, .05, .155, { back: .092, x: leg, z: .035 }), ring(.026, .052, .158, { back: .094, x: leg, z: .035 })],
  })
  lofts.push({
    sides: 10, color: 'boot', bones: foot, detail: 2, end: 'flat',
    rings: [
      ring(.024, .049, .15, { back: .09, x: leg, z: .035 }), ring(.056, .048, .138, { back: .09, x: leg, z: .032 }), ring(.085, .046, .098, { back: .086, x: leg, z: .02 }),
      ring(.12, .05, .06, { back: .068, x: leg, z: .004 }), ring(.2, .054, .056, { back: .06, x: leg, bones: [[foot, .3], [shin, .7]] }),
    ],
  })
}

export const driver: Figure = {
  name: 'Driver', height: 2.1, drawnHeight: 1.86, detail: 1, tone: 1,
  palette, joints, lofts, pieces,
  faces: { helmet: ['helmet'], bare: ['bare'] },
  soles: ['L', 'R'].flatMap(side => [[0, -.055], [0, .188], [.05, .035], [-.05, .035]].map(([dx, z]): { joint: string; at: Point } => (
    { joint: `foot${side}`, at: [(side === 'L' ? .1 : -.1) + dx, 0, z] }))),
}
