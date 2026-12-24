import './client.css'
import * as THREE from 'three'
import type { CorridorSurvey } from '../editor/corridor-profile.ts'
import { loadMap } from '../editor/map.ts'
import { createTrack, type TrackPoint } from '../track.ts'
import { drivingControls } from './controls.ts'
import { angleBetween, chaseCamera, introOrbit } from './chase.ts'
import { drivingClock, tickSeconds } from './clock.ts'
import { blowEngine, canShift, createCourse, createDrive, lockedRpm, requestShift, sampleCar, stepDrive, visibleClock,
  type DriveInput, type Gear, type Mode } from './course.ts'
import { createDebris } from './debris.ts'
import { createExhaust } from './exhaust.ts'
import { createFailureEffects } from './failure-effects.ts'
import { createFireballs } from './fireball.ts'
import { createFlash } from './flash.ts'
import { createGroundDecals } from './ground-decals.ts'
import { createProps } from './props.ts'
import { endingMask } from './failure.ts'
import { createDrivingGround } from './ground.ts'
import { drivingInstruments } from './instruments.ts'
import type { MapAssets } from './map-assets.ts'
import { createFireTrail, createOilTrail } from './ground-ribbon.ts'
import { createParticles } from './particles.ts'
import { raceMusic } from './race-music.ts'
import { shiftIndicator } from './shift-indicator.ts'
import { createSkidMarks } from './skid-marks.ts'
import { drivingSound } from './sound.ts'
import { capturePose, createDrivingCar, pullOut } from './vehicle.ts'

const pulloutSeconds = 2.5
const returnSeconds = .28
const orbitRadius = 5.5
const orbitHeight = 1.65
const chaseRadius = 6.15
const chaseHeight = 2.6
const driveCueSeconds = 7
const raceMusicUrl = new URL('./magical-sound-shower-cover.mp3', import.meta.url).href

type Phase = 'orbit' | 'menu' | 'track' | 'pullout' | 'driving' | 'finish' | 'returning'
type Catalogue = { active: string; tracks: { id: string; name: string }[] }

function formatTime(seconds: number) {
  const total = Math.floor(seconds * 1000)
  const minutes = Math.floor(total / 60000)
  const remainder = String(Math.floor(total / 1000) % 60).padStart(2, '0')
  const millis = String(total % 1000).padStart(3, '0')
  return `${minutes}:${remainder}.${millis}`
}

export async function mountGame(host: HTMLElement, assets: MapAssets, signal: AbortSignal): Promise<() => void> {
  signal.throwIfAborted()
  const lifecycle = new AbortController()
  const root = document.createElement('section')
  root.className = 'srb-game'
  root.innerHTML = `
    <canvas class="srb-game-canvas" tabindex="0" aria-label="Driving view"></canvas>
    <div class="srb-game-panel srb-game-modes" role="group" aria-label="Game mode" hidden>
      <button type="button" data-mode="practice" lang="es">Calentar</button>
      <button type="button" data-mode="race" lang="es">Competir</button>
    </div>
    <section class="srb-game-panel srb-game-options" aria-label="Options" hidden>
      <nav class="srb-game-option-tabs" aria-label="Option sections">
        <button type="button" data-section="sound" aria-pressed="true">Sound</button>
        <button type="button" data-section="gameplay" aria-pressed="false">Gameplay</button>
      </nav>
      <div class="srb-game-option-content" data-panel="sound">
        <h1>Sound</h1>
        <label class="srb-game-volume">General <input type="range" min="0" max="100" value="100" data-volume="master"><output>100%</output></label>
        <label class="srb-game-volume">Music <input type="range" min="0" max="100" value="100" data-volume="music"><output>100%</output></label>
        <label class="srb-game-volume">Sound effects <input type="range" min="0" max="100" value="100" data-volume="effects"><output>100%</output></label>
      </div>
      <div class="srb-game-option-content" data-panel="gameplay" hidden>
        <h1>Gameplay</h1>
        <label class="srb-game-sensitivity">Gearbox sensitivity
          <input type="range" min="50" max="200" step="5" value="100" data-sensitivity>
          <output>100%</output>
        </label>
      </div>
      <button type="button" class="srb-game-options-back">Back</button>
    </section>
    <div class="srb-game-panel srb-game-tracks" hidden>
      <button type="button" class="srb-game-track">
        <strong></strong><span>Nacedero to the Palace · 2.301–2.331 km · Two routes at Mártires</span>
      </button>
    </div>
    <div class="srb-game-hud" hidden>
      <div class="srb-game-dials"></div>
    </div>
    <p class="srb-game-cue" hidden>WASD / arrows · Space to drift · Hold left mouse to shift</p>
    <div class="srb-game-panel srb-game-finish" hidden>
      <h1>Finish</h1><p class="srb-game-result"></p><button type="button">Menu</button>
    </div>
    <div class="srb-game-fade" aria-hidden="true"></div>`
  host.append(root)

  let renderer: THREE.WebGLRenderer | undefined
  let world: Awaited<ReturnType<typeof loadMap>> | undefined
  let vehicle: ReturnType<typeof createDrivingCar> | undefined
  let frame = 0
  let disposed = false
  const abort = () => dispose(signal.reason)

  function dispose(reason?: unknown) {
    if (disposed) return
    disposed = true
    lifecycle.abort(reason)
    signal.removeEventListener('abort', abort)
    cancelAnimationFrame(frame)
    vehicle?.dispose()
    world?.dispose()
    renderer?.dispose()
    root.remove()
  }

  signal.addEventListener('abort', abort, { once: true })
  try {
    const canvas = root.querySelector('canvas')!
    const modes = root.querySelector<HTMLDivElement>('.srb-game-modes')!
    const options = root.querySelector<HTMLElement>('.srb-game-options')!
    const tracks = root.querySelector<HTMLDivElement>('.srb-game-tracks')!
    const trackButton = tracks.querySelector('button')!
    const hud = root.querySelector<HTMLDivElement>('.srb-game-hud')!
    const updateInstruments = drivingInstruments(hud.querySelector('.srb-game-dials')!)
    const cue = root.querySelector<HTMLParagraphElement>('.srb-game-cue')!
    const finish = root.querySelector<HTMLDivElement>('.srb-game-finish')!
    const finishTime = finish.querySelector('.srb-game-result')!
    const menuButton = finish.querySelector('button')!
    const fade = root.querySelector<HTMLDivElement>('.srb-game-fade')!
    const { signal: active } = lifecycle
    const sound = drivingSound(active)
    const music = raceMusic(raceMusicUrl, active)
    const volumes = { master: 1, music: 1, effects: 1 }
    let shiftSensitivity = 1
    function updateVolumes() {
      sound.setVolume(volumes.master * volumes.effects)
      music.setVolume(volumes.master * volumes.music)
    }
    let optionsReturnToLab = false
    function showOptions(section = 'sound', fromLab = false) {
      optionsReturnToLab = fromLab
      modes.hidden = true
      options.hidden = false
      for (const tab of options.querySelectorAll<HTMLButtonElement>('[data-section]')) {
        const selected = tab.dataset.section === section
        tab.setAttribute('aria-pressed', String(selected))
        options.querySelector<HTMLElement>(`[data-panel="${tab.dataset.section}"]`)!.hidden = !selected
      }
      options.querySelector<HTMLButtonElement>(`[data-section="${section}"]`)?.focus({ preventScroll: true })
    }
    options.querySelector<HTMLButtonElement>('.srb-game-options-back')!.addEventListener('click', () => {
      if (optionsReturnToLab) {
        options.hidden = true
        canvas.focus({ preventScroll: true })
      } else showModes(true)
    }, { signal: active })
    for (const tab of options.querySelectorAll<HTMLButtonElement>('[data-section]')) {
      tab.addEventListener('click', () => showOptions(tab.dataset.section, optionsReturnToLab), { signal: active })
    }
    for (const slider of options.querySelectorAll<HTMLInputElement>('[data-volume]')) {
      slider.addEventListener('input', () => {
        const key = slider.dataset.volume as keyof typeof volumes
        volumes[key] = Number(slider.value) / 100
        slider.nextElementSibling!.textContent = `${slider.value}%`
        updateVolumes()
      }, { signal: active })
    }
    const sensitivitySlider = options.querySelector<HTMLInputElement>('[data-sensitivity]')!
    const sensitivityOutput = sensitivitySlider.nextElementSibling!
    sensitivitySlider.addEventListener('input', () => {
      shiftSensitivity = Number(sensitivitySlider.value) / 100
      sensitivityOutput.textContent = `${sensitivitySlider.value}%`
    }, { signal: active })
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const view = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer = view
    view.shadowMap.enabled = true
    view.shadowMap.type = THREE.PCFShadowMap
    const camera = new THREE.PerspectiveCamera(60, 1, .2, 42000)

    let resolution = 1, samplingTime = 0, frames = 0
    function resize() {
      const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight)
      view.setPixelRatio(resolution * Math.min(window.devicePixelRatio, 1.65, Math.sqrt(3200000 / (width * height))))
      view.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    function trackCadence(seconds: number) {
      samplingTime += seconds
      frames++
      if (samplingTime < 1.5) return
      const fps = frames / samplingTime
      samplingTime = frames = 0
      const next = THREE.MathUtils.clamp(resolution + (fps < 24 ? -.1 : fps > 50 ? .05 : 0), .55, 1)
      if (resolution === next) return
      resolution = next
      resize()
    }
    resize()
    const size = new ResizeObserver(resize)
    size.observe(root)
    active.addEventListener('abort', () => size.disconnect(), { once: true })
    let ready = false
    let contextLost = false
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      contextLost = true
      if (!ready) dispose(new Error('WebGL context lost while preparing the scene.'))
    }, { signal: active })
    canvas.addEventListener('webglcontextrestored', () => { contextLost = false }, { signal: active })

    const map = await loadMap(active, view.capabilities.getMaxAnisotropy(), view.capabilities.maxTextureSize, { assets })
    if (active.aborted) {
      map.dispose()
      active.throwIfAborted()
    }
    world = map
    const [catalogue, survey, tiles] = await Promise.all([
      map.readJson<Catalogue>('tracks/index.json'),
      map.readJson<CorridorSurvey>('map-details/corridors/nacedero.json'),
      map.readJson<{ terrain: string[] }>('map-details/index.json'),
    ])
    active.throwIfAborted()
    const entry = catalogue.tracks.find(track => track.id === catalogue.active)
    if (!entry || entry.id !== 'track-1-v1-draft') throw new Error('Track 1 is unavailable.')
    const track = createTrack(await map.readJson<unknown>(`tracks/${entry.id}.json`))
    active.throwIfAborted()
    const course = createCourse(track)
    trackButton.querySelector('strong')!.textContent = entry.name

    const parked = map.rallyCar
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(parked.quaternion)
    const initialAngle = Math.atan2(nose.z, nose.x) + 1.03
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1.3)
    const surface = createDrivingGround(map.ground, tiles.terrain, survey.bridge, (x, z) => {
      const ground = map.ground(x, z)
      ray.ray.origin.set(x, ground + .5, z)
      return map.terrainAt(ray)?.y ?? ground
    })
    const car = createDrivingCar(surface, surface)
    const chase = chaseCamera(camera, surface)
    const intro = introOrbit()
    vehicle = car
    car.group.visible = false
    map.scene.add(car.group)
    const marks = createSkidMarks()
    map.scene.add(marks.mesh)
    active.addEventListener('abort', marks.dispose, { once: true })
    const particles = createParticles()
    map.scene.add(particles.mesh)
    active.addEventListener('abort', particles.dispose, { once: true })
    const debris = createDebris(surface)
    map.scene.add(debris.mesh)
    active.addEventListener('abort', debris.dispose, { once: true })
    const oil = createOilTrail()
    map.scene.add(oil.mesh)
    active.addEventListener('abort', oil.dispose, { once: true })
    const fire = createFireTrail()
    map.scene.add(fire.mesh)
    active.addEventListener('abort', fire.dispose, { once: true })
    const exhaust = createExhaust(particles, { pop: strength => sound.pop(strength) })
    const fireballs = createFireballs(), decals = createGroundDecals(surface), flash = createFlash()
    map.scene.add(fireballs.group, decals.mesh, flash.mesh)
    for (const { dispose } of [fireballs, decals, flash]) active.addEventListener('abort', dispose, { once: true })
    const effects = createFailureEffects({
      particles, debris, props: createProps(surface), oil, fire, fireballs, decals, flash, scene: map.scene,
      ground: surface, sound, car, camera: chase,
    })
    const outlets = [new THREE.Vector3(), new THREE.Vector3()]
    const backward = new THREE.Vector3()

    let phase: Phase = 'orbit'
    let lastHeading = 0
    let mode: Mode = 'practice'
    let drive = createDrive(course, surface)
    let lastPose = capturePose(drive)
    let selectedGear = drive.gear
    let clutchHeld = false
    let previous: number | undefined
    const simulation = drivingClock()
    let timer = 0
    let introTimer: number | undefined
    let paused = false
    let blurred = false
    let orbitTime = 0
    let pulloutTime = 0
    let fadeTime = 0
    let travelled = 0
    let cameraAngle = initialAngle
    let pulloutAngle = initialAngle
    let pulloutTurn = 0
    let selectedMode: HTMLButtonElement | undefined
    let departure: ReturnType<typeof pullOut> | undefined

    function menuRadius() {
      return orbitRadius * Math.max(1, .7 / camera.aspect)
    }

    function cameraPose(position: THREE.Vector3, angle: number, radius: number, elevation: number, ahead: number, forward: TrackPoint, seconds: number) {
      const x = position.x + Math.cos(angle) * radius
      const z = position.z + Math.sin(angle) * radius
      const floor = surface(x, z) + .85
      const y = Math.max(floor, position.y + elevation)
      const cameraY = seconds > 0 ? Math.max(floor, THREE.MathUtils.damp(camera.position.y, y, 11, seconds)) : y
      camera.position.set(x, cameraY, z)
      camera.lookAt(position.x + forward[0] * ahead, position.y + .87, position.z + forward[1] * ahead)
    }

    function orbit() {
      cameraAngle = initialAngle + (phase === 'orbit' ? intro.angle : orbitTime * .17)
      cameraPose(parked.position, cameraAngle, menuRadius(), orbitHeight, 0, [0, 0], 0)
    }

    canvas.addEventListener('click', () => {
      if (phase !== 'orbit' || introTimer !== undefined) return
      introTimer = window.setTimeout(() => {
        intro.finish()
        orbit()
        showModes()
      }, intro.fastForward() * 1000)
    }, { signal: active })
    active.addEventListener('abort', () => clearTimeout(introTimer), { once: true })

    function showModes(focus = false) {
      clearTimeout(introTimer)
      introTimer = undefined
      phase = 'menu'
      tracks.hidden = true
      options.hidden = true
      modes.hidden = false
      if (focus) (selectedMode ?? modes.querySelector('button'))?.focus({ preventScroll: true })
    }

    function returnToMenu() {
      phase = 'returning'
      stopDriving()
      music.stop()
      controls.clear()
      hud.hidden = cue.hidden = finish.hidden = true
      fade.classList.add('srb-game-dark')
      fadeTime = 0
    }

    function driving() {
      return !paused && phase === 'driving' && drive.finishedAt === undefined
    }

    function acceptsKeys() {
      return (!paused && phase === 'pullout') || driving()
    }

    function queueInput(input: DriveInput) {
      if (driving()) simulation.queue(performance.now(), { ...input, clutch: clutchHeld })
    }

    const controls = drivingControls(canvas, active, {
      acceptsKeys,
      inputChanged: queueInput,
      escape: () => {
        if (!options.hidden) {
          if (optionsReturnToLab) {
            options.hidden = true
            canvas.focus({ preventScroll: true })
          } else showModes(true)
        }
        else if (phase === 'track') showModes(true)
        else if (phase === 'pullout' || phase === 'driving' || phase === 'finish') returnToMenu()
      },
    })
    const shifter = shiftIndicator(root, active, {
      canvas,
      acceptsShift: driving,
      canEngage: gear => canShift(drive, gear),
      sensitivity: () => shiftSensitivity,
      gear: () => selectedGear,
      clutch: held => {
        clutchHeld = held
        queueInput(controls.read())
      },
      shift: next => {
        // The selector can reopen before the previous release reaches its physics tick.
        selectedGear = next
        simulation.queue(performance.now(), next)
      },
      forecastRpm: gear => lockedRpm(drive.forwardSpeed, gear),
    })
    for (const button of modes.querySelectorAll<HTMLButtonElement>('button[data-mode]')) {
      button.addEventListener('click', () => {
        if (phase !== 'menu') return
        mode = button.dataset.mode === 'race' ? 'race' : 'practice'
        selectedMode = button
        phase = 'track'
        modes.hidden = true
        tracks.hidden = false
        music.prepare()
        trackButton.focus({ preventScroll: true })
      }, { signal: active })
    }
    trackButton.addEventListener('click', event => {
      if (phase !== 'track') return
      controls.clear()
      drive = createDrive(course, surface, crypto.getRandomValues(new Uint32Array(1))[0])
      exhaust.reset()
      effects.reset()
      selectedGear = drive.gear
      lastPose = capturePose(drive)
      const staging = sampleCar(drive)
      departure = pullOut(parked, staging)
      pulloutTime = travelled = 0
      pulloutAngle = cameraAngle
      pulloutTurn = angleBetween(cameraAngle, Math.atan2(-staging.forward[1], -staging.forward[0]))
      tracks.hidden = true
      phase = 'pullout'
      playSounds(event.isTrusted)
      car.takeOver(parked)
      parked.visible = false
      car.group.visible = true
      canvas.focus({ preventScroll: true })
    }, { signal: active })
    menuButton.addEventListener('click', returnToMenu, { signal: active })
    function playSounds(trusted = false) {
      music.play(sound.play(drive, trusted))
    }
    function retryAudio(event: Event) {
      if (event.isTrusted && acceptsKeys()) playSounds(true)
    }
    window.addEventListener('keydown', retryAudio, { signal: active })
    root.addEventListener('pointerdown', retryAudio, { signal: active })

    function stopDriving() {
      clearTimeout(timer)
      shifter.clear()
      sound.pause()
    }

    function pause() {
      previous = undefined
      paused = true
      selectedGear = drive.gear
      stopDriving()
      music.pause()
      controls.clear()
    }
    document.addEventListener('visibilitychange', pause, { signal: active })
    window.addEventListener('blur', () => { blurred = true; pause() }, { signal: active })
    window.addEventListener('focus', () => { blurred = false }, { signal: active })
    canvas.addEventListener('webglcontextlost', pause, { signal: active })
    active.addEventListener('abort', () => clearTimeout(timer), { once: true })

    function tick(input: DriveInput, gear?: Gear) {
      if (drive.finishedAt !== undefined) return
      lastPose = capturePose(drive)
      if (gear !== undefined) {
        requestShift(drive, gear)
        if (gear === selectedGear) selectedGear = drive.gear
      }
      stepDrive(course, drive, input, tickSeconds)
      exhaust.observe(drive, tickSeconds)
      effects.observe(drive)
      marks.update(drive)
      sound.update(drive)
    }

    function pump() {
      clearTimeout(timer)
      if (!driving()) return
      if (simulation.pump(performance.now(), tick) === 'paused') return pause()
      if (drive.finishedAt !== undefined) {
        stopDriving()
        music.stop()
      }
      else timer = window.setTimeout(pump, simulation.behind ? 0 : 10)
    }

    function startDriving() {
      simulation.start(performance.now(), controls.read())
      pump()
    }

    function driveHud() {
      updateInstruments(drive.speed * 3.6, drive.rpm, {
        gear: drive.gear, damage: drive.damage, time: drive.activeTime,
        limiter: drive.limiterCut || drive.limiterExposure > 0, failed: drive.engineFailed,
      })
      shifter.refresh()
      cue.hidden = drive.activeTime >= driveCueSeconds
    }

    function emitExhaust(vx: number, vz: number, seconds: number) {
      outlets.forEach((outlet, i) => car.tailpipe(i, outlet, backward))
      exhaust.emit(outlets, backward, vx, vz, seconds, reducedMotion.matches)
    }

    function lightParticles() {
      const { children } = map.scene
      const sun = children.find(child => child instanceof THREE.DirectionalLight)
      const sky = children.find(child => child instanceof THREE.HemisphereLight)
      if (!sun || !sky) return
      particles.setLighting(sun.position.clone().sub(sun.target.position),
        sun.color.clone().multiplyScalar(sun.intensity), sky.color.clone().multiplyScalar(sky.intensity))
    }

    function update(seconds: number, visibleSeconds: number) {
      if (phase === 'pullout' || phase === 'driving' || phase === 'finish') particles.advance(seconds)
      if (phase === 'finish') {
        effects.render(drive, seconds, reducedMotion.matches)
        // The camera stays where it was, but a move or a shake in progress runs out.
        chase.follow(car.group.position, lastHeading, 0, 0, 0, reducedMotion.matches, seconds)
      }
      if (phase === 'returning') {
        fadeTime += visibleSeconds
        if (fadeTime >= returnSeconds) {
          marks.clear()
          particles.clear()
          exhaust.reset()
          effects.reset()
          car.group.visible = false
          parked.visible = true
          orbitTime = 0
          chase.start(0)
          orbit()
          fade.classList.remove('srb-game-dark')
          showModes(true)
        }
        return
      }
      if (phase === 'orbit' || phase === 'menu' || phase === 'track') {
        if (phase === 'orbit') intro.advance(visibleSeconds)
        else orbitTime += seconds
        orbit()
        if (phase === 'orbit' && intro.finished) showModes()
        return
      }
      if (phase === 'pullout' && departure) {
        pulloutTime += Math.min(.65, visibleSeconds)
        const progress = Math.min(1, pulloutTime / pulloutSeconds)
        const blend = progress ** 2 * (3 - 2 * progress)
        const now = departure.sample(progress)
        const distance = now.distance - travelled
        const speed = distance / Math.max(.001, visibleSeconds)
        const throttle = progress === 1 ? 0 : Math.min(.55, speed / 12)
        const engine = { ...drive, speed, throttle, rpm: 900 + 2300 * throttle }
        sound.update(engine)
        exhaust.observe(engine, visibleSeconds)
        car.move(now.point, now.forward, distance, now.steering)
        emitExhaust(now.forward[0] * speed, now.forward[1] * speed, seconds)
        travelled = now.distance
        cameraAngle = pulloutAngle + pulloutTurn * blend
        cameraPose(car.group.position, cameraAngle,
          THREE.MathUtils.lerp(menuRadius(), chaseRadius, blend), THREE.MathUtils.lerp(orbitHeight, chaseHeight, blend),
          2.9 * blend, now.forward, seconds)
        if (progress === 1) {
          phase = 'driving'
          chase.start(drive.heading)
          startDriving()
          hud.hidden = false
          driveHud()
        }
        return
      }
      if (phase === 'driving') {
        pump()
        if (paused) return
        lastHeading = car.render(lastPose, drive, drive.finishedAt === undefined ? simulation.fraction : 1, reducedMotion.matches)
        emitExhaust(drive.vx, drive.vz, seconds)
        effects.render(drive, seconds, reducedMotion.matches)
        chase.follow(car.group.position, lastHeading, drive.vx, drive.vz, seconds, reducedMotion.matches)
        driveHud()
        if (drive.finishedAt !== undefined) {
          controls.clear()
          phase = 'finish'
          hud.hidden = cue.hidden = true
          finishTime.textContent = formatTime(visibleClock(mode, drive)!)
          finish.hidden = false
          menuButton.focus({ preventScroll: true })
        }
      }
    }

    function draw() {
      const { x, y, z } = camera.position
      map.update(x, y, z)
      view.render(map.scene, camera)
    }

    function render() {
      frame = requestAnimationFrame(render)
      if (document.hidden || contextLost || blurred) {
        previous = undefined
        return
      }
      if (paused) {
        paused = false
        if (acceptsKeys()) playSounds()
        if (driving()) startDriving()
      }
      const now = performance.now()
      const visibleSeconds = previous === undefined ? 0 : Math.max(0, (now - previous) / 1000)
      previous = now
      if (visibleSeconds > 0) {
        trackCadence(visibleSeconds)
        update(Math.min(.5, visibleSeconds), visibleSeconds)
      }
      draw()
    }

    if (import.meta.env.DEV) {
      const repair = () => {
        Object.assign(drive, {
          engineFailed: false, damage: 0, frontDrop: 0, limiterExposure: 0, rpm: 900,
          failures: 0, combos: 0, held: 0, extras: 0, failureAge: 0, failureSeverity: 0, cylinders: 4, missPhase: 0,
        })
        car.restore()
        effects.reset()
      }
      const { mountFailureLab } = await import('./dev/failure-lab.ts')
      active.throwIfAborted()
      mountFailureLab(root, active, {
        drive: () => drive,
        driving,
        blow(mask, severity, combos = 0, extras = 0) {
          // Mend a dead or dying engine first, so the same outcome can play again.
          if (drive.engineFailed || drive.failures & endingMask) repair()
          drive.comboPlan = combos
          drive.extraPlan = extras
          blowEngine(drive, mask, severity)
          // An outcome that leaves the engine running must not draw a real failure on the next tick.
          if (!(drive.failures & endingMask) && drive.damage === 1) drive.damage = 0
        },
        arm(mask) { drive.failurePlan = mask },
        place(kmh, gear) {
          drive.speed = drive.forwardSpeed = kmh / 3.6
          drive.gear = selectedGear = gear
          drive.rpm = lockedRpm(drive.speed, gear)
          drive.shiftTime = 0
          drive.engagementPending = false
        },
        repair,
        boom: effects.boom,
        openOptions: () => showOptions('sound', true),
        stats: () => ({ particles: particles.stats().live, debris: debris.stats().live, calls: view.info.render.calls }),
      })
    }

    orbit()
    map.update(camera.position.x, camera.position.y, camera.position.z)
    // The first map update aims the sun.
    lightParticles()
    await map.whenReady(650)
    active.throwIfAborted()
    draw()
    ready = true
    frame = requestAnimationFrame(render)
    return () => dispose()
  } catch (error) {
    dispose()
    throw error
  }
}
