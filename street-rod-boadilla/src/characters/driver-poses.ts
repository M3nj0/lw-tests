import { driver } from './driver.ts'
import { bakePoses, type Touch, type Turns } from './rig.ts'

// Poses of the driver, as turns of his joints. Where he stands and how he lies comes from whoever moves him.
const both = (left: Turns, right: Turns = Object.fromEntries(Object.entries(left).map(([name, [x, y, z]]) => [name.replace(/L$/, 'R'), [x, -y, -z] as const]))): Turns => ({ ...left, ...right })

export const driverPoses = bakePoses(driver, {
  // At the wheel. The hands follow it.
  seat: { hips: [-14, 0, 0], spine: [4, 0, 0], chest: [6, 0, 0], neck: [6, 0, 0], head: [2, 0, 0], ...both({ thighL: [-112, 6, 6], shinL: [80, 0, 0], footL: [46, 0, 0], upperArmL: [-46, 0, 12], foreArmL: [-44, 0, 0] }) },
  // In the air. The two are swung between.
  dive: { spine: [-6, 0, 0], chest: [-10, 0, 0], neck: [-14, 0, 0], head: [-18, 0, 0], ...both({ upperArmL: [-160, 0, 14], foreArmL: [-14, 0, 0], thighL: [12, 0, 8], shinL: [26, 0, 0], footL: [40, 0, 0] }) },
  flail: { spine: [-10, 0, 0], chest: [-8, 0, 0], head: [-14, 0, 0], ...both({ shoulderL: [0, 0, 10], upperArmL: [-50, 0, 95], foreArmL: [-35, 0, 0], thighL: [-20, 0, 24], shinL: [48, 0, 0], footL: [20, 0, 0] }) },
  tuck: { spine: [24, 0, 0], chest: [26, 0, 0], neck: [18, 0, 0], head: [24, 0, 0], ...both({ upperArmL: [-62, 0, 14], foreArmL: [-98, 0, 0], thighL: [-116, 0, 8], shinL: [122, 0, 0], footL: [10, 0, 0] }) },
  // On his seat with his legs ahead, still sliding, and then with his hands behind him.
  slide: { hips: [-26, 0, 0], spine: [8, 0, 0], chest: [10, 0, 0], neck: [10, 0, 0], head: [8, 0, 0], ...both({ upperArmL: [-40, 0, 82], foreArmL: [-30, 0, 0], thighL: [-78, 0, 15], shinL: [18, 0, 0], footL: [-8, 0, 0] }) },
  sit: { hips: [-14, 0, 0], spine: [12, 0, 0], chest: [14, 0, 0], neck: [6, 0, 0], head: [4, 0, 0], ...both({ upperArmL: [38, 0, 20], foreArmL: [-4, 0, 0], handL: [-60, 0, 0], thighL: [-84, 0, 17], shinL: [16, 0, 0], footL: [-6, 0, 0] }) },
  // With his arms on his knees.
  rest: { hips: [-8, 0, 0], spine: [16, 0, 0], chest: [18, 0, 0], neck: [2, 0, 0], head: [-4, 0, 0], ...both({ upperArmL: [-58, 0, 10], foreArmL: [-42, 0, 0], handL: [20, 0, 0], thighL: [-116, 0, 16], shinL: [84, 0, 0], footL: [6, 0, 0] }) },
  squat: { hips: [14, 0, 0], spine: [18, 0, 0], chest: [12, 0, 0], head: [-24, 0, 0], ...both({ upperArmL: [-34, 0, 22], foreArmL: [-38, 0, 0], thighL: [-126, 0, 14], shinL: [132, 0, 0], footL: [-20, 0, 0] }) },
  // Face down on his hands and knees, for a body that is turned over ahead by a quarter.
  crawl: { spine: [-8, 0, 0], chest: [-10, 0, 0], neck: [-22, 0, 0], head: [-34, 0, 0], ...both({ upperArmL: [-96, 0, 12], foreArmL: [-40, 0, 0], handL: [-50, 0, 0], thighL: [-58, 0, 12], shinL: [70, 0, 0], footL: [44, 0, 0] }) },
  // On an edge, with his hands on it and his legs over it.
  perch: { hips: [4, 0, 0], spine: [10, 0, 0], chest: [8, 0, 0], head: [6, 0, 0], ...both({ upperArmL: [14, 0, 26], foreArmL: [-10, 0, 0], thighL: [-78, 0, 10], shinL: [66, 0, 0] }) },
  // His palms up and his shoulders at his ears.
  shrug: { spine: [-2, 0, 0], chest: [-3, 0, 0], neck: [6, 0, 0], head: [2, 0, 10], ...both({ shoulderL: [0, 0, 16], upperArmL: [-14, 0, 30], foreArmL: [-78, 34, 0], handL: [-30, 0, 20] }) },
  stand: { spine: [2, 0, 0], chest: [1, 0, 0], ...both({ upperArmL: [2, 0, 12], foreArmL: [-16, 0, 0] }) },
})

// What has to stay above the ground, whatever he does.
const pair = (joint: string, x: number, y: number, z: number, radius: number): Touch[] => [{ joint: `${joint}L`, at: [x, y, z], radius }, { joint: `${joint}R`, at: [-x, y, z], radius }]
export const driverTouches: readonly Touch[] = [
  ...pair('foot', .1, .0, .185, 0), ...pair('foot', .1, 0, -.055, 0), ...pair('shin', .1, .51, 0, .078), ...pair('hand', .2, .79, .01, .045), ...pair('foreArm', .2, 1.15, 0, .054),
  { joint: 'hips', at: [0, .95, -.03], radius: .12 }, { joint: 'chest', at: [0, 1.36, 0], radius: .135 }, ...pair('upperArm', .2, 1.42, 0, .066), { joint: 'head', at: [0, 1.7, 0], radius: .152 },
]
