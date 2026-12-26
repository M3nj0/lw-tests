import type { CorridorSurfaces } from '../editor/corridor-surfaces.ts'
import type { Track, TrackPoint } from '../track.ts'
import { wrap, type Hint, type Place, type Route } from './ai/route.ts'
import { gearAtSpeed } from './car-physics.ts'
import { createFlight, tumbling } from './chassis.ts'
import { protectionSeconds } from './recovery.ts'
import { footprint } from './collision.ts'
import { lockedRpm, type Drive } from './course.ts'
import { createSuspension } from './suspension.ts'
import { surfaceNumber } from './surfaces.ts'
import { createRoadDistance, type SurfaceAt } from './track-road-edge.ts'

type Turn = 'left' | 'right'
export type Roundabout = { entry: number; exit: number }
type Leg = Track['legs'][number] & { from?: string; to?: string }
type Passage = { fork: string; branch: number; entry: number; exit: number; turn?: Turn }
type Warning = { at: number; end: number; turn: Turn; fork?: string; lookAhead?: number }
type Leaving = Readonly<{ side: 'inside' | 'outside'; metres: number; seconds: number }>

const insideMetres = 2, outsideMetres = 5, insideSeconds = 10, setback = 10
const warningSeconds = 2
const distanceGraceSeconds = 2
const precision = 1e-7
const isRoad = (surface: number) => surface === surfaceNumber.asphalt || surface === surfaceNumber.stone
const directionOf = (angle: number): Turn => angle < 0 ? 'left' : 'right'

// Parallel legs describe the choices around a junction. Their common approach and exit give it one warning.
function passagesOf(track: Track) {
  const legs: readonly Leg[] = track.legs
  const passages: Passage[][] = []
  const outgoing = (node: string) => legs.filter(leg => leg.from === node)
  const ends = new Set(legs.map(leg => leg.to))
  const heading = ({ direction: [x, z] }: Track['start']) => Math.atan2(z, x)

  // Follow the same leg order as Route, so the distance on each choice stays local to that choice.
  function walk(leg: Leg, at: number, found: Omit<Passage, 'branch'>[], before?: Leg) {
    const end = at + leg.lengthMeters, next = leg.to === undefined ? [] : outgoing(leg.to)
    if (leg.from !== undefined && before && next.length === 1) {
      const options = outgoing(leg.from)
      if (options.length > 1 && options.every(option => option.to === leg.to)) {
        const change = wrap(heading(next[0].sample(0)) - heading(before.sample(before.lengthMeters)))
        found = [...found, { fork: leg.from, entry: at, exit: end, turn: Math.abs(change) >= Math.PI / 6 ? directionOf(change) : undefined }]
      }
    }
    if (!next.length) passages.push(found.map(passage => ({ ...passage, branch: passages.length })))
    else for (const following of next) walk(following, end, found, leg)
  }

  for (const leg of legs) if (leg.from === undefined || !ends.has(leg.from)) walk(leg, 0, [])
  return passages
}

function warningsOf(route: Route, branch: number, { length }: Route['branches'][number], passages: readonly Passage[]) {
  const warnings: Warning[] = passages.flatMap(({ entry, turn, fork }) => turn ? [{ at: entry, end: entry + 2, turn, fork }] : [])
  let turn: Warning | undefined, strongest = 0
  for (let distance = 0; distance <= length; distance++) {
    const angle = wrap(route.headingAt(branch, distance + 12) - route.headingAt(branch, distance - 12))
    // Reserve the entire approach for the exit cue, including the bend before the island.
    if (Math.abs(angle) < Math.PI / 5 || passages.some(({ entry, exit }) => distance >= entry - 90 && distance <= exit + 14)) {
      turn = undefined
      continue
    }
    const direction = directionOf(angle)
    if (turn?.turn !== direction) {
      turn = { at: distance, end: distance + 3, turn: direction }
      strongest = 0
      warnings.push(turn)
    }
    if (Math.abs(angle) > strongest + .005) {
      strongest = Math.abs(angle)
      turn.end = distance + 3
    }
  }
  warnings.sort((a, b) => a.at - b.at)
  return warnings
}

// Trace only the strip between the route and the car. A side street may widen this
// section. A separate road beyond a verge must never count as part of the track.
function edgeAlong(across: (metres: number) => number, away: number) {
  let edge = 0
  if (across(0) === surfaceNumber.paving) {
    while (edge < 1 && across(edge) === surfaceNumber.paving) edge += .2
  }
  if (!isRoad(across(edge))) return
  while (edge < away) {
    let off = Math.min(edge + .2, away)
    let probe = off
    while (across(probe) === surfaceNumber.paving && probe < edge + 1.2) probe += .1
    if (isRoad(across(probe))) {
      edge = probe
      continue
    }
    while (off - edge > precision) {
      const middle = (edge + off) / 2
      if (isRoad(across(middle))) edge = middle
      else off = middle
    }
    return edge
  }
  return away
}

function beyondEdge(route: Route, point: TrackPoint, { branch, distance, offset, heading }: Place, surfaceAt?: SurfaceAt) {
  const away = Math.abs(offset), width = offset < 0 ? route.leftAt(branch, distance) : route.rightAt(branch, distance)
  const nominal = Math.max(0, away - width)
  if (!surfaceAt || away <= precision) return nominal

  const [x, z] = route.pointAt(branch, distance), side = Math.sign(offset)
  const dx = point[0] - x, dz = point[1] - z, length = Math.hypot(dx, dz)
  const radial = Math.abs(away - length) <= precision
  const nx = radial ? dx / length : -Math.sin(heading) * side
  const nz = radial ? dz / length : Math.cos(heading) * side
  const across = (metres: number) => surfaceAt(x + nx * metres, z + nz * metres)
  return Math.max(0, away - (edgeAlong(across, away) ?? width))
}

function pastEnd(route: Route, track: Track, point: TrackPoint, { branch, distance }: Place) {
  const length = route.branches[branch].length
  if (distance > precision && distance < length - precision) return 0
  const gate = distance <= precision ? track.start : track.finish
  const along = (point[0] - gate.point[0]) * gate.direction[0] + (point[1] - gate.point[1]) * gate.direction[1]
  return Math.max(0, distance <= precision ? -along - 4 : along)
}

function rejoin(drive: Drive, route: Route, { branch, distance }: Hint) {
  const point = route.pointAt(branch, distance), heading = route.headingAt(branch, distance)
  const { speed, ground, terrain, frontDrop, kerbCount, landingCount, flight } = drive
  const suspension = createSuspension(point, heading, ground, terrain, drive.model), gear = gearAtSpeed(speed, drive.model)
  suspension.wheels.forEach((wheel, i) => { wheel.drop = drive.wheels[i].drop })
  Object.assign(drive, suspension, {
    point, heading, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading),
    yawRate: 0, sideslip: 0, steering: 0, rearSlide: 0, skid: 0, gear,
    rpm: drive.engineFailed ? drive.rpm : Math.max(900, lockedRpm(speed, gear, drive.model)),
    shiftTime: 0, engagementPending: false, frontDrop, kerbCount, landingCount,
    pinned: 0, stun: 0, touching: 0, touchAge: Infinity, over: 0, collisionGrace: protectionSeconds,
    flight: { ...createFlight(), launches: flight.launches, slams: flight.slams },
  })
}

export function createTrackLimits(route: Route, track: Track, surfaces?: readonly CorridorSurfaces[], roundabout?: Roundabout) {
  const passages = passagesOf(track)
  // A linear route may trace only one side of the island. Read the exit direction
  // from the two adjoining streets, outside the smoothed headings at the corners.
  if (roundabout) {
    const { entry, exit } = roundabout
    const angle = wrap(route.headingAt(0, exit + 8) - route.headingAt(0, entry - 8))
    passages[0].push({ branch: 0, fork: 'roundabout', entry, exit, turn: Math.abs(angle) >= Math.PI / 6 ? directionOf(angle) : undefined })
  }
  const allPassages = passages.flat()
  const warnings = route.branches.map((line, branch) => warningsOf(route, branch, line, passages[branch]))
  if (track.name === 'Track 2') {
    const secondCurve = warnings.flat().filter(warning => !warning.fork)[1]
    if (secondCurve) secondCurve.lookAhead = 25
  }
  const announced = new Set<string>()
  let approach: string | undefined
  const painted = surfaces?.length ? createRoadDistance(surfaces, outsideMetres) : undefined
  let hint: Readonly<Hint> = { branch: 0, distance: 0 }, turn: Turn | undefined, outside: Leaving | undefined
  let timeOffRoad = 0, timeBeyondLimit = 0

  // An asphalt apron can connect the carriageway on both sides of an island. Check the other line there only.
  function nearbyPassage(point: TrackPoint, passage: Passage, surfaceAt: SurfaceAt) {
    if (!isRoad(surfaceAt(...point))) return
    for (const other of allPassages) {
      if (other.fork !== passage.fork || other.branch === passage.branch) continue
      for (let at = other.entry; at < other.exit + 8; at += 12) {
        const place = route.locate(point, { branch: other.branch, distance: at })
        if (place.branch === other.branch && !beyondEdge(route, point, place, surfaceAt)) return place
      }
    }
  }

  return {
    get turn() { return turn },
    get outside() { return outside },
    get warning() { return timeOffRoad + precision >= warningSeconds },
    get position() { return hint },
    step(drive: Drive, seconds: number) {
      const surfaceAt = painted?.surface ?? drive.terrain?.surfaceAt
      let place = route.locate(drive.point, hint)
      const passage = passages[place.branch].find(({ entry, exit }) => place.distance >= entry - 4 && place.distance <= exit + 4)
      let beyond = painted ? painted.distance(drive.point, drive.heading) : beyondEdge(route, drive.point, place, surfaceAt)
      // Some crossings replace the entire road surface with paving. Continue the
      // width of the adjoining lanes across them, without counting the sidewalks.
      const crossing = painted && beyond > precision && painted.surface(...drive.point) === surfaceNumber.paving &&
        painted.surface(...route.pointAt(place.branch, place.distance)) === surfaceNumber.paving
      if (!painted || crossing) {
        const angle = drive.heading - place.heading
        const extent = Math.abs(Math.sin(angle)) * footprint.length + Math.abs(Math.cos(angle)) * footprint.width
        if (crossing) {
          const width = place.offset < 0 ? route.leftAt(place.branch, place.distance) : route.rightAt(place.branch, place.distance)
          beyond = Math.min(beyond, Math.max(0, Math.abs(place.offset) - width - extent))
        } else beyond = Math.max(0, beyond - extent)
      }
      if (passage && surfaceAt && Math.abs(place.offset) > place.halfWidth && beyondEdge(route, drive.point, place, surfaceAt) > precision) {
        const other = nearbyPassage(drive.point, passage, surfaceAt)
        if (other) { place = other; beyond = 0 }
      }
      hint = place
      const { branch, distance, offset } = place
      const bend = wrap(route.headingAt(branch, distance + 7) - route.headingAt(branch, distance - 7))
      const inside = Math.abs(bend) >= .05 && offset * bend > 0
      const side = inside ? 'inside' : 'outside'
      outside = beyond > precision ? { side, metres: beyond, seconds: (outside?.side === side ? outside.seconds : 0) + seconds } : undefined
      // The HUD delay continues across a change of bend. The inside limit has its own timer.
      timeOffRoad = outside ? timeOffRoad + seconds : 0
      const tooLong = inside && outside && outside.seconds > insideSeconds + precision
      // Only consecutive time beyond the current distance limit counts. A car
      // can move back within that limit while still entirely off the road.
      const tooFar = beyond > (inside ? insideMetres : outsideMetres) + precision
      timeBeyondLimit = tooFar ? timeBeyondLimit + seconds : 0
      // Rejoining replaces the chassis pose. Let a tumbling car land first.
      if (drive.flight.flying && (drive.wreck.live || tumbling(drive))) return false
      if (timeBeyondLimit + precision >= distanceGraceSeconds || tooLong || pastEnd(route, track, drive.point, place) > outsideMetres + precision) {
        hint = { branch, distance: Math.max(0, distance - setback) }
        rejoin(drive, route, hint)
        outside = undefined
        timeOffRoad = timeBeyondLimit = 0
        approach = undefined
        turn = undefined
        return true
      }
      const ahead = Math.min(90, 18 + drive.forwardSpeed * 1.35)
      // Share a single cue between both ways around the same island. Braking
      // shortens the look-ahead, but must not retrigger the cue on acceleration.
      const cue = warnings[branch].find(({ at, end, fork, lookAhead }) =>
        (!roundabout || !passage || at <= roundabout.exit) &&
        distance <= end && (fork && fork === approach || drive.forwardSpeed >= 3 && at - distance <= (lookAhead ?? ahead)))
      if (cue?.fork && cue.fork !== approach && announced.has(cue.fork)) {
        turn = undefined
      } else {
        approach = cue?.fork
        if (approach) announced.add(approach)
        turn = cue?.turn
      }
      return false
    },
  }
}
