import { createMapLoader } from './map-assets.ts'
import './loading.css'

const host = document.querySelector<HTMLElement>('#game')!
const overlay = document.querySelector<HTMLElement>('#loading-screen')!
const progress = overlay.querySelector('progress')!
const failure = overlay.querySelector<HTMLElement>('.loading-error')!
const retry = failure.querySelector('button')!
const loader = createMapLoader(new URL('.', document.baseURI))
const lifetime = new AbortController()
let running = false
let unmount: (() => void) | undefined

async function start() {
  if (running || lifetime.signal.aborted) return
  running = true
  failure.hidden = true
  progress.hidden = false
  progress.setAttribute('aria-label', 'Loading map')
  progress.removeAttribute('value')
  const attempt = new AbortController()
  const cancel = () => attempt.abort(lifetime.signal.reason)
  lifetime.signal.addEventListener('abort', cancel, { once: true })

  try {
    const assets = await loader.load(attempt.signal, (ready, total) => {
      progress.max = total
      progress.value = ready
    })
    attempt.signal.throwIfAborted()
    progress.setAttribute('aria-label', 'Preparing the game')
    progress.removeAttribute('value')
    const { mountGame } = await import('./client.ts')
    attempt.signal.throwIfAborted()
    const cleanup = await mountGame(host, assets, attempt.signal)
    if (attempt.signal.aborted) {
      cleanup()
      return
    }
    unmount = cleanup
    overlay.remove()
  } catch (error) {
    lifetime.signal.removeEventListener('abort', cancel)
    attempt.abort()
    if (lifetime.signal.aborted) return
    host.replaceChildren()
    console.error('Game loading failed', error)
    progress.hidden = true
    failure.hidden = false
    retry.focus()
  } finally {
    running = false
  }
}

function teardown() {
  if (lifetime.signal.aborted) return
  lifetime.abort()
  unmount?.()
  loader.clear()
}

window.addEventListener('pagehide', event => {
  if (!event.persisted) teardown()
}, { signal: lifetime.signal })
retry.addEventListener('click', start, { signal: lifetime.signal })
import.meta.hot?.dispose(teardown)
void start()
