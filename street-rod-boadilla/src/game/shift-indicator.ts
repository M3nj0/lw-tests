import type { Gear } from './course.ts'

const slots: readonly (readonly Gear[])[] = [[1, 2], [3, 4], [5, -1]]
const allGears: readonly Gear[] = [0, ...slots.flat()]
const gearLabel = (gear: Gear) => gear === -1 ? 'R' : String(gear || 'N')
const pitch = 30
const travel = 26
const knobRadius = 12 // Half the CSS knob diameter, in percent of gate height.
const slotX = (column: number) => 25 + pitch * column
const slotY = (row: number) => 58 + travel * row
const labelOffsetX = 12
const labelOffsetY = 8
const shiftButton = 0
const shiftButtonMask = 1
type Point = { x: number, y: number }

function position(gear: Gear) {
  const index = allGears.indexOf(gear) - 1
  return gear === 0
    ? { x: slotX(1), y: slotY(0) }
    : { x: slotX(Math.floor(index / 2)), y: slotY(index % 2 ? 1 : -1) }
}

function labelPosition(gear: Gear) {
  const slot = position(gear)
  // Neutral's label sits on the left end of the bar, its detent in the middle.
  return { x: (gear === 0 ? slotX(0) : slot.x) - labelOffsetX, y: slot.y - labelOffsetY }
}

function crossbar(x: number) {
  return { x: Math.max(slotX(0), Math.min(slotX(slots.length - 1), x)), y: slotY(0) }
}

// The SVG stretches to fill the plate. Compare distances in units of plate height.
function distance(a: Point, b: Point, aspect: number) {
  return Math.hypot((a.x - b.x) * aspect, a.y - b.y)
}

function nearestRail(pivot: Point, aspect: number) {
  let point = crossbar(pivot.x)
  for (const [column, columnGears] of slots.entries()) {
    const x = slotX(column)
    const y = Math.max(slotY(-1), Math.min(slotY(columnGears.length - 1), pivot.y))
    if (distance({ x, y }, pivot, aspect) < distance(point, pivot, aspect)) point = { x, y }
  }
  return point
}

function targetGear(cursor: Point, pivot: Point, aspect: number, current: Gear): Gear | undefined {
  const { x, y } = cursor
  if (x < 0 || x > 100 || y < 0 || y > 100) return

  // The upper rim can overlap the next row. Protect a stationary grip, then
  // prefer an explicit drop on a number or the visible end of a slot.
  if (distance(pivot, position(current), aspect) <= 5) return current
  for (const gear of allGears) {
    if (distance(cursor, labelPosition(gear), aspect) <= 9) return gear
    if (distance(cursor, gear ? position(gear) : crossbar(x), aspect) <= 5) return gear
  }
  for (const gear of allGears) {
    if (distance(pivot, gear ? position(gear) : crossbar(pivot.x), aspect) <= 5) return gear
  }

  // Otherwise allow a loose drop alongside the slot, spanning knob and base.
  const neutralY = slotY(0) - labelOffsetY
  const margin = pitch / 3
  if (Math.abs(y - neutralY) <= travel / 2) {
    if (Math.abs(x - crossbar(x).x) <= margin) return 0
    return
  }
  if (y < slotY(-1) - travel || y > slotY(1) + travel / 2) return
  for (const [column, gears] of slots.entries()) {
    if (Math.abs(x - slotX(column)) <= margin) return gears[y < neutralY ? 0 : 1]
  }
}

export function shiftIndicator(host: HTMLElement, signal: AbortSignal, options: {
  canvas: HTMLCanvasElement
  gear: () => Gear
  shift: (gear: Gear) => void
  clutch: (held: boolean) => void
  forecastRpm: (gear: Gear) => number
  acceptsShift: () => boolean
  canEngage: (gear: Gear) => boolean
}) {
  const { canvas } = options
  const frame = document.createElement('div')
  frame.className = 'srb-game-shifter'
  frame.hidden = true
  frame.setAttribute('role', 'img')
  host.append(frame)

  const labels = new Map<Gear, HTMLElement>()
  function labelGear(gear: Gear) {
    const { x, y } = labelPosition(gear)
    const label = document.createElement('span')
    label.className = 'srb-game-shifter-gear'
    label.style.left = `${x}%`
    label.style.top = `${y}%`
    label.textContent = gearLabel(gear)
    labels.set(gear, label)
  }

  let gate = `M${slotX(0)} ${slotY(0)}H${slotX(slots.length - 1)}`
  labelGear(0)
  for (const [column, gears] of slots.entries()) {
    gate += `M${slotX(column)} ${slotY(-1)}V${slotY(gears.length - 1)}`
    gears.forEach(labelGear)
  }
  frame.innerHTML = `
    <svg class="srb-game-shifter-gate" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-linecap="round">
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
    </svg>
    <i></i><i></i><i></i><i></i>`
  const opening = frame.querySelector('svg')!
  const lever = document.createElement('span')
  lever.className = 'srb-game-shifter-lever'
  const knob = document.createElement('span')
  knob.className = 'srb-game-shifter-knob'
  knob.innerHTML = `
    <svg viewBox="0 0 32 32" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
      <path d="M5 6V26 M16 6V26 M27 6V26 M5 16H27"/>
    </svg>`
  lever.append(knob)
  frame.append(...labels.values(), lever)

  let pointer: number | undefined
  let grip: Point | undefined
  let engaged: Gear | undefined
  let candidate: Gear | undefined
  let hazardous = false
  let blocked = false

  function moveLever({ x, y }: Point) {
    lever.style.left = `${x}%`
    lever.style.top = `${y}%`
  }

  function render(next: Gear | undefined) {
    const current = options.gear()
    const locked = next !== undefined && next !== current && !options.canEngage(next)
    const danger = !locked && next !== undefined && next !== 0 && next !== current && options.forecastRpm(next) > 8000
    if (engaged === current && candidate === next && hazardous === danger && blocked === locked) return

    engaged = current
    candidate = next
    hazardous = danger
    blocked = locked
    frame.classList.toggle('is-blocked', blocked)
    frame.classList.toggle('is-hazardous', hazardous)
    for (const [value, label] of labels) {
      label.classList.toggle('is-engaged', value === engaged)
      label.classList.toggle('is-candidate', value === candidate && value !== engaged)
    }
    const selection = next === undefined || next === current ? '' : `, gear ${gearLabel(next)} ${blocked ? 'locked' : 'selected'}`
    frame.setAttribute('aria-label', `Gear lever, gear ${gearLabel(current)} engaged${selection}${hazardous ? ', over-rev risk' : ''}`)
  }

  function clear() {
    if (pointer === undefined) return
    const id = pointer
    pointer = undefined
    grip = undefined
    frame.hidden = true
    frame.classList.remove('is-grabbed')
    moveLever(position(options.gear()))
    render(undefined)
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    options.clutch(false)
  }

  function preview(event: MouseEvent) {
    const gate = opening.getBoundingClientRect()
    const x = (event.clientX - gate.left) * 100 / gate.width
    const y = (event.clientY - gate.top) * 100 / gate.height
    if (!grip) {
      const box = knob.getBoundingClientRect()
      const dx = event.clientX - box.left - box.width / 2
      const dy = event.clientY - box.top - box.height / 2
      if (Math.hypot(dx, dy) > box.width / 2) return

      // Keep the exact point under the cursor, even when grabbing the rim.
      const pivot = position(options.gear())
      grip = { x: pivot.x - x, y: pivot.y - y }
      frame.classList.add('is-grabbed')
      return
    }

    const aspect = gate.width / gate.height
    const pivot = { x: x + grip.x, y: y + grip.y }
    const rail = nearestRail(pivot, aspect)
    const next = targetGear({ x, y }, pivot, aspect, options.gear())
    // Keep the last reachable position on a miss. Re-entering any slot resumes tracking.
    if (distance(rail, pivot, aspect) <= knobRadius) moveLever(rail)
    else if (next !== undefined) moveLever(next ? position(next) : crossbar(x))
    render(next)
    return next
  }

  function release(event: MouseEvent) {
    if (event.button !== shiftButton || pointer === undefined) return
    const next = grip && preview(event)
    if (next !== undefined && next !== options.gear() && !blocked && options.acceptsShift()) options.shift(next)
    clear()
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== shiftButton || event.pointerType === 'touch' || pointer !== undefined || !options.acceptsShift()) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    pointer = event.pointerId
    frame.hidden = false
    options.clutch(true)
    moveLever(position(options.gear()))
    render(undefined)
  }, { signal })
  canvas.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId) return
    if (event.buttons & shiftButtonMask) preview(event)
    // Releasing the shift button while another stays down produces pointermove instead of pointerup.
    else if (event.button === shiftButton && event.buttons) release(event)
    else clear()
  }, { signal })
  canvas.addEventListener('pointerup', event => {
    if (pointer === event.pointerId) release(event)
  }, { signal })
  window.addEventListener('mouseup', release, { signal })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, event => {
      if (pointer === event.pointerId) clear()
    }, { signal })
  }
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('keydown', event => {
    if (event.code === 'Escape') clear()
  }, { signal })
  document.addEventListener('visibilitychange', clear, { signal })
  signal.addEventListener('abort', clear, { once: true })

  return { clear, refresh: () => { if (pointer !== undefined) render(candidate) } }
}
