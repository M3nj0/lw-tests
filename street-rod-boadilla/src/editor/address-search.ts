export type StreetDestination = [name: string, x: number, z: number, bearing: number]

const abbreviations: Record<string, string> = { av: 'avenida', avda: 'avenida', c: 'calle', cl: 'calle', pza: 'plaza' }

function nameKey(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function match(streets: StreetDestination[], query: string) {
  const words = query.split(' ').filter(Boolean)
  if (!words.length) return []
  return streets.flatMap(destination => {
    const name = nameKey(destination[0])
    if (!words.every(word => name.includes(word))) return []
    const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3
    return [{ destination, rank }]
  }).sort((a, b) => a.rank - b.rank).slice(0, 7).map(result => result.destination)
}

export function searchAddresses(streets: StreetDestination[], input: string) {
  const query = nameKey(input).replace(/^(avda|av|cl|c|pza)\b/, abbreviation => abbreviations[abbreviation])
  const exact = match(streets, query)
  if (exact.length) return exact
  const street = query.replace(/\s+(?:28660\s+)?boadilla(?: del monte)?$/, '')
    .replace(/\s+(?:n(?:o|umero)?\s+)?\d+[a-z]?$/, '')
  return street === query ? [] : match(streets, street)
}

export function createAddressSearch(readStreets: () => Promise<StreetDestination[]>, goTo: (destination: StreetDestination) => void, signal: AbortSignal) {
  const form = document.createElement('form')
  form.className = 'editor-address-search'
  form.setAttribute('role', 'search')
  form.innerHTML = `
    <label class="editor-search-field">
      <span class="editor-search-icon" aria-hidden="true"></span>
      <input type="search" aria-label="Find an address" placeholder="Find an address" autocomplete="off" required>
    </label>
    <div class="editor-search-results" hidden></div>
  `
  const input = form.querySelector('input')!
  const results = form.querySelector<HTMLElement>('.editor-search-results')!
  let destinations: Promise<StreetDestination[]> | undefined
  let request = 0

  function choose(destination: StreetDestination) {
    input.value = ''
    results.hidden = true
    results.replaceChildren()
    goTo(destination)
  }

  async function search() {
    const current = ++request
    results.hidden = true
    results.replaceChildren()
    if (!input.value.trim()) return

    try {
      destinations ??= readStreets().catch(error => {
        destinations = undefined
        throw error
      })
      const streets = await destinations
      if (signal.aborted || current !== request) return
      const matches = searchAddresses(streets, input.value)
      if (!matches.length) results.textContent = 'No matching streets.'
      for (const destination of matches) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = destination[0]
        button.addEventListener('click', () => choose(destination), { once: true })
        results.append(button)
      }
      results.hidden = false
    } catch (error) {
      if (!signal.aborted && current === request) {
        console.warn('Could not load street destinations', error)
        results.textContent = 'Street search is unavailable.'
        results.hidden = false
      }
    }
  }

  input.addEventListener('input', () => { void search() }, { signal })
  form.addEventListener('submit', event => {
    event.preventDefault()
    results.querySelector('button')?.click()
  }, { signal })
  return form
}
