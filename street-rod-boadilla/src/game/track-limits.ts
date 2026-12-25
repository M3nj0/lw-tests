import type { Track, TrackPoint } from '../track.ts'
import { wrap, type Hint, type Place, type Route } from './ai/route.ts'
import { gearAt } from './ai/trial.ts'
import { createFlight } from './chassis.ts'
import { lockedRpm, type Drive } from './course.ts'
import { createSuspension } from './suspension.ts'
import { surfaceNumber } from './surfaces.ts'

type Turn = 'left' | 'right'
type Leg = Track['legs'][number] & { from?: string; to?: string }
type Passage = { fork: string; branch: number; entry: number; exit: number; turn?: Turn }
type Warning = { at: number; end: number; turn: Turn }

const insideMetres = 2, outsideMetres = 5, insideSeconds = 5, setback = 10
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
  const warnings: Warning[] = passages.flatMap(({ entry, turn }) => turn ? [{ at: entry, end: entry + 2, turn }] : [])
  let turn: Warning | undefined, strongest = 0
  for (let distance = 0; distance <= length; distance++) {
    const angle = wrap(route.headingAt(branch, distance + 12) - route.headingAt(branch, distance - 12))
    if (Math.abs(angle) < Math.PI / 5 || passages.some(({ entry, exit }) => distance >= entry - 16 && distance <= exit + 14)) {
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
  return warnings.sort((a, b) => a.at - b.at)
}

// The measured width gives the carriageway's extent at a junction, where a ray may never find an edge.
// Elsewhere the first break in the surface gives the local edge, including a narrower verge or kerb.
function beyondEdge(route: Route, { point, terrain }: Pick<Drive, 'point' | 'terrain'>, { branch, distance, offset, heading }: Place) {
  const away = Math.abs(offset), width = offset < 0 ? route.leftAt(branch, distance) : route.rightAt(branch, distance)
  const nominal = Math.max(0, away - width)
  if (!terrain || away <= precision) return nominal
  const [x, z] = route.pointAt(branch, distance)
  if (!isRoad(terrain.surfaceAt(x, z))) return nominal

  const dx = point[0] - x, dz = point[1] - z, length = Math.hypot(dx, dz)
  const nx = Math.abs(away - length) <= precision ? dx / length : -Math.sin(heading) * Math.sign(offset)
  const nz = Math.abs(away - length) <= precision ? dz / length : Math.cos(heading) * Math.sign(offset)
  const surfaceAt = (metres: number) => terrain.surfaceAt(x + nx * metres, z + nz * metres)
  const end = width + 1.5
  let edge = 0
  while (edge < end) {
    let off = Math.min(edge + .25, end)
    let surface = surfaceAt(off)
    // Narrow paving seams also run within the carriageway. They count only when road resumes on the other side.
    let beyondSeam = off
    while (surface === surfaceNumber.paving && beyondSeam + .25 <= Math.min(end, edge + .75)) {
      beyondSeam += .25
      surface = surfaceAt(beyondSeam)
    }
    if (isRoad(surface)) {
      edge = beyondSeam
      if (away <= Math.min(edge, width)) return 0
    } else {
      while (off - edge > precision) {
        const middle = (edge + off) / 2
        if (isRoad(surfaceAt(middle))) edge = middle
        else off = middle
      }
      return Math.max(0, away - edge)
    }
  }
  return nominal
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
  const suspension = createSuspension(point, heading, ground, terrain), gear = gearAt(speed)
  suspension.wheels.forEach((wheel, i) => { wheel.drop = drive.wheels[i].drop })
  Object.assign(drive, suspension, {
    point, heading, forwardSpeed: speed, vx: speed * Math.cos(heading), vz: speed * Math.sin(heading),
    yawRate: 0, sideslip: 0, steering: 0, rearSlide: 0, skid: 0, gear,
    rpm: drive.engineFailed ? drive.rpm : Math.max(900, lockedRpm(speed, gear)),
    shiftTime: 0, engagementPending: false, frontDrop, kerbCount, landingCount,
    pinned: 0, stun: 0, touching: 0, touchAge: Infinity, over: 0,
    flight: { ...createFlight(), launches: flight.launches, slams: flight.slams },
  })
}

export function createTrackLimits(route: Route, track: Track) {
  const passages = passagesOf(track), allPassages = passages.flat()
  const warnings = route.branches.map((line, branch) => warningsOf(route, branch, line, passages[branch]))
  let hint: Hint = { branch: 0, distance: 0 }, timeInside = 0, turn: Turn | undefined

  // An asphalt apron can connect the carriageway on both sides of an island. Check the other line there only.
  function nearbyPassage(drive: Drive, { branch, distance }: Place) {
    if (!drive.terrain || !isRoad(drive.terrain.surfaceAt(...drive.point))) return
    const passage = passages[branch].find(({ entry, exit }) => distance >= entry - 4 && distance <= exit + 4)
    if (!passage) return
    for (const other of allPassages) {
      if (other.fork !== passage.fork || other.branch === branch) continue
      for (let at = other.entry; at < other.exit + 8; at += 12) {
        const place = route.locate(drive.point, { branch: other.branch, distance: at })
        if (place.branch === other.branch && !beyondEdge(route, drive, place)) return place
      }
    }
  }

  return {
    get turn() { return turn },
    step(drive: Drive, seconds: number) {
      let place = route.locate(drive.point, hint), beyond = beyondEdge(route, drive, place)
      if (beyond > precision) {
        const other = nearbyPassage(drive, place)
        if (other) { place = other; beyond = 0 }
      }
      hint = place
      const { branch, distance, offset } = place
      const bend = wrap(route.headingAt(branch, distance + 7) - route.headingAt(branch, distance - 7))
      const inside = Math.abs(bend) >= .02 && offset * bend > 0
      const depth = Math.hypot(beyond, pastEnd(route, track, drive.point, place))
      timeInside = inside && beyond > precision ? timeInside + seconds : 0
      if (depth > (inside ? insideMetres : outsideMetres) + precision || timeInside > insideSeconds + precision) {
        hint = { branch, distance: Math.max(0, distance - setback) }
        rejoin(drive, route, hint)
        timeInside = 0
        turn = undefined
        return true
      }
      const ahead = Math.min(90, 18 + drive.forwardSpeed * 1.35)
      turn = drive.forwardSpeed < 3 ? undefined : warnings[branch].find(({ at, end }) => distance <= end && at - distance <= ahead)?.turn
      return false
    },
  }
}
