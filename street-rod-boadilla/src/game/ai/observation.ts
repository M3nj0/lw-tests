// What the driver sees, as numbers of about -1 to 1. A change of their order, their meaning or their scale needs a new version.
import type { Drive } from '../course.ts'
import { wrap, type Place, type Route } from './route.ts'

export const observationVersion = 'obs-v1'
export const bends = [10, 20, 35, 55, 80, 110, 150] as const, widths = [0, 15, 30] as const
export const observationNames = [
  'forward speed', 'lateral speed', 'yaw rate', 'rpm', 'gear', 'engine damage', 'on the ground', 'offset', 'heading error',
  ...bends.map(metres => `heading in ${metres} m`), ...widths.flatMap(metres => [`room on the left in ${metres} m`, `room on the right in ${metres} m`]),
]
export const observationSize = observationNames.length

const scales = { speed: 60, lateral: 15, yaw: 3, rpm: 8000, gear: 5, room: 8 } // m/s, m/s, rad/s, rpm, gears and metres
const within = (value: number, most: number) => Math.max(-most, Math.min(most, value))

export function observe(drive: Drive, route: Route, { branch, distance, offset, heading, halfWidth }: Place, out = new Float32Array(observationSize)) {
  const side = Math.cos(drive.heading) * drive.vz - Math.sin(drive.heading) * drive.vx
  // An angle of more than a radian is just as far off.
  const turn = (to: number) => within(wrap(to - drive.heading), 1)
  let i = 0
  out[i++] = drive.forwardSpeed / scales.speed
  out[i++] = side / scales.lateral
  out[i++] = drive.yawRate / scales.yaw
  out[i++] = drive.rpm / scales.rpm
  out[i++] = drive.gear / scales.gear
  out[i++] = within(drive.damage, 1)
  out[i++] = !drive.flight.flying && drive.wheels.some(({ contact }) => contact) ? 1 : 0
  out[i++] = within(offset / halfWidth, 3)
  out[i++] = turn(heading)
  for (const metres of bends) out[i++] = turn(route.headingAt(branch, distance + metres))
  for (const metres of widths) {
    out[i++] = within((route.leftAt(branch, distance + metres) + offset) / scales.room, 2)
    out[i++] = within((route.rightAt(branch, distance + metres) - offset) / scales.room, 2)
  }
  return out
}
