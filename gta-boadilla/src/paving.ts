import type { Geography, Point, Road } from './map.ts'

const paths = new Map([
  ['footway', '#e9d8b4'],
  ['path', '#dcc39a'],
  ['bridleway', '#dcc39a'],
  ['track', '#cfb28a'],
  ['cycleway', '#c9ab91'],
  ['steps', '#d4bf9e'],
])

const mainRoads = new Set(['primary', 'secondary', 'tertiary', 'trunk'])
export const sidewalk = '#ece0ca'

export function roadStrokes(road: Road) {
  const kind = road.t.replace(/_link$/, '')
  const motorway = kind === 'motorway'
  let surface = '#8c847c'
  if (motorway) surface = '#626464'
  else if (mainRoads.has(kind)) surface = '#807b77'
  else if (kind === 'service') surface = '#938980'
  else if (kind === 'pedestrian') surface = '#dec3a0'
  const shoulder = motorway ? 1 : kind === 'service' ? 1.25 : 2.5
  return [
    { width: road.w + shoulder, color: sidewalk },
    { width: road.w + .55, color: '#b7a294' },
    { width: road.w, color: surface },
  ]
}

function stroke(ctx: CanvasRenderingContext2D, points: Point[], width: number, color: string) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

export function paintPaving(ctx: CanvasRenderingContext2D, data: Geography, afterPaths?: () => void) {
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.setLineDash([])
  for (const road of data.roads) {
    const color = paths.get(road.t)
    if (color) stroke(ctx, road.p, road.w, color)
  }
  afterPaths?.()

  const streets = data.roads.filter(road => !paths.has(road.t))
    .sort((a, b) => Number(b.t === 'pedestrian') - Number(a.t === 'pedestrian'))
    .map(road => ({ points: road.p, layers: roadStrokes(road) }))
  // Lay each material across the whole network before painting the next.
  // This keeps curbs outside intersections and walking routes beneath road lanes.
  for (let layer = 0; layer < 3; layer++) {
    for (const { points, layers } of streets) {
      const { width, color } = layers[layer]
      stroke(ctx, points, width, color)
    }
  }

  ctx.lineCap = 'butt'
  for (const rail of data.rails ?? []) {
    ctx.setLineDash([])
    stroke(ctx, rail, 2.45, '#a0917b')
    ctx.setLineDash([.2, .46])
    stroke(ctx, rail, 2.2, '#6d6256')
  }
  ctx.restore()
}
