import { driver } from './driver.ts'
import { bakePoses, type Touch, type Turns } from './rig.ts'

// Poses of the driver, as turns of his joints. Where he stands and how he lies comes from whoever moves him.
const both = (left: Turns, right: Turns = Object.fromEntries(Object.entries(left).map(([name, [x, y, z]]) => [name.replace(/L$/, 'R'), [x, -y, -z] as const]))): Turns => ({ ...left, ...right })

export const driverPoses = bakePoses(driver, {
  // At the wheel. The hands follow it.
  seat: { hips: [-14, 0, 0], spine: [4, 0, 0], chest: [6, 0, 0], neck: [6, 0, 0], head: [2, 0, 0], ...both({ thighL: [-76, 6, 6], shinL: [58, 0, 0], footL: [6, 0, 0], upperArmL: [-46, 0, 12], foreArmL: [-44, 0, 0] }) },
  stand: { spine: [2, 0, 0], chest: [1, 0, 0], ...both({ upperArmL: [2, 0, 12], foreArmL: [-16, 0, 0] }) },
})

// What has to stay above the ground, whatever he does.
const pair = (joint: string, x: number, y: number, z: number, radius: number): Touch[] => [{ joint: `${joint}L`, at: [x, y, z], radius }, { joint: `${joint}R`, at: [-x, y, z], radius }]
export const driverTouches: readonly Touch[] = [
  ...pair('foot', .1, .0, .185, 0), ...pair('foot', .1, 0, -.055, 0), ...pair('shin', .1, .51, 0, .078), ...pair('hand', .2, .79, .01, .045), ...pair('foreArm', .2, 1.15, 0, .054),
  { joint: 'hips', at: [0, .95, -.03], radius: .12 }, { joint: 'chest', at: [0, 1.36, 0], radius: .135 }, ...pair('upperArm', .2, 1.42, 0, .066), { joint: 'head', at: [0, 1.7, 0], radius: .152 },
]
