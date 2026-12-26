import type { TrackPoint } from '../track.ts'
import first from './track-backdrop-data.json' with { type: 'json' }
import second from './track-2-backdrop-data.json' with { type: 'json' }

const svgNamespace = 'http://www.w3.org/2000/svg'
const artwork = { 'track 1': first, 'track 2': second }

function road(stroke: string, width: number) {
  return { fill: 'none', stroke, 'stroke-width': String(width), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
}

// Reuse the selector's affine world-to-card projection for the prebuilt path data.
export function trackBackdrop(project: (point: TrackPoint) => TrackPoint, track: keyof typeof artwork = 'track 1'): SVGGElement {
  const geometry = artwork[track]
  function layer(name: keyof typeof geometry, attributes: Record<string, string>, suffix = '') {
    const path = document.createElementNS(svgNamespace, 'path')
    path.setAttribute('class', `srb-race-map-${name}${suffix}`)
    path.setAttribute('d', geometry[name])
    for (const [key, value] of Object.entries(attributes)) path.setAttribute(key, value)
    return path
  }
  const [x, y] = project([0, 0])
  const [xFromX, yFromX] = project([1, 0])
  const [xFromZ, yFromZ] = project([0, 1])
  const matrix = [xFromX - x, yFromX - y, xFromZ - x, yFromZ - y, x, y].map(value => Number(value.toFixed(7)))
  const backdrop = document.createElementNS(svgNamespace, 'g')
  backdrop.setAttribute('class', 'srb-race-track-backdrop')
  backdrop.setAttribute('aria-hidden', 'true')
  backdrop.setAttribute('transform', `matrix(${matrix.join(' ')})`)
  backdrop.append(
    layer('neighbourhoods', { fill: '#112c39' }),
    layer('parks', { fill: '#153739' }),
    layer('water', { fill: '#144053' }),
    layer('buildings', { fill: '#2a4555', stroke: '#294452', 'stroke-width': '.8', 'stroke-linejoin': 'round' }),
    layer('rail', { ...road('#48636e', 2.8), 'stroke-dasharray': '7 5' }),
    layer('lanes', road('#355765', 2.7)),
    layer('streets', road('#0b1925', 9.4), '-edge'),
    layer('avenues', road('#0b1925', 13), '-edge'),
    layer('streets', road('#426475', 5.2)),
    layer('avenues', road('#53798b', 8)),
  )
  return backdrop
}
