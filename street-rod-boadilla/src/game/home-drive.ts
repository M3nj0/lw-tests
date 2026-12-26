import { CubicBezierCurve, MathUtils, Vector2, Vector3, type Object3D } from 'three'
import type { Track, TrackPoint } from '../track.ts'
import type { CarModel } from './car-physics.ts'
import { lockedRpm, type Drive, type Gear } from './course.ts'

type Arrival = { point: TrackPoint; forward: TrackPoint; speed: number }
type Sample = { point: TrackPoint; forward: TrackPoint; speed: number; distance: number; steering: number }

// Use the real ratios with separate upshift and downshift points so a slight
// speed change in a bend cannot make the automatic driver hunt between gears.
function returnGear(speed: number, previous: Gear, model: CarModel): Gear {
  if (speed < 0) return -1
  if (speed === 0) return 0
  let gear = Math.max(1, previous) as Gear
  while (gear > 1 && lockedRpm(speed, gear, model) < 2400) gear = (gear - 1) as Gear
  while (gear < 5 && lockedRpm(speed, gear, model) > 4400) gear = (gear + 1) as Gear
  return gear
}

export function updateHomeDrive(drive: Drive, { point, forward, speed, steering }: Sample) {
  const gear = returnGear(speed, drive.gear, drive.model)
  const throttle = Math.abs(speed) < drive.speed ? 0 : Math.min(.6, Math.abs(speed) / 30)
  const rpm = Math.max(900 + 1500 * throttle, lockedRpm(speed, gear, drive.model))
  Object.assign(drive, {
    point, heading: Math.atan2(forward[1], forward[0]), steering, speed: Math.abs(speed), forwardSpeed: speed,
    vx: forward[0] * speed, vz: forward[1] * speed, gear, throttle, rpm,
    sideslip: 0, yawRate: 0, rearSlide: 0,
    shudder: 0, skid: 0, shiftTime: 0, engagementPending: false, limiterCut: false, limiterExposure: 0,
  })
}

// From the palace crossing through the northeast side of the roundabout and back up the
// first leg. The point at (818, -12) keeps the hatch clear of the tip of the traffic island.
const homeWaypoints: TrackPoint[] = [
  [735, -246], [728, -243.5], [722, -239.5], [715, -228.7], [706, -219.6], [698.56, -212.9],
  [689.3, -199.675], [680.04, -186.45], [676, -174.91], [680.03, -162.53], [699.32, -140.53],
  [753.55, -80.65], [800, -29.37], [811.52, -16.65], [818, -12], [821.15, -10.65], [827.5, 0],
  [850.45, 25.09], [872.385, 48.5],
]

// Mártires enters the west side of the roundabout and joins the same road to the bridge.
const martiresWaypoints: TrackPoint[] = [
  [701.3, -255.55], [703.65, -251.4], [704.1, -248.2], [703.7, -244],
  [703.8, -240.85], [705, -237.7], [704.8, -229.3], [701.8, -220], [698.56, -212.9],
  ...homeWaypoints.slice(6),
]

function path(points: Vector2[], first: Vector2, last: Vector2) {
  const directions = points.map((point, i) => {
    if (i === 0) return first
    if (i === points.length - 1) return last
    const into = point.clone().sub(points[i - 1]).normalize()
    const out = points[i + 1].clone().sub(point).normalize()
    return into.add(out).normalize()
  })
  let length = 0
  const segments = points.slice(1).map((end, i) => {
    const start = points[i], handle = start.distanceTo(end) / 3
    const curve = new CubicBezierCurve(
      start, start.clone().addScaledVector(directions[i], handle),
      end.clone().addScaledVector(directions[i + 1], -handle), end,
    )
    const from = length
    length += curve.getLength()
    return { curve, from, to: length }
  })

  function at(distance: number) {
    const { curve, from, to } = segments.find(segment => distance < segment.to) ?? segments[segments.length - 1]
    return { curve, fraction: MathUtils.clamp((distance - from) / (to - from), 0, 1) }
  }

  function tangent(distance: number) {
    if (distance <= 0) return first
    if (distance >= length) return last
    const { curve, fraction } = at(distance)
    const t = curve.getUtoTmapping(fraction, 0), u = 1 - t
    // The derivative of the cubic preserves the same heading at both sides of every join.
    return curve.v1.clone().sub(curve.v0).multiplyScalar(u * u)
      .addScaledVector(curve.v2.clone().sub(curve.v1), 2 * t * u)
      .addScaledVector(curve.v3.clone().sub(curve.v2), t * t).normalize()
  }

  return {
    length, tangent,
    point(distance: number) {
      const { curve, fraction } = at(distance)
      return curve.getPointAt(fraction)
    },
    curvature(distance: number) {
      const from = Math.max(0, distance - 1.25), to = Math.min(length, distance + 1.25)
      const before = tangent(from), after = tangent(to)
      return Math.atan2(before.cross(after), before.dot(after)) / (to - from)
    },
  }
}

function drivePath(route: ReturnType<typeof path>, direction: 1 | -1, entrySpeed: number,
  cruise: number, acceleration: number, braking: number, runout = 17) {
  const steps = Math.ceil(route.length / .4)
  const stride = route.length / steps
  const speeds = Array.from({ length: steps + 1 }, (_, i) =>
    Math.min(cruise, Math.sqrt(6.5 / Math.max(.001, Math.abs(route.curvature(i * stride))))),
  )
  speeds[steps] = 0
  for (let i = steps - 1; i >= 0; i--) {
    speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * braking * stride))
  }
  speeds[0] = entrySpeed
  // A fast crossing can start above the speed for the first bend. Shed the excess
  // on the approach while keeping the speed and pose continuous at the takeover.
  const entryBraking = Math.max(braking, entrySpeed ** 2 / (2 * Math.min(runout, route.length)))
  for (let i = 1; i < steps; i++) {
    const entryLimit = Math.sqrt(Math.max(0, entrySpeed ** 2 - 2 * entryBraking * stride * i))
    const reach = Math.sqrt(speeds[i - 1] ** 2 + 2 * acceleration * stride)
    speeds[i] = Math.max(entryLimit, Math.min(speeds[i], reach))
  }
  const times = [0]
  for (let i = 1; i <= steps; i++) times.push(times[i - 1] + 2 * stride / (speeds[i - 1] + speeds[i]))

  return {
    distance: direction * route.length,
    duration: times[steps],
    sample(seconds: number): Sample {
      const time = MathUtils.clamp(seconds, 0, times[steps])
      let low = 0, high = steps
      while (high - low > 1) {
        const mid = (low + high) >>> 1
        if (time < times[mid]) high = mid
        else low = mid
      }
      const elapsed = time - times[low]
      const speed = MathUtils.lerp(speeds[low], speeds[high], elapsed / (times[high] - times[low]))
      const at = times[steps] === time ? route.length : low * stride + (speeds[low] + speed) * elapsed / 2
      const point = route.point(at), nose = route.tangent(at).clone().multiplyScalar(direction)
      const steer = MathUtils.clamp(-direction * Math.atan(2.44 * route.curvature(at)), -.56, .56)
      const steering = steer * MathUtils.smoothstep(Math.min(at, route.length - at), 0, 1.2)
      return { point: [point.x, point.y], forward: [nose.x, nose.y], speed: direction * speed || 0,
        distance: direction * at, steering: steering || 0 }
    },
  }
}

export function homeDrive(track: Track, arrival: Arrival, parked: Object3D, trackId = 'track-1-v1-draft') {
  const bay = new Vector2(parked.position.x, parked.position.z)
  const nose = new Vector3(0, 0, -1).applyQuaternion(parked.quaternion)
  const parkedForward = new Vector2(nose.x, nose.z).normalize()
  const crossing = new Vector2(...arrival.point)
  const crossingForward = new Vector2(...arrival.forward).normalize()
  const gateForward = new Vector2(...track.finish.direction)
  const alignment = crossingForward.dot(gateForward)
  const backwards = arrival.speed < 0 || (arrival.speed === 0 && alignment < 0)
  const entrySpeed = Math.abs(arrival.speed)
  let start = crossing, startDirection = crossingForward
  const parts: ReturnType<typeof drivePath>[] = []
  const fromMartires = trackId === 'track-2'
  const roadHome = fromMartires ? martiresWaypoints : homeWaypoints
  // Give an oblique arrival more room to straighten before picking up the road.
  const joinLead = fromMartires && !backwards ? 3 + 15 * (1 - Math.max(0, alignment) ** 4) : 3
  let first = roadHome.findIndex(point => new Vector2(...point).sub(crossing).dot(gateForward) > joinLead)
  if (first < 0) first = 0

  if (backwards) {
    // Turn around at the wider mouth of the roundabout with two changes of gear.
    const firstStop = fromMartires ? new Vector2(704.5, -244) : new Vector2(726.5, -245.1)
    const secondStop = fromMartires ? new Vector2(701.3, -247.5) : new Vector2(730, -241.6)
    const across = fromMartires ? new Vector2(-1, 0) : new Vector2(0, 1)
    start = fromMartires ? new Vector2(704.5, -251) : new Vector2(733.5, -245.1)
    startDirection = fromMartires ? new Vector2(0, 1) : new Vector2(-1, 0)
    const opposite = fromMartires ? new Vector2(0, -1) : new Vector2(1, 0)
    const approachPoints = first === 0 ? [crossing, new Vector2(...roadHome[0]), firstStop] : [crossing, firstStop]
    first = fromMartires ? 2 : 1
    const approach = path(approachPoints, crossingForward.clone().negate(), startDirection)
    parts.push(
      drivePath(approach, -1, entrySpeed, 5, 2, 3.6, 8),
      drivePath(path([firstStop, secondStop], opposite, across), 1, 0, 2.8, 1.8, 2),
      drivePath(path([secondStop, start], across.clone().negate(), opposite), -1, 0, 2.8, 1.8, 2),
    )
  }

  // Pull diagonally across the road, then back into the marked space.
  const turn = new Vector2(892.25, 66.1), turnaround = new Vector2(1, 0)
  const waypoints = [...roadHome.slice(first), track.start.point, [888.1, 65.1] as TrackPoint]
  const outbound = path(
    [start, ...waypoints.map(point => new Vector2(...point)), turn],
    startDirection, turnaround,
  )
  const backing = path([turn, bay], turnaround.clone().negate(), parkedForward.clone().negate())
  parts.push(
    drivePath(outbound, 1, backwards ? 0 : entrySpeed, 29.5, 5.4, 6.5,
      MathUtils.lerp(1.2, 17, Math.max(0, alignment) ** 4)),
    drivePath(backing, -1, 0, 4, 2.4, 2.8),
  )

  let duration = 0, distance = 0
  const manoeuvres = parts.map((part, i) => {
    const from = duration, travelled = distance
    duration += part.duration + (i < parts.length - 1 ? .35 : 0)
    distance += part.distance
    return { part, from, until: duration, travelled }
  })

  return {
    duration,
    sample(seconds: number): Sample {
      const { part, from, travelled } = manoeuvres.find(move => seconds <= move.until) ?? manoeuvres[manoeuvres.length - 1]
      const frame = part.sample(seconds >= duration ? part.duration : seconds - from)
      return { ...frame, distance: travelled + frame.distance }
    },
  }
}
