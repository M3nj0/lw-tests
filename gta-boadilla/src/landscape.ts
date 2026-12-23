import { isParterre, paintGardens } from './gardens.ts'
import { TILE, tileCorner, type Area, type Geography, type Point } from './map.ts'
import { paintPaving } from './paving.ts'

const meadow = '#8dcb76'
const colors = new Map([
  ['forest', '#6aac70'],
  ['scrub', '#93bc78'],
  ['farmland', '#c9c484'],
  ['park', '#a5cd73'],
  ['grass', '#b2d480'],
  ['golf', '#95bd79'],
  ['sports', '#7db88e'],
  ['water', '#63aaa9'],
  ['pool', '#69cfd7'],
  ['sand', '#eed19c'],
  ['residential', '#93c887'],
  ['industrial', '#b9b3a5'],
  ['commercial', '#c7bca9'],
  ['parking', '#bdb1a4'],
  ['paved', '#dec1a1'],
])

function traceRing(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i])
  ctx.closePath()
}

function fillArea(ctx: CanvasRenderingContext2D, area: Area, color: string) {
  ctx.beginPath()
  traceRing(ctx, area.p)
  for (const hole of area.h ?? []) traceRing(ctx, hole)
  ctx.fillStyle = color
  ctx.fill('evenodd')
}

export function paintLandscape(ctx: CanvasRenderingContext2D, areas: Area[], x: number, z: number) {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = meadow
  ctx.fillRect(x, z, TILE, TILE)

  // The geography generator orders the original polygons by decreasing area before clipping.
  for (const area of areas) {
    const color = colors.get(area.t)
    if (color) fillArea(ctx, area, color)
  }
  ctx.restore()
}

// Use the same layers and metre coordinates for the island overview and local tiles.
export function paintSurface(ctx: CanvasRenderingContext2D, key: string, data: Geography) {
  const [x,z] = tileCorner(key)
  paintLandscape(ctx, data.areas, x, z)
  paintPaving(ctx, data, () => {
    if (key !== '2_-1' && key !== '1_-1') return
    // The palace plan has its own paths on both sides of the retaining wall.
    paintGardens(ctx)
    for (const area of data.areas) {
      if (isParterre(area)) fillArea(ctx, area, '#73b547')
      if (area.t === 'water') fillArea(ctx, area, colors.get('water')!)
    }
  })
}
