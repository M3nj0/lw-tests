const refreshSeconds = .5

/** Shows the frames per second of the last half second. Each call counts one drawn frame. */
export function frameRate(root: HTMLElement) {
  const label = document.createElement('div')
  label.className = 'srb-game-frame-rate'
  label.setAttribute('aria-hidden', 'true')
  label.textContent = '0 FPS'
  root.append(label)
  let frames = 0
  let elapsed = 0

  return (seconds: number) => {
    frames++
    elapsed += seconds
    if (elapsed < refreshSeconds) return
    label.textContent = `${Math.round(frames / elapsed)} FPS`
    frames = elapsed = 0
  }
}
