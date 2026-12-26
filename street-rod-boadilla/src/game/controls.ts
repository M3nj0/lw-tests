import type { DriveInput } from './course.ts'
import type { RaceResult } from './race-hud.ts'

export function canDriveReport(outcome: RaceResult['outcome'] | undefined, shown: boolean) {
  return outcome === 'engine' && shown
}

export function drivingControls(canvas: HTMLCanvasElement, signal: AbortSignal, options: {
  acceptsKeys: () => boolean
  inputChanged?: (input: DriveInput) => void
  escape: () => void
}) {
  const keys = new Set<string>()
  const drivingKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'])

  function read(): DriveInput {
    const left = keys.has('KeyA') || keys.has('ArrowLeft')
    const right = keys.has('KeyD') || keys.has('ArrowRight')
    return {
      throttle: keys.has('KeyW') || keys.has('ArrowUp'),
      brake: keys.has('KeyS') || keys.has('ArrowDown'),
      handbrake: keys.has('Space'),
      steer: left === right ? 0 : left ? -1 : 1,
    }
  }

  function clear() {
    keys.clear()
    options.inputChanged?.(read())
  }

  window.addEventListener('keydown', event => {
    if (event.code === 'Escape' && !event.repeat) options.escape()
    if (!drivingKeys.has(event.code) || !options.acceptsKeys()) return
    event.preventDefault()
    if (keys.has(event.code)) return
    keys.add(event.code)
    options.inputChanged?.(read())
  }, { signal })
  window.addEventListener('keyup', event => {
    if (keys.delete(event.code)) options.inputChanged?.(read())
  }, { signal })
  window.addEventListener('blur', clear, { signal })
  document.addEventListener('visibilitychange', clear, { signal })
  signal.addEventListener('abort', clear, { once: true })
  canvas.addEventListener('contextmenu', event => event.preventDefault(), { signal })

  return { clear, read }
}
