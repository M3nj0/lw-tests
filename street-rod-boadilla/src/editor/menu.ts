import { describePosition, type LocationDetails } from './location.ts'
import { createMinimap } from './minimap.ts'
import type { CameraPosition } from './navigation.ts'
import { speedLevels } from './navigation.ts'

export function createEditorMenu(changeSpeed: (level: number) => void, signal: AbortSignal) {
  const element = document.createElement('aside')
  element.className = 'editor-tools'
  element.hidden = true
  element.setAttribute('aria-label', 'Editor controls')
  element.innerHTML = `
    <div class="editor-speed">
      <input id="editor-speed" type="range" aria-label="Movement speed" min="${speedLevels.min}"
        max="${speedLevels.max}" value="${speedLevels.initial}" step="1">
      <output for="editor-speed">${speedLevels.initial}</output>
    </div>
    <label class="editor-selection-mode">
      <input type="checkbox"> Selection mode
    </label>
    <div class="editor-location" aria-live="polite">
      <p data-position></p>
      <p data-street hidden></p>
      <p data-area hidden></p>
    </div>
  `

  const slider = element.querySelector<HTMLInputElement>('[type="range"]')!
  const selectionMode = element.querySelector<HTMLInputElement>('[type="checkbox"]')!
  const output = element.querySelector('output')!
  const position = element.querySelector<HTMLElement>('[data-position]')!
  const street = element.querySelector<HTMLElement>('[data-street]')!
  const area = element.querySelector<HTMLElement>('[data-area]')!
  const minimap = createMinimap()
  element.append(minimap.element)
  slider.addEventListener('input', () => {
    output.value = slider.value
    changeSpeed(slider.valueAsNumber)
  }, { signal })

  function showLocation(details: LocationDetails) {
    street.textContent = details.street
    street.hidden = !details.street
    area.textContent = [details.area, details.landmark].filter(Boolean).join(' · ')
    area.hidden = !area.textContent
  }

  function open(view: CameraPosition) {
    const { chunk, direction, bearing } = describePosition(view.x, view.z, view.yaw)
    position.textContent = `Chunk ${chunk} · ${direction} ${bearing}°`
    showLocation({ street: '', area: '', landmark: '' })
    minimap.centerOn(view)
    element.hidden = false
  }

  return { element, open, showLocation, selectionEnabled: () => selectionMode.checked }
}
