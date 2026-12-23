import type { Area, Point } from './map.ts'

export function isParterre(area: Area) {
  return area.t === 'park' && area.p.every(([x,z]) => x >= 801 && x < 918 && z < -198 && z > -308)
}

// Coordinates in metres along the lower garden wall, then away from the palace.
const span = Math.hypot(205, 184)
const east = 205 / span, south = 184 / span
export function gardenPoint(u: number, v: number): Point {
  return [787 + east*u + south*v, -126 - south*u + east*v]
}

// The paths and plot patterns follow the 2023 aerial tile, read from the palace outwards.
const columns = [[14,38], [47,71], [79,103], [111,136], [144,169], [177,201], [209,233], [241,265]]
const rows = [[12,33], [42,65], [74,96], [107,127]]
export const grounds = { left: 1, right: 278, top: -74, bottom: 138 }
const patterns = [
  ['lawn', 'cross', 'rows', 'rows', 'rows', 'rows', 'cross', 'lawn'],
  ['diagonal', 'stripes', 'lawn', 'orchard', 'orchard', 'checks', 'stripes', 'cross'],
  ['rows', 'cross', 'checks', 'orchard', 'orchard', 'lawn', 'stripes', 'diagonal'],
  ['lawn', 'cross', 'stripes', 'knot', 'knot', 'stripes', 'cross', 'lawn'],
]
export const plots = rows.flatMap(([top,bottom], row) => columns.map(([left,right], col) => ({
  col, left, top, width: right - left, height: bottom - top, pattern: patterns[row][col],
})))

const gravel = '#e9d8b4'

export function paintGardens(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.transform(east, -south, south, east, 787, -126)
  // Keep the paths and lawn continuous across the two terrain tiles.
  ctx.fillStyle = gravel
  ctx.fillRect(85, -92, 110, 20)
  ctx.fillRect(grounds.left, grounds.top, grounds.right - grounds.left, grounds.bottom - grounds.top)
  ctx.fillStyle = '#589b4e'
  ctx.fillRect(88, -81, 49, 5)
  ctx.fillRect(143, -81, 49, 5)
  // The side lawns stop at the retaining walls. Keep all three approaches open.
  ctx.fillStyle = '#92bc62'
  for (const [left, right] of [[4,40],[44,82],[198,235],[239,275]]) {
    ctx.fillRect(left, -71, right-left, 50)
  }
  for (const [left, right] of [[4,40],[44,136],[144,235],[239,275]]) {
    ctx.fillRect(left, -17, right-left, 14)
  }
  for (const {left, top, width, height, pattern} of plots) {
    ctx.save()
    ctx.translate(left, top)
    ctx.fillStyle = pattern === 'lawn' ? '#69ae54' : '#81b754'
    ctx.fillRect(0, 0, width, height)
    if (pattern === 'lawn') {
      ctx.fillStyle = '#76b158'
      for (let j=0; j<8; j+=2) ctx.fillRect(0, j*height/8, width, height/8)
    } else if (pattern === 'checks') {
      ctx.fillStyle = '#589746'
      for (let i=0; i<6; i++) for (let j=i%2; j<6; j+=2) {
        ctx.fillRect(i*width/6, j*height/6, width/6, height/6)
      }
    } else if (pattern === 'diagonal') {
      ctx.strokeStyle = gravel
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(width, height)
      ctx.moveTo(0, height)
      ctx.lineTo(width, 0)
      ctx.stroke()
    } else {
      if (pattern === 'rows' || pattern === 'stripes') {
        const vertical = pattern === 'stripes'
        for (let i=0; i<10; i++) {
          ctx.fillStyle = i % 2 ? '#5f9746' : '#84b75e'
          if (vertical) ctx.fillRect(i*width/10, 0, width/10, height)
          else ctx.fillRect(0, i*height/10, width, height/10)
        }
      }
      ctx.fillStyle = gravel
      ctx.fillRect(width/2 - .8, 0, 1.6, height)
      if (pattern !== 'stripes') ctx.fillRect(0, height/2 - .8, width, 1.6)
    }
    ctx.strokeStyle = '#21392650'
    ctx.lineWidth = 1.4
    ctx.strokeRect(0, 0, width, height)
    ctx.restore()
  }
  ctx.restore()
}
