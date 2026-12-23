export type TrackPoint = [number, number]

type LinearTrackData = {
  version: 1
  name: string
  points: TrackPoint[]
  checkpoints: number[]
}

type BranchedTrackData = {
  version: 2
  name: string
  start: string
  finish: string
  nodes: Record<string, TrackPoint>
  legs: { from: string; to: string; points: TrackPoint[] }[]
  checkpoints: string[]
}

export type TrackData = LinearTrackData | BranchedTrackData

function isPoint(value: unknown): value is TrackPoint {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
}

function sameRoadEndpoint(a: TrackPoint, b: TrackPoint) {
  return a.every((coordinate, i) => Math.round(coordinate * 10) === Math.round(b[i] * 10))
}

export function traceStreetSelection(sections: { points: [TrackPoint, TrackPoint] }[]) {
  if (sections.length < 2) throw new Error('Pick at least two connected sections to indicate the track direction.')
  const [first, ...rest] = sections
  const candidates = [first.points, [...first.points].reverse()].flatMap(start => {
    const points = [...start]
    for (const { points: [a, b] } of rest) {
      const last = points[points.length - 1]
      if (sameRoadEndpoint(last, a)) points.push(b)
      else if (sameRoadEndpoint(last, b)) points.push(a)
      else return []
    }
    return [points]
  })
  if (candidates.length !== 1) throw new Error('The selection must be one continuous route with a clear direction.')
  return candidates[0]
}

function measureLeg(points: TrackPoint[]) {
  let lengthMeters = 0
  const segments = points.slice(1).map((end, i) => {
    const point = points[i]
    const dx = end[0] - point[0]
    const dz = end[1] - point[1]
    const length = Math.hypot(dx, dz)
    if (!Number.isFinite(length) || !length) throw new Error('Track sections must have a positive finite length.')
    const startDistance = lengthMeters
    lengthMeters += length
    const direction: TrackPoint = [dx / length, dz / length]
    return { point, direction, startDistance, endDistance: lengthMeters }
  })

  function sample(distance: number) {
    const along = Math.max(0, Math.min(distance, lengthMeters))
    const segment = segments.find(segment => along < segment.endDistance) ?? segments[segments.length - 1]
    const [dx, dz] = segment.direction
    const travel = along - segment.startDistance
    const point: TrackPoint = [segment.point[0] + dx * travel, segment.point[1] + dz * travel]
    return { point, direction: segment.direction }
  }
  return { lengthMeters, sample }
}

function reachableNodes(start: string, links: [string, string][]) {
  const pending = [start]
  const seen = new Set(pending)
  for (const node of pending) {
    for (const [from, to] of links) {
      if (from !== node || seen.has(to)) continue
      seen.add(to)
      pending.push(to)
    }
  }
  return seen
}

function createBranchedTrack(data: Partial<BranchedTrackData> & { name: string }) {
  const { start, finish, nodes, checkpoints } = data
  if (!nodes || typeof nodes !== 'object' || Array.isArray(nodes) || !Object.values(nodes).every(isPoint) ||
    typeof start !== 'string' || typeof finish !== 'string' || start === finish ||
    !Object.hasOwn(nodes, start) || !Object.hasOwn(nodes, finish) || !Array.isArray(data.legs) || !data.legs.length) {
    throw new Error('Invalid track junctions or endpoints.')
  }

  const legs = data.legs.map(leg => {
    if (!leg || typeof leg.from !== 'string' || typeof leg.to !== 'string' || leg.from === leg.to ||
      !Object.hasOwn(nodes, leg.from) || !Object.hasOwn(nodes, leg.to) ||
      !Array.isArray(leg.points) || !leg.points.every(isPoint)) {
      throw new Error('Invalid directed track leg.')
    }
    return { from: leg.from, to: leg.to, ...measureLeg([nodes[leg.from], ...leg.points, nodes[leg.to]]) }
  })

  const fromStart = reachableNodes(start, legs.map(({ from, to }) => [from, to]))
  const toFinish = reachableNodes(finish, legs.map(({ from, to }) => [to, from]))
  if (!fromStart.has(finish) || legs.some(leg => leg.to === start || leg.from === finish ||
    !fromStart.has(leg.from) || !toFinish.has(leg.to))) {
    throw new Error('Every track leg must belong to a route from start to finish.')
  }
  if (!Array.isArray(checkpoints) || new Set(checkpoints).size !== checkpoints.length || checkpoints.some(id =>
    typeof id !== 'string' || id === start || id === finish || !fromStart.has(id) || !toFinish.has(id))) {
    throw new Error('Track checkpoints must identify distinct junctions between start and finish.')
  }

  function sampleIncoming(node: string) {
    const leg = legs.find(leg => leg.to === node)!
    return leg.sample(leg.lengthMeters)
  }

  return {
    name: data.name,
    legs,
    start: legs.find(leg => leg.from === start)!.sample(0),
    finish: sampleIncoming(finish),
    checkpoints: checkpoints.map(sampleIncoming),
  }
}

export function createTrack(input: unknown) {
  const data = input as Partial<TrackData> | null
  if (!data || typeof data.name !== 'string' || !data.name.trim()) throw new Error('Invalid track name.')
  if (data.version === 2) return createBranchedTrack({ ...data, name: data.name })
  if (data.version !== 1 || !Array.isArray(data.points) || data.points.length < 2 || !data.points.every(isPoint)) {
    throw new Error('Invalid track geometry.')
  }

  const leg = measureLeg(data.points)
  const { lengthMeters, sample } = leg
  if (!Array.isArray(data.checkpoints) || data.checkpoints.some((distance, i, checkpoints) =>
    !Number.isFinite(distance) || distance <= (checkpoints[i - 1] ?? 0) || distance >= lengthMeters)) {
    throw new Error('Track checkpoints must be in order between start and finish.')
  }

  return {
    name: data.name,
    legs: [leg],
    lengthMeters,
    sample,
    start: sample(0),
    finish: sample(lengthMeters),
    checkpoints: data.checkpoints.map(sample),
  }
}

export type Track = ReturnType<typeof createTrack>
