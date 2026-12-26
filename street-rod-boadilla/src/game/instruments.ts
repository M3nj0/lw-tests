import { carPhysics, type CarModel } from './car-physics.ts'
import type { Gear } from './course.ts'

const sweep = 264
const tachMaximum = 10000

export function dialAngle(value: number, maximum: number) {
  return sweep * (Math.max(0, Math.min(1, value / maximum)) - .5)
}

function dial(name: string, units: string, maximum: number, step: number, divisor: number, redline = Infinity) {
  const face = document.createElement('div')
  face.className = 'srb-game-dial'
  face.setAttribute('role', 'meter')
  face.setAttribute('aria-label', name)
  face.setAttribute('aria-valuemin', '0')
  face.setAttribute('aria-valuemax', String(maximum))

  for (let value = 0; value <= maximum; value += step) {
    const tick = document.createElement('span')
    tick.className = 'srb-game-dial-tick'
    const angle = dialAngle(value, maximum)
    tick.style.rotate = `${angle}deg`
    tick.classList.toggle('srb-game-dial-redline', value >= redline)
    if (value % (step * 4) === 0) {
      tick.classList.add('srb-game-dial-major')
      const label = document.createElement('span')
      label.className = 'srb-game-dial-number'
      const radians = angle * Math.PI / 180
      const radius = divisor === 1 ? 31 : 37
      label.style.left = `${50 + radius * Math.sin(radians)}%`
      label.style.top = `${50 - radius * Math.cos(radians)}%`
      label.textContent = String(value / divisor)
      face.append(label)
    }
    face.append(tick)
  }

  const unitLabel = document.createElement('span')
  unitLabel.className = 'srb-game-dial-units'
  unitLabel.textContent = units
  const needle = document.createElement('span')
  needle.className = 'srb-game-dial-needle'
  face.append(unitLabel, needle)

  let reading: number | undefined
  let position = 0
  return {
    face,
    needle,
    set(value: number, blend: number) {
      const bounded = Math.max(0, Math.min(maximum, value))
      position += (bounded - position) * blend
      needle.style.rotate = `${dialAngle(position, maximum)}deg`
      const rounded = Math.round(bounded)
      if (rounded === reading) return
      reading = rounded
      face.setAttribute('aria-valuenow', String(reading))
      face.setAttribute('aria-valuetext', `${reading} ${divisor === 1 ? units : 'RPM'}`)
    },
  }
}

type EngineState = { gear: Gear; damage: number; limiter: boolean; failed: boolean; time: number }

export function drivingInstruments(host: HTMLElement, model: CarModel = 'hatch') {
  const { maxRpm, mechanicalRpm, shiftLampRpm } = carPhysics[model]
  const speedometer = dial('Speed', 'km/h', model === 'torino' ? 320 : 240, 10, 1)
  const tachometer = dial('Engine speed', 'RPM ×1000', tachMaximum, 250, 1000, maxRpm)
  const tach = tachometer.face
  tach.classList.add('srb-game-tach')
  tach.style.setProperty('--redline', `${dialAngle(maxRpm, tachMaximum)}deg`)
  tach.style.setProperty('--scale-end', `${dialAngle(tachMaximum, tachMaximum)}deg`)
  const lamp = document.createElement('span')
  lamp.className = 'srb-game-shift-light'
  const warning = document.createElement('span')
  warning.className = 'srb-game-engine-warning'
  warning.innerHTML = `
    <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round">
      <path class="stress" d="M16 2L30 26H2Z M16 10V18 M16 20V23"/>
      <path class="failure" d="M2 9V21 M2 15H6V10H10L12 7H21L24 11V14H27L30 11V22L27 19H24V22H13L10 19H6V15
        M12 3H21 M16 3V7 M5 1L27 27"/>
    </svg>`
  tach.insertBefore(lamp, tachometer.needle)
  tach.append(warning)

  // Keep the live region outside the meter, whose children are presentational.
  const status = document.createElement('span')
  status.className = 'srb-game-engine-status'
  status.setAttribute('role', 'status')
  host.append(speedometer.face, tach, status)
  let previous: number | undefined
  let warningUntil = 0
  return (kilometresPerHour: number, rpm: number, { gear, damage, limiter, failed, time }: EngineState) => {
    const reset = previous === undefined || time < previous
    const blend = reset ? 1 : 1 - Math.exp(-(time - previous!) / .03)
    previous = time
    speedometer.set(kilometresPerHour, blend)
    tachometer.set(rpm, blend)
    tach.style.setProperty('--damage', `${damage * 68}deg`)
    lamp.classList.toggle('is-lit', !failed && gear > 0 && gear < 5 && rpm >= shiftLampRpm)
    if (reset) warningUntil = 0
    if (rpm > mechanicalRpm) warningUntil = time + .65
    else if (limiter) warningUntil = Math.max(warningUntil, time + .25)
    const message = failed ? 'Engine failure' : time < warningUntil ? 'Engine over-rev' : ''
    if (status.textContent === message && !reset) return
    warning.hidden = !message
    warning.classList.toggle('is-failed', failed)
    status.textContent = message
    tach.setAttribute('aria-label', message ? `Engine speed, ${message}` : 'Engine speed')
  }
}
