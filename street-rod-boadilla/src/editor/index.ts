import './viewport.css'
import * as THREE from 'three'
import { createAddressSearch } from './address-search.ts'
import type { StreetDestination } from './address-search.ts'
import { loadMap } from './map.ts'
import { createEditorMenu } from './menu.ts'
import { Navigation } from './navigation.ts'
import { createStreetSelection } from './street-selection.ts'
import { mapBounds } from './terrain.ts'
import { createTrackSelector } from './track-view.ts'

export function mountEditor(host: HTMLElement) {
  const lifecycle = new AbortController()
  const { signal } = lifecycle
  const canvas = document.createElement('canvas')
  canvas.className = 'editor-viewport'
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', 'Boadilla game creation viewport')
  const reticle = document.createElement('span')
  reticle.className = 'editor-reticle'
  reticle.hidden = true
  reticle.setAttribute('aria-hidden', 'true')
  host.replaceChildren(canvas, reticle)

  let renderer: THREE.WebGLRenderer | undefined
  let map: Awaited<ReturnType<typeof loadMap>> | undefined
  let editorMenu: HTMLElement | undefined
  let frame = 0

  function report(error: unknown) {
    if (signal.aborted) return
    console.error(error)
    const message = document.createElement('p')
    message.className = 'editor-error'
    message.setAttribute('role', 'alert')
    message.textContent = 'The map could not be displayed. Reload the page to try again.'
    host.replaceChildren(message)
  }

  function dispose() {
    if (signal.aborted) return
    lifecycle.abort()
    cancelAnimationFrame(frame)
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    map?.dispose()
    renderer?.dispose()
    canvas.remove()
    reticle.remove()
    editorMenu?.remove()
  }

  async function start() {
    const view = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer = view
    view.shadowMap.enabled = true
    view.shadowMap.type = THREE.PCFShadowMap
    const camera = new THREE.PerspectiveCamera(60, 1, .2, 42000)

    function resize() {
      const width = Math.max(1, canvas.clientWidth)
      const height = Math.max(1, canvas.clientHeight)
      view.setPixelRatio(Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3200000 / (width * height))))
      view.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    resize()
    window.addEventListener('resize', resize, { signal })
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      report(new Error('WebGL context lost'))
      dispose()
    }, { signal })

    const world = await loadMap(signal, view.capabilities.getMaxAnisotropy(), view.capabilities.maxTextureSize)
    map = world
    const x = 969
    const z = -240
    const navigation = new Navigation({
      x, z, y: world.ground(x, z) + 57,
      yaw: THREE.MathUtils.degToRad(67), pitch: THREE.MathUtils.degToRad(-16),
    }, true, world.ground, mapBounds)

    const locked = () => document.pointerLockElement === canvas
    const clearInput = () => navigation.clear()
    let pointerCaptured = false
    let locationRequest = 0
    const menu = createEditorMenu(level => navigation.setSpeedLevel(level), signal)
    const selection = createStreetSelection(world.roads, world.highlight, signal)
    const search = createAddressSearch(() => world.readJson<StreetDestination[]>('geo/streets.json'), ([, x, z, bearing]) => {
      navigation.goTo(x, z, bearing)
      refreshMenu()
      canvas.focus()
    }, signal)
    menu.element.append(createTrackSelector(world, signal), selection.element, search)
    const menuOpen = () => !menu.element.hidden
    editorMenu = menu.element
    host.append(menu.element)
    const raycaster = new THREE.Raycaster()
    const center = new THREE.Vector2()

    function capturePointer() {
      if (!locked()) Promise.resolve(canvas.requestPointerLock()).catch(() => canvas.focus())
    }

    function openMenu() {
      clearInput()
      pointerCaptured = false
      reticle.hidden = true
      if (locked()) document.exitPointerLock()
      if (menuOpen()) return
      refreshMenu()
    }

    function refreshMenu() {
      menu.open(navigation.position)
      const { x, z } = navigation.position
      const request = ++locationRequest
      world.locate(x, z).then(details => {
        if (!signal.aborted && menuOpen() && request === locationRequest) menu.showLocation(details)
      }).catch(error => {
        if (!signal.aborted) console.warn('Could not load location details', error)
      })
    }

    function closeMenu() {
      menu.element.hidden = true
      canvas.focus()
    }

    canvas.addEventListener('click', event => {
      if (event.button !== 0) return
      if (!locked()) {
        if (menuOpen()) closeMenu()
        capturePointer()
        return
      }
      if (menuOpen() || !menu.selectionEnabled()) return
      raycaster.setFromCamera(center, camera)
      const point = world.terrainAt(raycaster)
      if (point) selection.select(point.x, point.z)
    }, { signal })
    canvas.addEventListener('wheel', event => {
      if (menuOpen() || !event.deltaY) return
      event.preventDefault()
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1
      const delta = THREE.MathUtils.clamp(event.deltaY * units, -300, 300)
      navigation.dolly(-delta * .075)
    }, { signal, passive: false })
    document.addEventListener('pointerlockchange', () => {
      if (locked()) {
        if (menuOpen()) document.exitPointerLock()
        else {
          pointerCaptured = true
          reticle.hidden = !menu.selectionEnabled()
        }
      } else if (pointerCaptured) {
        openMenu()
      }
    }, { signal })
    window.addEventListener('blur', clearInput, { signal })
    document.addEventListener('visibilitychange', clearInput, { signal })
    document.addEventListener('mousemove', event => {
      if (locked() && !menuOpen()) navigation.look(event.movementX, event.movementY)
    }, { signal })
    window.addEventListener('keydown', event => {
      if (event.code === 'Escape') {
        event.preventDefault()
        if (event.repeat) return
        if (menuOpen()) closeMenu()
        else openMenu()
      } else if (!menuOpen() && locked() && navigation.press(event.code, event.timeStamp)) {
        event.preventDefault()
      }
    }, { signal })
    window.addEventListener('keyup', event => navigation.release(event.code), { signal })

    let previous = performance.now()
    function render(now: number) {
      if (!menuOpen()) navigation.update(Math.max(0, Math.min(.05, (now - previous) / 1000)))
      previous = now
      const { x, y, z, pitch, yaw } = navigation.position
      camera.position.set(x, y, z)
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
      world.update(x, y, z)
      view.render(world.scene, camera)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
  }

  start().catch(error => {
    report(error)
    dispose()
  })
  return dispose
}
