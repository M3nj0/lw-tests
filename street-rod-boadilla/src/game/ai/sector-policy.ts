import type { Track } from '../../track.ts'
import { carPhysics } from '../car-physics.ts'
import { lockedRpm, type Drive, type Gear } from '../course.ts'
import type { TerrainMap } from '../surfaces.ts'
import { createRoute, wrap, type Hint } from './route.ts'
import { idleFrame, type Frame } from './session.ts'

export type SectorModel = { version: 1; track: string; sectors: number[][]; splits: number[]; elapsed: number }
type Road = Pick<Track, 'legs'>

function measure(track: Road) {
  const route = createRoute(track)
  const radii = route.branches.map(({ length }, branch) =>
    Array.from({ length: Math.ceil(length) + 1 }, (_, m) =>
      14 / Math.max(.001, Math.abs(wrap(route.headingAt(branch, m + 7) - route.headingAt(branch, m - 7))))))
  return { route, radii }
}
const roads = new WeakMap<Road, ReturnType<typeof measure>>()

export function createSectorPolicy(track: Road, _terrain: TerrainMap, model: SectorModel): (drive: Drive) => Frame {
  const road = roads.get(track) ?? measure(track)
  roads.set(track, road)
  const { route, radii } = road
  let hint: Hint | undefined, sector = -1
  return drive => {
    const [look, base, damping, dead, lateral, braking, lead, rpm, offset] = model.sectors[drive.checkpoint]
    const { point, gear, forwardSpeed: speed } = drive
    // Match a trial restored at a gate, even where both routes share the road.
    const place = route.locate(point, drive.checkpoint === sector ? hint : undefined)
    sector = drive.checkpoint
    hint = place
    const { branch, distance } = place
    const aim = distance + base + look * Math.max(0, speed)
    const [x, z] = route.pointAt(branch, aim), heading = route.headingAt(branch, aim)
    const target = Math.atan2(z + Math.cos(heading) * offset - point[1], x - Math.sin(heading) * offset - point[0])
    const error = wrap(target - drive.heading - drive.sideslip - drive.yawRate * damping)
    // Work back from the speed each corner permits over the braking distance.
    let limit = 62 ** 2
    // The heavier coupe needs a little more margin at the roundabout and on corner entry.
    const cornering = drive.model === 'torino' ? lateral * .94 : lateral
    const curve = radii[branch]
    for (let m = Math.floor(distance); m < curve.length && m < distance + 180; m += 2) {
      limit = Math.min(limit, cornering * curve[m] + 2 * braking * Math.max(0, m - distance - lead))
    }
    const desired = Math.sqrt(limit)
    const frame: Frame = { ...idleFrame, steer: error > dead ? 1 : error < -dead ? -1 : 0,
      throttle: speed < desired, brake: speed > desired + .35 }
    if (!drive.shiftTime) {
      // The training marks were measured on the hatch. Keep their fraction of the rev range.
      const scale = carPhysics[drive.model].maxRpm / carPhysics.hatch.maxRpm
      if (gear <= 0) frame.shift = 1
      else if (gear < 5 && lockedRpm(speed, gear, drive.model) > rpm * scale) frame.shift = (gear + 1) as Gear
      else if (gear > 1 && lockedRpm(speed, (gear - 1) as Gear, drive.model) < (rpm - 850) * scale) frame.shift = (gear - 1) as Gear
    }
    return frame
  }
}
