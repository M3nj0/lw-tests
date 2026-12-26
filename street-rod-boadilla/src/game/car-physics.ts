import type { Gear } from './course.ts'

export type CarModel = 'hatch' | 'torino' | 'mini'

type CarPhysics = {
  mass: number
  collisionMass: number
  ratios: Readonly<Record<Gear, number>>
  finalDrive: number
  torque: readonly (readonly [rpm: number, newtonMetres: number])[]
  maxRpm: number
  mechanicalRpm: number
  shiftLampRpm: number
  rejoinRpm: number
  topSpeed: number
  capSpeed: number
  brake: number
  damping: number
  dampingCompressionLimit: number
  crestDownforce: number
  rebound: number
  // RPM gained near the limiter during the target timing window of a clean upshift.
  perfectMargin: readonly number[]
  downshiftBand: readonly [number, number]
}

export const wheelRadius = .34

export const carPhysics: Readonly<Record<CarModel, Readonly<CarPhysics>>> = {
  hatch: {
    mass: 1100, collisionMass: 1000,
    ratios: { [-1]: 6, 0: 0, 1: 3.78, 2: 2.52, 3: 1.81, 4: 1.36, 5: 1.02 },
    finalDrive: 4.1,
    torque: [[900, 145], [1800, 250], [3000, 380], [4200, 445], [5600, 440], [6500, 425], [7200, 400], [7600, 370], [7800, 350]],
    maxRpm: 7700, mechanicalRpm: 8000, shiftLampRpm: 6800, rejoinRpm: 6500,
    topSpeed: 220 / 3.6, capSpeed: 216 / 3.6, brake: 14,
    damping: 4000, dampingCompressionLimit: 7, crestDownforce: 0, rebound: 1,
    perfectMargin: [0, 600, 300, 150, 75], downshiftBand: [4200, 5600],
  },
  torino: {
    mass: 1700, collisionMass: 1600,
    ratios: { [-1]: 4.4, 0: 0, 1: 2.22, 2: 1.6, 3: 1.25, 4: 1.01, 5: .8 },
    finalDrive: 3.35,
    torque: [[900, 220], [1700, 330], [2500, 480], [3500, 660], [4350, 835], [5150, 805], [5900, 745], [6300, 705], [6600, 675]],
    maxRpm: 6500, mechanicalRpm: 6800, shiftLampRpm: 5900, rejoinRpm: 5500,
    topSpeed: 300 / 3.6, capSpeed: 296 / 3.6, brake: 15.15,
    damping: 8200, dampingCompressionLimit: 1.2, crestDownforce: 8, rebound: .58,
    perfectMargin: [0, 210, 100, 52, 27], downshiftBand: [3900, 5450],
  },
  mini: {
    mass: 740, collisionMass: 680,
    ratios: { [-1]: 6, 0: 0, 1: 3.65, 2: 2.38, 3: 1.88, 4: 1.55, 5: 1.25 },
    finalDrive: 4.25,
    torque: [[900, 175], [1800, 320], [2800, 400], [4000, 355], [5600, 335], [6700, 327], [7400, 315], [7800, 300], [8200, 287]],
    maxRpm: 8000, mechanicalRpm: 8350, shiftLampRpm: 7050, rejoinRpm: 6750,
    topSpeed: 180 / 3.6, capSpeed: 176 / 3.6, brake: 12.55,
    damping: 3825, dampingCompressionLimit: 7, crestDownforce: 0, rebound: 1,
    perfectMargin: [0, 620, 370, 210, 130], downshiftBand: [4550, 5900],
  },
}

// Downward acceleration at speed on a crest, in m/s². Lift changes with the square of airspeed.
export function crestDownforce(model: CarModel, speed: number) {
  return carPhysics[model].crestDownforce * Math.min(1, (speed / 48) ** 2)
}

export function lockedRpm(forwardMps: number, gear: Gear, model: CarModel = 'hatch') {
  const { ratios, finalDrive } = carPhysics[model]
  return Math.abs(forwardMps) * ratios[gear] * finalDrive * 60 / (2 * Math.PI * wheelRadius)
}

export function gearAtSpeed(speed: number, model: CarModel = 'hatch'): Gear {
  if (!speed) return 0
  return ([1, 2, 3, 4] as const).find(gear => lockedRpm(speed, gear, model) <= carPhysics[model].rejoinRpm) ?? 5
}
