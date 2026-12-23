import {
  createElement, Map as MapIcon, Gamepad2, Maximize, Minimize, MapPin, X, Search, Eye,
  Mouse, ChevronUp, ChevronDown, Camera, Navigation, Footprints, Globe2, Landmark,
  Waves, Trees, Building2, House, MoveUp, MoveDown, Info, type IconNode,
} from 'lucide'
import { clamp, Island, ORIGIN, SPAN, streetKey } from './map.ts'
import { district, Flight, islandView, stops, streetLevel, type View } from './navigation.ts'
import { json, type StreamingMap } from './stream.ts'

const icons: Record<string, IconNode> = {
  map: MapIcon, gamepad: Gamepad2, maximize: Maximize, pin: MapPin, close: X, search: Search,
  eye: Eye, mouse: Mouse, chevron: ChevronUp, camera: Camera, flight: Navigation, walk: Footprints,
  globe: Globe2, landmark: Landmark, waves: Waves, trees: Trees, buildings: Building2, house: House,
  up: MoveUp, down: MoveDown, info: Info,
}
export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const icon = (name: string) => createElement(icons[name], { 'aria-hidden': 'true' })
const mapPercent = (coord: number) => clamp(100 * (coord - ORIGIN) / SPAN, 1, 99) + '%'
const directions = ['N','NE','E','SE','S','SO','O','NO']
type Address = [string,number,number,number]

function compass() {
  const ticks = el('ticks')
  for (let i = -18; i <= 90; i++) {
    const tick = document.createElement('span')
    const degrees = ((i + 72) * 5) % 360
    if (degrees % 45 === 0) {
      tick.textContent = directions[degrees / 45]
      tick.className = 'cardinal'
    } else if (degrees % 15 === 0) tick.className = 'long'
    tick.style.left = `${i * 17}px`
    ticks.append(tick)
  }
  return (heading: number) => {
    ticks.style.transform = `translateX(${-heading * 3.4}px)`
    el('compass').ariaLabel = `Rumbo ${Math.round(heading)} grados`
  }
}

function minimap(view: View) {
  const canvas = el<HTMLCanvasElement>('mini')
  const ctx = canvas.getContext('2d')!
  const chart = el<HTMLImageElement>('chart')
  if (!chart.complete || !chart.naturalWidth) return
  const side = canvas.width, angle = view.heading * Math.PI / 180
  const scale = side / clamp(430 + view.height * 2.4, 440, 11700)
  ctx.setTransform(1,0,0,1,0,0)
  ctx.fillStyle = '#124057'
  ctx.fillRect(0,0,side,side)
  ctx.translate(side/2,side/2)
  ctx.rotate(-angle)
  ctx.scale(scale,scale)
  ctx.drawImage(chart, ORIGIN - view.x, ORIGIN - view.z, SPAN, SPAN)
  ctx.setTransform(1,0,0,1,0,0)
  const beam = ctx.createRadialGradient(side/2,side/2,5,side/2,side/2,side*.48)
  beam.addColorStop(0,'#ffce7299')
  beam.addColorStop(1,'#ffce7200')
  ctx.fillStyle = beam
  ctx.beginPath()
  ctx.moveTo(side/2,side/2)
  ctx.lineTo(side*.19,0)
  ctx.lineTo(side*.81,0)
  ctx.fill()
  el('north').style.left = `${50 - 45 * Math.sin(angle)}%`
  el('north').style.top = `${50 - 45 * Math.cos(angle)}%`
}

function setupAtlas(flight: Flight, jump: (view: View) => void) {
  const dialog = el<HTMLDialogElement>('atlas'), input = el<HTMLInputElement>('query')
  const chart = el<HTMLImageElement>('chart')
  let streets: Address[] = []
  function result(name: string, symbol: string, view: View) {
    const button = document.createElement('button')
    const label = document.createElement('span')
    label.textContent = name
    button.append(icon(symbol), label, icon('flight'))
    button.onclick = () => jump(view)
    el('places').append(button)
  }
  function search() {
    const q = streetKey(input.value)
    const matches = streets.filter(s => streetKey(s[0]).includes(q))
    el('places').replaceChildren()
    const landmarks = stops.filter(s => streetKey(s.name + ' ' + s.district).includes(q))
    el('list-title').textContent = q ? 'Resultados' : 'Destinos'
    for (const stop of landmarks) result(stop.name, stop.icon, stop)
    if (!q) result('Vista de la isla', 'globe', islandView(innerWidth / innerHeight))
    else for (const [name,x,z,heading] of matches) {
      if (!landmarks.some(l => l.name === name)) result(name, 'pin', {x,z,heading,pitch:-15,height:23})
    }
    if (!el('places').childElementCount) el('places').textContent = 'Sin resultados'
    el('places').scrollTop = 0
  }
  input.addEventListener('input', search)
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') el('places').querySelector('button')?.click()
  })
  chart.addEventListener('click', e => {
    const box = chart.getBoundingClientRect()
    const x = ORIGIN + (e.clientX - box.left) * SPAN / box.width
    const z = ORIGIN + (e.clientY - box.top) * SPAN / box.height
    jump({ x, z, heading: flight.view.heading, pitch: -24, height: 110 })
  })
  for (const stop of stops) {
    const b = document.createElement('button')
    b.style.left = mapPercent(stop.x)
    b.style.top = mapPercent(stop.z)
    b.title = stop.name
    b.ariaLabel = 'Ir a ' + stop.name
    b.append(icon(stop.icon))
    b.onclick = () => jump(stop)
    el('markers').append(b)
  }
  const open = async () => {
    flight.clear()
    const position = el('you')
    position.style.left = mapPercent(flight.view.x)
    position.style.top = mapPercent(flight.view.z)
    position.style.rotate = flight.view.heading + 'deg'
    input.value = ''
    search()
    dialog.showModal()
    if (innerWidth > 700) input.focus()
    if (!streets.length) {
      try {
        streets = await json<Address[]>('/geo/streets.json')
        search()
      } catch {
        input.placeholder = 'Buscador sin conexión'
      }
    }
  }
  el('open-map').onclick = el('radar').onclick = open
  return open
}

function touchControls(flight: Flight) {
  const stick = el('stick')
  function steer(e: PointerEvent) {
    if (!stick.hasPointerCapture(e.pointerId)) return
    const box = stick.getBoundingClientRect()
    const dx = e.clientX - box.left - box.width / 2, dy = e.clientY - box.top - box.height / 2
    const scale = Math.max(box.width * .32, Math.hypot(dx, dy))
    flight.stick.right = dx / scale
    flight.stick.forward = -dy / scale
    stick.firstElementChild!.setAttribute('style', `transform:translate(${dx / scale * 28}px,${dy / scale * 28}px)`)
  }
  stick.onpointerdown = e => { stick.setPointerCapture(e.pointerId); steer(e) }
  stick.onpointermove = steer
  stick.onlostpointercapture = () => {
    flight.stick.right = flight.stick.forward = 0
    stick.firstElementChild!.removeAttribute('style')
  }
  document.querySelectorAll<HTMLElement>('[data-move]').forEach(button => {
    button.onpointerdown = e => {
      button.setPointerCapture(e.pointerId)
      flight.press(button.dataset.move!)
    }
    button.onlostpointercapture = () => flight.release(button.dataset.move!)
  })
}

export function controls(flight: Flight, island: Island, stream: StreamingMap) {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node => node.replaceWith(icon(node.dataset.icon!)))
  const turn = compass()
  const views = el('views'), mode = el('mode')
  const guide = el<HTMLDialogElement>('guide')
  const active = () => document.querySelector<HTMLDialogElement>('dialog[open]')
  function showViews(show: boolean) {
    views.hidden = !show
    mode.ariaExpanded = String(show)
    mode.lastElementChild!.replaceWith(createElement(show ? ChevronDown : ChevronUp))
  }
  function jump(view: View) {
    active()?.close()
    showViews(false)
    flight.jump(view)
  }
  const openMap = setupAtlas(flight, jump)
  const openHelp = () => { flight.clear(); guide.showModal() }
  function hide() {
    active()?.close()
    el('hud').hidden = !el('hud').hidden
    el('restore').hidden = !el('hud').hidden
  }
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { el('screen').hidden = true }
  }
  document.addEventListener('fullscreenchange', () => {
    el('screen').replaceChildren(createElement(document.fullscreenElement ? Minimize : Maximize))
  })
  el('screen').hidden = !document.fullscreenEnabled
  el('screen').onclick = fullscreen
  el('hide-hud').onclick = el('restore').onclick = hide
  el('help').onclick = el('hints').onclick = openHelp
  el('sources').onclick = () => { flight.clear(); el<HTMLDialogElement>('credits').showModal() }
  el('retry').onclick = () => location.reload()
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelector('button.close')!.addEventListener('click', () => dialog.close())
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })
  })
  mode.onclick = () => showViews(Boolean(views.hidden))
  document.addEventListener('pointerdown', e => {
    if (!(e.target as Element).closest('.flight') && !views.hidden) showViews(false)
  })
  function changeView(next: string) {
    const v = flight.view
    if (next === 'island') {
      jump(islandView(innerWidth / innerHeight))
    } else if (v.height > 2100) jump(next === 'walk' ? streetLevel : stops[0])
    else if (next === 'walk' && Math.hypot(v.x-stops[0].x, v.z-stops[0].z) < 10) jump(streetLevel)
    else jump({ ...v, height: next === 'walk' ? 1.75 : 72, pitch: next === 'walk' ? 0 : -18 })
  }
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(button => button.onclick = () => changeView(button.dataset.view!))
  touchControls(flight)
  window.addEventListener('keydown', e => {
    flight.fast = e.shiftKey
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
    const code = e.code
    if (active()) {
      if (e.target instanceof HTMLInputElement) return
      if ((code === 'KeyM' && active()?.id === 'atlas') || code === 'KeyH') active()?.close()
      return
    }
    if (code === 'Escape') {
      showViews(false)
      if (el('hud').hidden) hide()
    } else if (code === 'KeyM') {
      e.preventDefault()
      openMap()
    }
    else if (code === 'KeyH') openHelp()
    else if (code === 'KeyF') fullscreen()
    else if (code === 'KeyV') changeView(flight.view.height <= 2 || flight.view.height > 2100 ? 'air' : 'walk')
    else if (code === 'KeyR') jump(stops[0])
    else if (code === 'KeyC') hide()
    else if (code === 'Space' && e.target instanceof HTMLButtonElement) return
    else {
      flight.press(code)
      if (code.startsWith('Arrow') || code === 'Space') e.preventDefault()
    }
  })
  let lastView = '', lastPosition = '', lastProblems = 0
  return (force: boolean) => {
    const v = flight.view
    const {x,z,height,heading} = v
    const position = [x,z,height,heading].map(n => n.toFixed(1)).join(',')
    if (!force && position === lastPosition && lastProblems === stream.problems) return
    lastProblems = stream.problems
    lastPosition = position
    el('world').dataset.position = position
    turn(heading)
    minimap(v)
    const area = district(island, v)
    el('address').hidden = !area
    el('district').textContent = area
    const landmark = Math.hypot(x-stops[0].x, z-stops[0].z) < 65 ? stops[0].name : ''
    el('street').textContent = area ? stream.street(x,z) || landmark : ''
    const view = height > 2100 ? 'globe' : height <= 2 ? 'walk' : 'flight'
    if (view !== lastView) {
      el('mode-icon').replaceChildren(icon(view))
      el('mode-name').textContent = view === 'globe' ? 'Vista de la isla' : view === 'walk' ? 'A pie' : 'Vuelo libre'
      el('drag-hint').textContent = view === 'walk' ? 'Mirar' : 'Arrastrar'
      lastView = view
    }
    el('altitude').textContent = height > 1000 ? (height/1000).toFixed(1).replace('.',',') + ' km' : Math.round(height) + ' m'
    el('status').hidden = !stream.problems
    el('status').textContent = stream.problems ? 'Reintentando cargar la zona…' : ''
  }
}
