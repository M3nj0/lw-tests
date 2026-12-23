import './style.css'
import * as THREE from 'three'
import { environment, picture } from './environment.ts'
import { controls, el } from './interface.ts'
import { Island, type Point } from './map.ts'
import { Flight } from './navigation.ts'
import { catalog, fetchAsset, json, StreamingMap } from './stream.ts'
import { surfaceTextures } from './terrain.ts'
import { prepareTrees } from './vegetation.ts'

const canvas = el<HTMLCanvasElement>('world')
const loader = el('loading')

function fail(error: unknown) {
  console.error(error)
  loader.hidden = false
  loader.classList.remove('done')
  el('load-text').textContent = error instanceof Error && /WebGL/i.test(error.message)
    ? 'No se ha podido iniciar WebGL 2. Activa la aceleración gráfica o prueba con otro navegador.'
    : 'No se ha podido cargar el mapa. Comprueba la conexión y vuelve a intentarlo.'
  el('retry').hidden = false
  el('retry').onclick = () => location.reload()
}

async function start() {
  const mobile = matchMedia('(pointer:coarse)').matches
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .25, 46000)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  function resize() {
    renderer.setPixelRatio(Math.min(mobile ? 1.4 : 1.65, window.devicePixelRatio, Math.sqrt(3200000 / (innerWidth * innerHeight))))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    fail(new Error('Lost WebGL context'))
  })

  el('bar').style.width = '27%'
  const [ring, heights, base, sky, indices] = await Promise.all([
    json<Point[]>('/geo/boundary.json'),
    fetchAsset('/terrain/heights.bin').then(res => res.arrayBuffer()),
    picture('/terrain/painted.webp'), picture('/textures/sky.jpg'), catalog(), surfaceTextures(),
  ])
  el('bar').style.width = '53%'
  const island = new Island(new Int16Array(heights), ring)
  const lighting = environment(scene, island, sky, mobile)
  const map = new StreamingMap(scene, island, base, indices)
  const flight = new Flight(canvas, island, camera)
  const updateHUD = controls(flight, island, map)
  let previous = performance.now()
  let started = false, forceHUD = true
  let nextHud = 0

  el<HTMLImageElement>('chart').addEventListener('load', () => { forceHUD = true })
  map.update(flight.view.x, flight.view.z, flight.view.height)
  prepareTrees()
  el('load-text').textContent = 'Preparando el casco histórico…'
  el('bar').style.width = '76%'

  function render(now: number) {
    const dt = Math.min((now - previous) / 1000, .1)
    previous = now
    flight.update(dt)
    const { x, z, height } = flight.view
    const dirty = map.update(x, z, height)
    if (dirty) {
      forceHUD = true
      canvas.dataset.tiles = String(map.count)
      canvas.dataset.evicted = String(map.evicted)
    }
    if (!started && map.centered) {
      canvas.dataset.ready = 'true'
      started = true
      el('bar').style.width = '100%'
      loader.classList.add('done')
      setTimeout(() => { loader.hidden = true }, 400)
    }
    lighting(camera, height, now / 1000, dirty)
    if (now >= nextHud || forceHUD) {
      updateHUD(forceHUD)
      forceHUD = false
      nextHud = now + 40
    }
    if (started) renderer.render(scene, camera)
    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}
start().catch(fail)
