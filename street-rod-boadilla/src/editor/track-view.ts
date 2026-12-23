import type { Scene } from 'three'
import { createTrackArrows } from '../track-arrows.ts'
import { createTrack } from '../track.ts'
import type { ReadJson } from './roads.ts'

type TrackScene = { scene: Scene; ground: (x: number, z: number) => number; readJson: ReadJson }
type TrackCatalog = { active: string | null; tracks: { id: string; name: string }[] }

export function createTrackPreview(world: TrackScene, signal: AbortSignal) {
  let arrows: ReturnType<typeof createTrackArrows> | undefined
  let revision = 0

  function clear() {
    if (!arrows) return
    world.scene.remove(arrows)
    arrows.geometry.dispose()
    arrows.material.dispose()
    arrows = undefined
  }

  async function show(id: string | null) {
    const request = ++revision
    if (signal.aborted) return false
    if (id === null) {
      clear()
      return true
    }
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('Invalid track ID.')
    try {
      const data = await world.readJson<unknown>(`tracks/${id}.json`)
      if (signal.aborted || revision !== request) return false
      const next = createTrackArrows(createTrack(data), world.ground)
      clear()
      arrows = next
      world.scene.add(arrows)
      return true
    } catch (error) {
      if (signal.aborted || revision !== request) return false
      throw error
    }
  }

  signal.addEventListener('abort', clear, { once: true })
  return { show }
}

export function createTrackSelector(world: TrackScene, signal: AbortSignal) {
  const element = document.createElement('div')
  element.className = 'editor-tracks'
  element.hidden = true
  element.innerHTML = `
    <label>Track <select><option value="">No track</option></select></label>
    <p role="status" hidden></p>
  `
  const select = element.querySelector('select')!
  const status = element.querySelector('p')!
  const preview = createTrackPreview(world, signal)
  let shown = ''

  async function changeTrack() {
    const id = select.value
    status.hidden = true
    try {
      if (await preview.show(id || null)) shown = id
    } catch (error) {
      if (signal.aborted || select.value !== id) return
      console.warn('Could not display track', error)
      select.value = shown
      status.textContent = 'Could not load this track.'
      status.hidden = false
    }
  }

  select.addEventListener('change', () => { void changeTrack() }, { signal })
  void world.readJson<TrackCatalog>('tracks/index.json').then(catalog => {
    if (signal.aborted) return
    for (const { id, name } of catalog.tracks) select.add(new Option(name, id))
    select.value = catalog.tracks.find(track => track.id === catalog.active)?.id ?? ''
    element.hidden = false
    return changeTrack()
  }).catch(error => {
    if (signal.aborted) return
    console.warn('Could not load track catalog', error)
    element.hidden = false
    select.disabled = true
    status.textContent = 'Tracks are unavailable.'
    status.hidden = false
  })

  return element
}
