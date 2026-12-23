import type { CameraPosition } from './navigation.ts'
import { mapBounds } from './terrain.ts'

const zoom = 5

export function minimapPlacement(x: number, z: number, yaw: number) {
  const size = zoom * 100
  const span = mapBounds.max - mapBounds.min
  return {
    size,
    left: 50 - ((x - mapBounds.min) / span) * size,
    top: 50 - ((z - mapBounds.min) / span) * size,
    rotation: -yaw,
  }
}

export function createMinimap() {
  const element = document.createElement('div')
  element.className = 'editor-minimap'

  const atlas = document.createElement('img')
  atlas.alt = 'Minimap of Boadilla del Monte'
  atlas.loading = 'lazy'
  atlas.src = `${import.meta.env.BASE_URL}geo/atlas.webp`

  const marker = document.createElement('span')
  marker.className = 'editor-minimap-marker'
  marker.setAttribute('aria-hidden', 'true')
  element.append(atlas, marker)

  function centerOn(view: CameraPosition) {
    const { size, left, top, rotation } = minimapPlacement(view.x, view.z, view.yaw)
    atlas.style.width = atlas.style.height = `${size}%`
    atlas.style.left = `${left}%`
    atlas.style.top = `${top}%`
    marker.style.transform = `translate(-50%, -50%) rotate(${rotation}rad)`
  }

  return { element, centerOn }
}
