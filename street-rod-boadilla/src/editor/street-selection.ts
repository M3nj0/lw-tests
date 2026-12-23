import { sectionKey, type createRoadIndex, type RoadSection } from './roads.ts'

export function createStreetSelection(roads: ReturnType<typeof createRoadIndex>, highlight: (sections: RoadSection[]) => void, signal: AbortSignal) {
  const element = document.createElement('form')
  element.className = 'editor-selection'
  element.hidden = true
  element.setAttribute('aria-label', 'Save street selection')
  element.innerHTML = `
    <div class="editor-selection-fields">
      <input type="text" aria-label="Selection name" placeholder="Selection name" maxlength="100" required>
      <button type="submit">Save</button>
      <button type="button">Clear</button>
    </div>
    <p role="status" hidden></p>
  `
  const name = element.querySelector('input')!
  const save = element.querySelector<HTMLButtonElement>('[type="submit"]')!
  const clear = element.querySelector<HTMLButtonElement>('[type="button"]')!
  const status = element.querySelector('p')!
  const selected = new Map<string, RoadSection>()
  let revision = 0
  let pending = Promise.resolve()

  function showStatus(message: string) {
    status.textContent = message
    status.hidden = !message
  }

  function update() {
    element.hidden = selected.size === 0
    highlight([...selected.values()])
  }

  function select(x: number, z: number) {
    const current = revision
    pending = pending.then(async () => {
      if (signal.aborted || current !== revision) return
      const next = await roads.pick(x, z)
      if (!next || signal.aborted || current !== revision) return
      if (selected.delete(sectionKey(next))) {
        showStatus('')
        update()
        return
      }
      const last = [...selected.values()].at(-1)
      const added = last ? await roads.extend(last, next) : [next]
      if (signal.aborted || current !== revision) return
      for (const section of added) selected.set(sectionKey(section), section)
      showStatus('')
      update()
    }).catch(error => {
      if (!signal.aborted) console.warn('Could not select the street', error)
    })
  }

  clear.addEventListener('click', () => {
    revision++
    selected.clear()
    name.value = ''
    showStatus('')
    update()
  }, { signal })

  element.addEventListener('submit', async event => {
    event.preventDefault()
    if (save.disabled || !selected.size) return
    save.disabled = clear.disabled = true
    showStatus('')
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}__editor/selections`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ name: name.value, kind: 'street', sections: [...selected.values()] }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || typeof result.filename !== 'string') {
        showStatus(result.error ?? 'The selection could not be saved.')
      } else {
        showStatus(`Saved to ${result.filename}`)
      }
    } catch (error) {
      if (!signal.aborted) {
        console.warn('Could not save the street selection', error)
        showStatus('The selection could not be saved.')
      }
    } finally {
      save.disabled = clear.disabled = false
    }
  }, { signal })

  return { element, select }
}
