import type { Gear } from './course.ts'

const slots: readonly (readonly Gear[])[] = [[1, 2], [3, 4], [5, -1]]
const allGears: readonly Gear[] = [0, ...slots.flat()]
const gearLabel = (gear: Gear) => gear === -1 ? 'R' : String(gear || 'N')
const pitch = 30
const travel = 26
const slotX = (column: number) => 25 + pitch * column
const slotY = (row: number) => 58 + travel * row
const labelOffsetX = 12
const labelOffsetY = 8
const shiftButton = 0
const shiftButtonMask = 1
type Point = { x: number, y: number }

// Mouse distances are CSS pixels. The board layout uses percentages independently.
const columnStep = 32
const slotDepth = 24
const halfway = 14
const centreCapture = 22
const centreRelease = 26
type Lever = { x: number, y: number, column: number, seated: boolean }

function slot(gear: Gear) {
  const index = allGears.indexOf(gear) - 1
  return gear === 0
    ? { column: 1, row: 0 }
    : { column: Math.floor(index / 2), row: index % 2 ? 1 : -1 }
}

function position(gear: Gear) {
  const { column, row } = slot(gear)
  return { x: slotX(column), y: slotY(row) }
}

function labelPosition(gear: Gear) {
  const slot = position(gear)
  // Neutral's label sits on the left end of the bar, its detent in the middle.
  return { x: (gear === 0 ? slotX(0) : slot.x) - labelOffsetX, y: slot.y - labelOffsetY }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function magneticColumn(x: number, column: number) {
  // The centre catches early from either side. A few extra pixels release it.
  if (x <= -centreRelease || column === 0 && x < -centreCapture) return 0
  if (x >= centreRelease || column === 2 && x > centreCapture) return 2
  return 1
}

function moveOnGate(lever: Lever, dx: number, dy: number): Gear {
  const previousY = lever.y
  lever.y = clamp(previousY + dy, -slotDepth, slotDepth)
  const neutral = Math.abs(lever.y) <= halfway
  // Carry the lateral component of a diagonal through the junction, even if a
  // single pointer event crosses both slots. Pure sideways pushes stay in gear.
  if (neutral || previousY !== lever.y) {
    lever.x = clamp(lever.x + dx, -columnStep, columnStep)
  }
  if (neutral || previousY * lever.y < 0) lever.seated = false
  if (!lever.seated) lever.column = magneticColumn(lever.x, lever.column)
  if (Math.abs(lever.y) === slotDepth) {
    lever.seated = true
    lever.x = (lever.column - 1) * columnStep
  }
  return neutral ? 0 : slots[lever.column][lever.y < 0 ? 0 : 1]
}

export function shiftIndicator(host: HTMLElement, signal: AbortSignal, options: {
  canvas: HTMLCanvasElement
  gear: () => Gear
  shift: (gear: Gear) => void
  clutch: (held: boolean) => void
  forecastRpm: (gear: Gear) => number
  acceptsShift: () => boolean
  canEngage: (gear: Gear) => boolean
  sensitivity?: () => number
  mechanicalRpm?: () => number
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
  const nodes = allGears.map(gear => {
    const { x, y } = position(gear)
    return `<circle cx="${x}" cy="${y}" r="2.6"/>`
  }).join('')
  frame.innerHTML = `
    <svg class="srb-game-shifter-gate" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-linecap="round">
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
      <path d="${gate}" vector-effect="non-scaling-stroke"/>
      ${nodes}
    </svg>`
  const knob = document.createElement('span')
  knob.className = 'srb-game-shifter-knob'
  knob.innerHTML = `
    <svg viewBox="0 0 32 32" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
      <path d="M5 6V26 M16 6V26 M27 6V26 M5 16H27"/>
    </svg>`
  frame.append(...labels.values(), knob)

  let grab: { id: number, mouse: Point, lever: Lever } | undefined
  let engaged: Gear | undefined
  let candidate: Gear | undefined
  let hazardous = false
  let blocked = false

  function moveLever({ x, y }: Point) {
    knob.style.left = `${x}%`
    knob.style.top = `${y}%`
  }

  function render(next: Gear | undefined) {
    const current = options.gear()
    const locked = next !== undefined && next !== current && !options.canEngage(next)
    const danger = !locked && next !== undefined && next !== 0 && next !== current &&
      options.forecastRpm(next) > (options.mechanicalRpm?.() ?? 8000)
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
    if (!grab) return
    const { id } = grab
    grab = undefined
    frame.hidden = true
    frame.classList.remove('is-grabbed')
    moveLever(position(options.gear()))
    render(undefined)
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
    options.clutch(false)
  }

  function preview(held: NonNullable<typeof grab>, event: MouseEvent) {
    const mouse = { x: event.clientX, y: event.clientY }
    const sensitivity = options.sensitivity?.() ?? 1
    const next = moveOnGate(held.lever, (mouse.x - held.mouse.x) * sensitivity, (mouse.y - held.mouse.y) * sensitivity)
    held.mouse = mouse
    if (next === 0) {
      const { x, y, column } = held.lever
      const row = Math.abs(y) <= 4 ? 0 : y / slotDepth
      const lateral = row === 0 && column !== 1 ? 1 + x / columnStep : column
      moveLever({ x: slotX(lateral), y: slotY(row) })
    } else {
      moveLever(position(next))
    }
    render(next)
    return next
  }

  function release(event: MouseEvent) {
    if (event.button !== shiftButton || !grab) return
    const next = preview(grab, event)
    if (next !== options.gear() && !blocked && options.acceptsShift()) options.shift(next)
    clear()
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== shiftButton || event.pointerType === 'touch' || grab || !options.acceptsShift()) return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    const current = options.gear()
    const { column, row } = slot(current)
    const lever = { x: (column - 1) * columnStep, y: row * slotDepth, column, seated: row !== 0 }
    grab = { id: event.pointerId, mouse: { x: event.clientX, y: event.clientY }, lever }
    frame.hidden = false
    frame.classList.add('is-grabbed')
    options.clutch(true)
    moveLever(position(current))
    render(undefined)
  }, { signal })
  canvas.addEventListener('pointermove', event => {
    if (grab?.id !== event.pointerId) return
    if (event.buttons & shiftButtonMask) preview(grab, event)
    // Releasing the shift button while another stays down produces pointermove instead of pointerup.
    else if (event.button === shiftButton && event.buttons) release(event)
    else clear()
  }, { signal })
  canvas.addEventListener('pointerup', event => {
    if (grab?.id === event.pointerId) release(event)
  }, { signal })
  window.addEventListener('mouseup', release, { signal })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, event => {
      if (grab?.id === event.pointerId) clear()
    }, { signal })
  }
  window.addEventListener('blur', clear, { signal })
  window.addEventListener('keydown', event => {
    if (event.code === 'Escape') clear()
  }, { signal })
  document.addEventListener('visibilitychange', clear, { signal })
  signal.addEventListener('abort', clear, { once: true })

  return { clear, refresh: () => { if (grab) render(candidate) } }
}
