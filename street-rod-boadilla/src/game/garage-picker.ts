import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { angleBetween } from './chase.ts'
import { garageView, pickBay, type Bay } from './garage.ts'

// The buttons label the cars in screen order. The cars themselves are targets too.
export function garagePicker(root: HTMLElement, camera: PerspectiveCamera, bays: Bay[],
  reduced: MediaQueryList, signal: AbortSignal, choose: (bay: Bay, event: Event) => void) {
  const panel = document.createElement('section')
  panel.className = 'srb-garage'
  panel.hidden = true
  const heading = document.createElement('h1')
  heading.className = 'srb-garage-title'
  heading.textContent = 'Select Car'
  const row = document.createElement('div')
  row.className = 'srb-garage-lineup'
  panel.append(heading, row)
  root.append(panel)

  const overview = garageView(bays, undefined, camera.aspect)
  const right = overview.target.clone().sub(overview.eye).cross(camera.up).normalize()
  const order = [...bays].sort((a, b) => a.parked.position.dot(right) - b.parked.position.dot(right))
  let focus: Bay | undefined
  let pan = 0, incoming = 0
  const target = new Vector3(), offset = new Vector3()
  const buttons = order.map(bay => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = bay.name
    button.dataset.model = bay.model
    button.addEventListener('focus', () => highlight(bay), { signal })
    button.addEventListener('click', event => choose(bay, event), { signal })
    row.append(button)
    return button
  })

  function highlight(bay?: Bay) {
    if (bay === focus) return
    focus = bay
    for (const [i, button] of buttons.entries()) button.classList.toggle('is-focused', order[i] === focus)
    panel.classList.toggle('is-aimed', !!focus)
  }

  function point(event: MouseEvent) {
    const rect = panel.getBoundingClientRect()
    const x = 2 * (event.clientX - rect.left) / rect.width - 1
    const y = 1 - 2 * (event.clientY - rect.top) / rect.height
    pan = x
    const label = buttons.indexOf(event.target as HTMLButtonElement)
    if (label >= 0) return order[label]
    return incoming < .25 ? pickBay(bays, camera, x, y) : undefined
  }

  panel.addEventListener('pointermove', event => highlight(point(event)), { signal })
  panel.addEventListener('pointerleave', () => { highlight(); pan = 0 }, { signal })
  panel.addEventListener('click', event => {
    if (event.target instanceof HTMLButtonElement) return
    const bay = point(event)
    if (bay) choose(bay, event)
  }, { signal })
  panel.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const i = focus ? order.indexOf(focus) : event.key === 'ArrowLeft' ? 0 : -1
    buttons[(i + (event.key === 'ArrowLeft' ? -1 : 1) + order.length) % order.length].focus({ preventScroll: true })
  }, { signal })
  panel.tabIndex = -1

  return {
    open(from: Vector3) {
      panel.hidden = false
      focus = undefined
      pan = 0
      incoming = reduced.matches ? 0 : 1
      target.copy(from).y += .87
      panel.focus({ preventScroll: true })
    },
    close() {
      highlight()
      panel.hidden = true
      return target
    },
    update(seconds: number) {
      const shot = garageView(bays, reduced.matches ? undefined : focus, camera.aspect)
      const aim = shot.eye.sub(shot.target)
      const end = Math.atan2(aim.z, aim.x) - (reduced.matches ? 0 : pan * .095)
      offset.subVectors(camera.position, target)
      const start = Math.atan2(offset.z, offset.x)
      const blend = reduced.matches ? 1 : 1 - Math.exp(-seconds * (incoming > .25 ? 5.4 : 7.5))
      incoming *= 1 - blend
      const angle = start + angleBetween(start, end) * blend
      const radius = MathUtils.lerp(Math.hypot(offset.x, offset.z), Math.hypot(aim.x, aim.z), blend)
      target.lerp(shot.target, blend)
      camera.position.set(target.x + Math.cos(angle) * radius, target.y + MathUtils.lerp(offset.y, aim.y, blend), target.z + Math.sin(angle) * radius)
      camera.lookAt(target)
    },
  }
}
