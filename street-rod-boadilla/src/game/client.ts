import './client.css'
import './garage.css'
import './track-picker.css'
import { createGarage, type Bay, type GaragePlan } from './garage.ts'
import { garagePicker } from './garage-picker.ts'
import { carPhysics } from './car-physics.ts'
import './driver-license.css'
import { showDriverLicense } from './driver-license.ts'
import { localPlayer } from './player.ts'
import { captureLap, unlimitedCalibration } from './dev/capture-lap.ts'
import { setCarRegistration } from '../car-registration.ts'
import './race-hud.css'
import './score-show.css'
import './score-menu.css'
import { scoreMenu } from './score-menu.ts'
import { raceScore } from './score.ts'
import './pedal-hints.css'
import { pedalHints } from './pedal-hints.ts'
import { createRoute } from './ai/route.ts'
import { stepMotion } from './dynamics.ts'
import { homeDrive, updateHomeDrive } from './home-drive.ts'
import { afterRace, prepareRace, raceControl, type RacePlan } from './race-control.ts'
import { recoveryVisible } from './recovery.ts'
import { createTrackLimits } from './track-limits.ts'
import { createRoadSurface } from './track-road-edge.ts'
import { createCheckpointLight } from './checkpoint-light.ts'
import { createRaceHud, trackPreview, trackDistance } from './race-hud.ts'
import './frame-rate.css'
import * as THREE from 'three'
import type { CorridorSurvey } from '../editor/corridor-profile.ts'
import { bollardSize } from '../editor/corridor-furniture.ts'
import { crownWidth, trunkRadius } from '../editor/standing.ts'
import { loadMap } from '../editor/map.ts'
import { createTrack, type TrackPoint } from '../track.ts'
import type { PostKind } from './dev/crash-stage.ts'
import { canDriveReport, drivingControls } from './controls.ts'
import { angleBetween, chaseCamera, type Aloft } from './chase.ts'
import { centre as centreHeight, createFlight } from './chassis.ts'
import { createObstacles, kinds, knockOver, lineOfSight, stepLoose, type Outcome, type OutcomeId } from './collision.ts'
import { crashComboBit, type CrashComboId } from './crash-combos.ts'
import { createCrashTouchShows } from './crash-touch-shows.ts'
import { crashTouchBit, type CrashTouchId } from './crash-touches.ts'
import { createCrashComboShows } from './crash-combo-shows.ts'
import { createCrashDirector } from './crash-director.ts'
import { createCrashEffects } from './crash-effects.ts'
import { drivingClock, tickSeconds } from './clock.ts'
import { blowEngine, canShift, coastOut, createCourse, createDrive, lockedRpm, requestShift, sampleCar, stepDrive,
  type DriveInput, type Gear } from './course.ts'
import { createDamageEffects } from './damage-effects.ts'
import { driverBit } from './driver-events.ts'
import { burstWindow, createHarm, drop as dropPart, inflict } from './damage.ts'
import { endingBit, type Rest } from './endings.ts'
import { drawHarm, harmBit } from './damage-outcomes.ts'
import { createDebris } from './debris.ts'
import { createDriver } from './driver-show.ts'
import { createExhaust } from './exhaust.ts'
import { createFailureEffects } from './failure-effects.ts'
import { createFireballs } from './fireball.ts'
import { createFlash } from './flash.ts'
import { createGlassPebbles } from './glass-pebbles.ts'
import { createGroundDecals } from './ground-decals.ts'
import { createGroundScars } from './ground-scars.ts'
import { createFallShadows } from './fall-shadows.ts'
import { createLimpingWheels } from './limping-wheels.ts'
import { createLooseParts } from './loose-parts.ts'
import { createRadiatorSteam } from './radiator-steam.ts'
import { nobody, seatPilot } from './pilot.ts'
import { createProps } from './props.ts'
import { endingMask } from './failure.ts'
import { frameRate } from './frame-rate.ts'
import { createDrivingGround } from './ground.ts'
import { drivingInstruments } from './instruments.ts'
import type { MapAssets } from './map-assets.ts'
import { createFireTrail, createOilTrail } from './ground-ribbon.ts'
import { createParticles } from './particles.ts'
import { raceMusic } from './race-music.ts'
import { shiftIndicator } from './shift-indicator.ts'
import { createShiftJudge } from './shift-grade.ts'
import { createSkidMarks } from './skid-marks.ts'
import { drivingSound } from './sound.ts'
import type { Piece, Skin } from './wall-effects.ts'
import { createWallMarks } from './wall-marks.ts'
import { addPosts } from './posts.ts'
import { addBarriers, addBuildings, blockAt, centreline, createBreakage, sourceFootprints, tilesAlong, type SourceBuilding } from './walls.ts'
import { createSetPieces } from './set-pieces.ts'
import { createSootMarks } from './soot-marks.ts'
import { createStarter, signalSeconds, startBeep, type Act } from './starter.ts'
import { createSurfaceEffects } from './surface-effects.ts'
import { createTerrainMap } from './surfaces.ts'
import { createSuspension } from './suspension.ts'
import { capturePose, pullOut } from './vehicle.ts'
import { createWreckEffects } from './wreck-effects.ts'
import { createWreckFire } from './wreck-fire.ts'
import { renewWreck, stepWreck, wreckHere } from './wreck.ts'

const pulloutSeconds = 2.5
const returnSeconds = .28
const orbitRadius = 5.5
const orbitHeight = 1.65
const chaseRadius = 6.15
const chaseHeight = 2.6
const raceMusicUrl = new URL('./magical-sound-shower-cover.mp3', import.meta.url).href

type Phase = 'menu' | 'track' | 'garage' | 'pullout' | 'driving' | 'finish' | 'home' | 'returning' | 'photo'
type Catalogue = { active: string; tracks: { id: string; name: string; difficulty: string; garage: GaragePlan; race: RacePlan }[] }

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
      <button type="button" data-mode="race">QUICK RACE</button>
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
      <h1>Select Track</h1>
      <button type="button" class="srb-game-track">
        <strong></strong>
      </button>
      <button type="button" class="srb-game-locked" aria-label="Locked track" disabled>
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M14 21v-6a10 10 0 0 1 20 0v6" stroke="currentColor" stroke-width="4" fill="none"/>
          <path fill-rule="evenodd" d="M10 19h28q3 0 3 3v18q0 3-3 3H10q-3 0-3-3V22q0-3 3-3Zm14 7a3.5 3.5 0 0 0-2 6.4V36h4v-3.6a3.5 3.5 0 0 0-2-6.4Z"/>
        </svg>
      </button>
    </div>
    <div class="srb-game-hud" hidden>
      <div class="srb-game-dials"></div>
    </div>
    <div class="srb-game-fade" aria-hidden="true"></div>`
  host.append(root)

  let renderer: THREE.WebGLRenderer | undefined
  let world: Awaited<ReturnType<typeof loadMap>> | undefined
  let fleet: ReturnType<typeof createGarage> | undefined
  let frame = 0
  let disposed = false
  const abort = () => dispose(signal.reason)

  function dispose(reason?: unknown) {
    if (disposed) return
    disposed = true
    lifecycle.abort(reason)
    signal.removeEventListener('abort', abort)
    cancelAnimationFrame(frame)
    fleet?.dispose()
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
    const template = tracks.querySelector('button')!
    const hud = root.querySelector<HTMLDivElement>('.srb-game-hud')!
    const countFrame = frameRate(root)
    const dials = hud.querySelector<HTMLElement>('.srb-game-dials')!
    let updateInstruments: ReturnType<typeof drivingInstruments>
    const fade = root.querySelector<HTMLDivElement>('.srb-game-fade')!
    const { signal: active } = lifecycle
    const pedals = pedalHints(root, window, active)
    const sound = drivingSound(active)
    const music = raceMusic(raceMusicUrl, active)
    const volumes = { master: 1, music: 1, effects: 1 }
    let shiftSensitivity = 1
    function updateVolumes() {
      sound.setVolume(volumes.master * volumes.effects)
      music.setVolume(volumes.master * volumes.music)
    }
    let optionsReturnToLab = false
    let optionsReturnModesHidden = true
    let optionsReturnTracksHidden = true
    function showOptions(section = 'sound', fromLab = false) {
      if (options.hidden) {
        optionsReturnToLab = fromLab
        optionsReturnModesHidden = Boolean(modes.hidden)
        optionsReturnTracksHidden = Boolean(tracks.hidden)
      }
      modes.hidden = true
      options.hidden = false
      for (const tab of options.querySelectorAll<HTMLButtonElement>('[data-section]')) {
        const selected = tab.dataset.section === section
        tab.setAttribute('aria-pressed', String(selected))
        options.querySelector<HTMLElement>(`[data-panel="${tab.dataset.section}"]`)!.hidden = !selected
      }
      options.querySelector<HTMLButtonElement>(`[data-section="${section}"]`)?.focus({ preventScroll: true })
    }
    function closeOptions() {
      options.hidden = true
      if (!optionsReturnToLab) {
        showModes(true)
        return
      }
      modes.hidden = optionsReturnModesHidden
      tracks.hidden = optionsReturnTracksHidden
      if (!modes.hidden) modes.querySelector<HTMLButtonElement>('button[data-mode]')?.focus({ preventScroll: true })
      else if (!tracks.hidden) template.focus({ preventScroll: true })
      else canvas.focus({ preventScroll: true })
    }
    options.querySelector<HTMLButtonElement>('.srb-game-options-back')!.addEventListener('click', () => {
      closeOptions()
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

    const map = await loadMap(active, view.capabilities.getMaxAnisotropy(), view.capabilities.maxTextureSize, { assets, showParkedCar: false })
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
    const races = await Promise.all(catalogue.tracks.map(async (entry, i) => {
      const track = createTrack(await map.readJson<unknown>(`tracks/${entry.id}.json`))
      const plan = entry.race
      const competition = prepareRace(track, plan)
      const trackButton = i ? template.cloneNode(false) as HTMLButtonElement : template
      if (i) trackButton.append(document.createElement('strong'))
      trackButton.prepend(trackPreview(track))
      trackButton.querySelector('strong')!.textContent = entry.name
      trackButton.dataset.track = entry.id
      return { entry, track, plan, competition, course: createCourse(competition), trackButton }
    }))
    active.throwIfAborted()
    const initial = races.find(row => row.entry.id === catalogue.active)
    if (!initial) throw new Error('The active track is unavailable.')
    let { entry, track, plan, competition, course, trackButton } = initial
    const raceHud = createRaceHud(root, competition)
    if (races.length > 1) tracks.querySelector('.srb-game-locked')!.replaceWith(...races.slice(1).map(row => row.trackButton))
    // Both courses share a start, garage and map. Load the union of collision tiles once.
    const road = centreline(races.flatMap(row => row.track.legs))
    const built = new Set(await map.readJson<string[]>('buildings/index.json'))
    const houses = (await Promise.all(tilesAlong(road).filter(id => built.has(id)).map(id => map.readJson<SourceBuilding[]>(`buildings/${id}.json`)))).flat()
    const upright = await map.standing(tilesAlong(road))
    active.throwIfAborted()

    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 1.3)
    const surface = createDrivingGround(map.ground, tiles.terrain, survey.bridge, (x, z) => {
      const ground = map.ground(x, z)
      ray.ray.origin.set(x, ground + .5, z)
      return map.terrainAt(ray)?.y ?? ground
    })
    const garage = createGarage(entry.garage, surface, map.scene)
    const { car } = garage
    fleet = garage
    let parked = garage.selected.parked
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(parked.quaternion)
    const initialAngle = Math.atan2(nose.z, nose.x) + 1.03
    const picker = garagePicker(root, camera, garage.bays, reducedMotion, active, startRace)
    const pulloutAim = new THREE.Vector3()
    let pulloutRadius = 0, pulloutHeight = 0
    const player = localPlayer()
    const showStandings = scoreMenu(modes, active)
    const boardSwitcher = document.createElement('nav')
    boardSwitcher.className = 'srb-score-tracks'
    boardSwitcher.setAttribute('aria-label', 'Standings by track')
    const boardButtons = races.map(row => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = row.entry.name
      button.addEventListener('click', () => showTrackScores(row.entry), { signal: active })
      boardSwitcher.append(button)
      return button
    })
    modes.querySelector('.srb-score-menu')!.prepend(boardSwitcher)
    function showTrackScores(chosen: Catalogue['tracks'][number]) {
      boardButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(races[i].entry === chosen)))
      showStandings(player.menu(chosen.id, chosen.race.seconds))
    }
    function personalizeCar(plate: string) {
      for (const bay of garage.bays) setCarRegistration(bay.vehicle.group, plate)
    }
    if (player.profile) personalizeCar(player.profile.plate)
    const obstacles = createObstacles()
    const chase = chaseCamera(camera, surface, lineOfSight(obstacles))

    const starter = createStarter(course, surface)
    map.scene.add(starter.group)
    active.addEventListener('abort', starter.dispose, { once: true })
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
    const terrain = createTerrainMap(map.surfaces, map.kerbs)
    const roadSurface = createRoadSurface(map.surfaces)
    const circuits = races.map(row => {
      const route = createRoute(row.track, terrain)
      const info = document.createElement('span')
      info.className = 'srb-track-info'
      const difficulty = document.createElement('b')
      difficulty.textContent = row.entry.difficulty
      const distance = document.createElement('span')
      distance.textContent = trackDistance(route)
      info.append(difficulty, distance)
      row.trackButton.append(info)
      const checkpointLight = createCheckpointLight(row.competition.checkpoints, surface, roadSurface)
      map.scene.add(checkpointLight.group)
      active.addEventListener('abort', checkpointLight.dispose, { once: true })
      return { ...row, route, checkpointLight }
    })
    let { route, checkpointLight } = circuits.find(row => row.entry === entry)!
    let setLabTrack: ((id: string) => void) | undefined
    // The model of everything that a crash can move, by the id of its obstacle.
    const standing = new Map<number, THREE.Object3D>()
    function addBollard(model: THREE.Group) {
      const { x, y, z } = model.position
      const id = obstacles.add({ kind: 'bollard', at: [x, z], radius: bollardSize.radius, base: y, bottom: 0, top: bollardSize.height })
      standing.set(id, model)
      return id
    }
    for (const { model } of map.bollards) addBollard(model)
    const faces = addBuildings(obstacles, [...map.footprints, ...sourceFootprints(houses, map.replaced, map.ground)], road, building => {
      if (import.meta.env.DEV) console.warn(`Building ${building} stands on the road, so the car passes through it`)
    })
    const pieces = addBarriers(obstacles, map.barriers, surface)
    const posts = addPosts(obstacles, { ...upright, fixtures: map.fixtures }, road, surface)
    for (const [id, model] of posts.models) standing.set(id, model)
    // A lamp or a tree of the exported map is one instance of many. It gets a model of its own when something touches it.
    const models = {
      get(id: number) {
        const known = standing.get(id), spot = !known && posts.drawn.get(id), lifted = spot ? map.lift(spot, spot.base) : undefined
        if (lifted) standing.set(id, lifted)
        return known ?? lifted
      },
    }
    const scars = createGroundScars(surface)
    const shadows = createFallShadows(surface)
    map.scene.add(scars.group, shadows.mesh)
    for (const { dispose } of [scars, shadows]) active.addEventListener('abort', dispose, { once: true })
    const driver = createDriver({ car, scene: map.scene, ground: surface, view: camera.position, kerbs: map.kerbs, particles, shadows, sound })
    driver.group.visible = false
    active.addEventListener('abort', driver.dispose, { once: true })
    const wallMarks = createWallMarks(), skins = new Map<number, Skin>(faces), breakage = createBreakage()
    // Take the drawn blocks of a low wall or a hedge out of the map, `reach` more on each side of a point.
    const breakOff = (id: number, x: number, z: number, reach: number) => {
      const barrier = pieces.get(id), found: Piece[] = []
      if (!barrier) return found
      const { from, to, width, blocks } = barrier, angle = Math.atan2(to[1] - from[1], to[0] - from[0]), step = blockAt(barrier, x, z)?.long ?? 0
      for (let i = -reach; i <= reach; i++) {
        const block = blockAt(barrier, x + i * step * Math.cos(angle), z + i * step * Math.sin(angle))
        if (block && breakage.take(blocks![block.index])) found.push({ x: block.x, z: block.z, angle, long: block.long, wide: width })
      }
      if (found.length) map.refreshShadows()
      return found
    }
    map.scene.add(wallMarks.group)
    const crashes = createCrashEffects({ models, scars, car, particles, debris, shadows, sound, camera: chase, refreshShadows: map.refreshShadows, walls: skins, marks: wallMarks, breakOff })
    active.addEventListener('abort', crashes.dispose, { once: true })
    const pebbles = createGlassPebbles(surface)
    map.scene.add(pebbles.mesh)
    active.addEventListener('abort', pebbles.dispose, { once: true })
    const loose = createLooseParts({ car, scene: map.scene, ground: surface, particles, sound, sight: lineOfSight(obstacles, .12) })
    active.addEventListener('abort', loose.dispose, { once: true })
    const limping = createLimpingWheels({ car, scene: map.scene, ground: surface, particles, debris, sound, sight: lineOfSight(obstacles, .3) })
    map.scene.add(limping.marks)
    active.addEventListener('abort', limping.dispose, { once: true })
    const wounds = createDamageEffects({ car, particles, debris, pebbles, loose, wheels: limping, steam: createRadiatorSteam({ car, particles, sound }), sound })
    // The marks of a wreck stay for the rest of the run, so they have a pool of their own.
    const stains = createGroundDecals(surface, 16)
    const blaze = createFireballs(5)
    // The plinth stands out from the rest of the wall.
    const faceOf = (skin?: Skin) => skin && (skin.plinth.top > 0 ? Math.max(skin.front, skin.plinth.front) : skin.front)
    map.scene.add(stains.mesh, blaze.group)
    const finale = createWreckEffects({
      car, scene: map.scene, view: camera.position, ground: surface, particles, decals: stains, sound,
      fire: createWreckFire({ car, scene: map.scene, view: camera.position, ground: surface, particles, decals: stains, lights: decals, fireballs: blaze, flash, debris, soot: createSootMarks(), front: id => faceOf(faces.get(id)), sound, camera: chase }),
      pieces: createSetPieces({ car, scene: map.scene, models, ground: surface, particles, debris, sound, camera: chase, refreshShadows: map.refreshShadows }),
    })
    for (const { dispose } of [stains, blaze, finale]) active.addEventListener('abort', dispose, { once: true })
    const together = createCrashComboShows({ car, scene: map.scene, ground: surface, particles, debris, sound, camera: chase })
    active.addEventListener('abort', together.dispose, { once: true })
    const touches = createCrashTouchShows({ car, scene: map.scene, ground: surface, particles, debris, sound })
    active.addEventListener('abort', touches.dispose, { once: true })
    const underfoot = createSurfaceEffects({ particles, debris, sound, camera: chase })
    map.scene.add(underfoot.group)
    active.addEventListener('abort', underfoot.dispose, { once: true })
    const backward = new THREE.Vector3()

    let phase: Phase = 'menu'
    let lastHeading = 0, lastFacing = 0
    let drive = createDrive(course, surface, 1, obstacles, terrain)
    let lastPose = capturePose(drive)
    let selectedGear = drive.gear
    let clutchHeld = false
    const shiftJudge = createShiftJudge()
    let score = raceScore()
    let eligible = true
    let manual = true
    let previous: number | undefined
    const simulation = drivingClock()
    // Slow motion and other angles on a crash that ends the race. The game takes fewer ticks for each real second.
    const director = createCrashDirector(surface, { get visible() { return starter.group.visible }, position: starter.group.children[0].position })
    function setPace(rate: number) {
      simulation.setRate(performance.now(), rate)
      sound.slow(rate)
    }
    let timer = 0
    let paused = false
    let blurred = false
    let orbitTime = 0
    let pulloutTime = 0
    let fadeTime = 0
    let travelled = 0
    let settling = 0
    let race: ReturnType<typeof raceControl>
    let limits: ReturnType<typeof createTrackLimits>
    let ending: ReturnType<typeof afterRace>
    let home: ReturnType<typeof homeDrive>
    let homeTime = 0, homeDistance = 0, reported = false
    let cameraAngle = initialAngle
    let pulloutAngle = initialAngle
    let pulloutTurn = 0
    const compete = modes.querySelector('button')!
    let departure: ReturnType<typeof pullOut> | undefined
    // The development lab can stage a scene anywhere, outside a timed run.
    let stagedScene = false
    let inspect: (() => void) | undefined, clearLab: (() => void) | undefined, labTick: typeof tick | undefined, labCoast: (() => void) | undefined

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
      cameraAngle = initialAngle + orbitTime * .17
      cameraPose(parked.position, cameraAngle, menuRadius(), orbitHeight, 0, [0, 0], 0)
    }

    function showModes(focus = false) {
      phase = 'menu'
      tracks.hidden = true
      options.hidden = true
      showTrackScores(entry)
      modes.hidden = false
      if (focus) compete.focus({ preventScroll: true })
    }

    function returnToMenu() {
      phase = 'returning'
      pedals.hide()
      stopDriving()
      music.stop()
      controls.clear()
      hud.hidden = true
      raceHud.hide()
      fade.classList.add('srb-game-dark')
      fadeTime = 0
    }

    function driving() {
      return !paused && phase === 'driving' && !race.result
    }

    function drivingReport() {
      return !paused && phase === 'finish' && canDriveReport(race.result?.outcome, reported)
    }

    function acceptsKeys() {
      return (!paused && phase === 'pullout') || driving() || drivingReport()
    }

    function queueInput(input: DriveInput) {
      if (driving()) simulation.queue(performance.now(), { ...input, clutch: clutchHeld })
    }

    const controls = drivingControls(canvas, active, {
      acceptsKeys,
      inputChanged: queueInput,
      escape: () => {
        if (!options.hidden) {
          closeOptions()
        }
        else if (phase === 'garage') {
          picker.close()
          phase = 'track'
          tracks.hidden = false
          trackButton.focus({ preventScroll: true })
        } else if (phase === 'track') showModes(true)
        else if (phase === 'pullout' || phase === 'driving' || phase === 'finish' || phase === 'home') returnToMenu()
      },
    })
    const shifter = shiftIndicator(root, active, {
      canvas,
      acceptsShift: () => driving() || drivingReport(),
      canEngage: gear => canShift(drive, gear),
      sensitivity: () => shiftSensitivity,
      mechanicalRpm: () => carPhysics[drive.model].mechanicalRpm,
      gear: () => selectedGear,
      clutch: held => {
        clutchHeld = held
        if (held) raceHud.clearShift()
        queueInput(controls.read())
      },
      shift: next => {
        if (drivingReport()) {
          requestShift(drive, next)
          selectedGear = drive.gear
          return
        }
        // The selector can reopen before the previous release reaches its physics tick.
        selectedGear = next
        simulation.queue(performance.now(), next)
      },
      forecastRpm: gear => drivingReport() ? 0 : lockedRpm(drive.forwardSpeed, gear, drive.model),
    })
    compete.addEventListener('click', () => {
      if (phase !== 'menu') return
      phase = 'track'
      modes.hidden = true
      tracks.hidden = false
      music.prepare()
      trackButton.focus({ preventScroll: true })
    }, { signal: active })
    for (const circuit of circuits) circuit.trackButton.addEventListener('click', () => {
      if (phase !== 'track') return
      if (entry !== circuit.entry) {
        checkpointLight.group.visible = false
        ;({ entry, track, plan, competition, course, trackButton, route, checkpointLight } = circuit)
        checkpointLight.group.visible = true
        raceHud.setTrack(competition)
        setLabTrack?.(entry.id)
      }
      tracks.hidden = true
      phase = 'garage'
      picker.open(parked.position)
    }, { signal: active })

    async function startRace(bay: Bay, event: Event) {
      if (phase !== 'garage') return
      const selected = entry
      const unlimited = plan.unlimited || (import.meta.env.DEV && manual && await unlimitedCalibration(fetch, entry.id))
      if (active.aborted || phase !== 'garage' || selected !== entry) return
      pulloutAim.copy(picker.close())
      garage.choose(bay)
      parked = bay.parked
      dials.replaceChildren()
      updateInstruments = drivingInstruments(dials, bay.model)
      controls.clear()
      drive = createDrive(course, surface, crypto.getRandomValues(new Uint32Array(1))[0], obstacles, terrain, bay.model)
      drive.signalAt = signalSeconds
      race = raceControl(drive, plan.seconds, { unlimited })
      score = raceScore()
      eligible = manual
      limits = createTrackLimits(route, track, map.surfaces, plan.roundabout)
      settling = homeTime = homeDistance = 0
      reported = stagedScene = false
      clearLab?.()
      exhaust.reset()
      effects.reset()
      crashes.reset()
      wounds.reset()
      finale.reset()
      together.reset()
      touches.reset()
      driver.reset()
      breakage.restore()
      underfoot.reset()
      director.reset()
      selectedGear = drive.gear
      lastPose = capturePose(drive)
      const staging = sampleCar(drive)
      departure = pullOut(parked, staging)
      pulloutTime = travelled = 0
      const { x, y, z } = camera.position.clone().sub(parked.position)
      pulloutRadius = Math.hypot(x, z)
      pulloutHeight = y
      pulloutAngle = Math.atan2(z, x)
      pulloutTurn = angleBetween(pulloutAngle, Math.atan2(-staging.forward[1], -staging.forward[0]))
      phase = 'pullout'
      pedals.show()
      playSounds(event.isTrusted)
      driver.group.visible = true
      canvas.focus({ preventScroll: true })
    }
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
      shiftJudge.reset()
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
      if (race.result) return
      lastPose = capturePose(drive)
      if (manual && !stagedScene) {
        const grade = shiftJudge.tick(drive, !!input.clutch, gear)
        if (grade && drive.activeTime >= signalSeconds) score.shift(grade)
        if (grade && !clutchHeld) raceHud.shift(grade)
      } else if (gear !== undefined) requestShift(drive, gear)
      if (gear === selectedGear) selectedGear = drive.gear
      const before = drive.activeTime
      const sector = drive.checkpoint
      if (stagedScene) {
        stepMotion(drive, input, tickSeconds)
        drive.activeTime += tickSeconds
      } else race.observe(stepDrive(course, drive, input, tickSeconds))
      const recovered = !stagedScene && !race.result && limits.step(drive, tickSeconds)
      if (!stagedScene && drive.startedAt !== undefined) score.road(limits, recovered, sector, drive.contactCount)
      if (recovered) {
        shiftJudge.reset()
        selectedGear = drive.gear
        lastPose = capturePose(drive)
        chase.start(drive.heading)
      }
      const beep = startBeep(before, drive.activeTime)
      if (beep) sound.beep(beep)
      observeCar()
    }

    function observeCar() {
      exhaust.observe(drive, tickSeconds)
      effects.observe(drive)
      crashes.observe(drive)
      wounds.observe(drive)
      finale.observe(drive)
      together.observe(drive)
      touches.observe(drive)
      driver.observe(drive)
      underfoot.observe(drive)
      marks.update(drive)
      sound.update(drive)
    }

    function pump() {
      clearTimeout(timer)
      if (!driving()) return
      if (simulation.pump(performance.now(), labTick ?? tick) === 'paused') return pause()
      if (!race.result) timer = window.setTimeout(pump, simulation.behind ? 0 : 10)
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
      if (!stagedScene) raceHud.update({ ...race.frame(), turn: limits.turn, offTrack: limits.warning })
      shifter.refresh()
    }

    function emitExhaust(vx: number, vz: number, seconds: number) {
      const { outlets } = car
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

    function updateStarter(seconds: number) {
      // She is not there until the player has chosen a track.
      let act: Act = { name: phase === 'menu' || phase === 'track' || phase === 'garage' ? 'away' : 'wait' }
      if (phase === 'home' || phase === 'returning' && homeTime > 0) act = { name: 'home' }
      else if (phase === 'pullout') act = { name: 'greet', progress: Math.min(1, pulloutTime / pulloutSeconds) }
      else if (phase === 'driving') act = { name: 'start', time: drive.activeTime + simulation.fraction * tickSeconds }
      starter.update(act, seconds, car.group.visible ? car.group.position : camera.position, camera.position)
    }

    function showCar(fraction: number) {
      const facing = car.render(lastPose, drive, fraction, reducedMotion.matches)
      // Off its wheels the car may point anywhere. The eye stays on its way.
      if (!drive.flight.flying) lastHeading = lastFacing = facing
      // A car that a wall stops shows its flank while its tail is up.
      else if (drive.flight.rears) lastHeading = lastFacing + (drive.contactCount % 2 ? 1.1 : -1.1)
      else if (drive.speed > 2) lastHeading = Math.atan2(drive.vz, drive.vx)
    }

    // From the road under the tyres to the centre of the car, less its height when it stands.
    const middle = new THREE.Vector3(), aloft: Aloft = { flying: false, x: 0, y: 0, z: 0, altitude: 0 }
    const star = { centre: new THREE.Vector3(), nose: new THREE.Vector3() }
    function followCar(seconds: number, directed: number, real: number) {
      const visualCentre = centreHeight * car.group.scale.y
      middle.set(0, visualCentre, 0).applyQuaternion(car.group.quaternion)
      Object.assign(aloft, { flying: drive.flight.flying, x: middle.x, y: middle.y - visualCentre, z: middle.z, altitude: drive.flight.altitude })
      chase.follow(car.group.position, lastHeading, drive.vx, drive.vz, seconds, reducedMotion.matches, directed, aloft)
      star.centre.addVectors(car.group.position, middle)
      star.nose.set(0, 0, -1).applyQuaternion(car.group.quaternion)
      director.film(camera, drive, star, chase.jolt, real, reducedMotion.matches, together.cast ?? driver.cast)
    }

    function renderDrive(seconds: number, shaking: number, real: number, fraction: number) {
      effects.render(drive, seconds, reducedMotion.matches)
      crashes.render(drive, seconds, fraction)
      wounds.render(drive, seconds)
      finale.render(drive, seconds)
      together.render(drive, seconds)
      touches.render(drive, seconds)
      driver.render(drive, seconds)
      underfoot.render(drive, seconds)
      followCar(seconds, shaking, real)
    }

    function showReport() {
      if (reported) return
      reported = true
      const result = race.result!
      score.engine(drive)
      score.bodywork(drive.harm)
      if (drive.finishDrift) score.driftFinish()
      const ranked = eligible && (!race.unlimited || plan.unlimited === true)
      const summary = result.outcome === 'finish'
        ? player.finish(entry.id, score, result.elapsed, plan.seconds, result.splits, drive.finishSpeed, { ranked }) : undefined
      if (import.meta.env.DEV) void captureLap(eligible, entry.id, result)
      raceHud.results(result, reducedMotion.matches, summary)
    }

    function finishDrive(seconds: number, shaking: number, real: number) {
      const drifting = !!drive.finishDrift
      const manualReport = drivingReport()
      const input = manualReport ? { ...controls.read(), clutch: clutchHeld } : nobody
      // The race clock is frozen. The impact, engine failure, pilot and camera keep moving.
      for (settling += seconds; settling >= tickSeconds; settling -= tickSeconds) {
        const pose = capturePose(drive)
        labCoast?.()
        if (ending.playOut) {
          stepMotion(drive, input, tickSeconds)
          drive.activeTime += tickSeconds
          lastPose = pose
          observeCar()
        } else if ((drive.flight.flying || drive.finishDrift) && coastOut(drive, tickSeconds)) {
          lastPose = pose
          observeCar()
        } else {
          stepLoose(drive, tickSeconds)
          stepWreck(drive, tickSeconds)
          finale.observe(drive)
          together.observe(drive)
          touches.observe(drive)
          driver.observe(drive)
        }
      }
      const fraction = settling / tickSeconds
      if (manualReport) shifter.refresh()
      if (ending.playOut || drive.flight.flying || drifting) showCar(fraction)
      renderDrive(seconds, shaking, real, fraction)
      const action = ending.step(drive, real)
      if (action === 'report') showReport()
      if (action === 'reset') returnToMenu()
      if (action === 'home') {
        // A landing on the roof after the line cannot take the wheel. Rejoin upright at the crossing.
        const arrival = drive.flight.asleep
          ? { point: track.finish.point, forward: track.finish.direction, speed: 0 }
          : { ...sampleCar(drive), speed: drive.speed ? Math.sign(drive.forwardSpeed) * drive.speed : drive.finishSpeed! }
        home = homeDrive(track, arrival, parked, entry.id)
        updateHomeDrive(drive, home.sample(0))
        setPace(1)
        phase = 'home'
      }
    }

    function driveHome(seconds: number) {
      homeTime += seconds
      const now = home.sample(homeTime)
      updateHomeDrive(drive, now)
      car.move(now.point, now.forward, now.distance - homeDistance, now.steering)
      homeDistance = now.distance
      sound.update(drive)
      exhaust.observe(drive, seconds)
      emitExhaust(drive.vx, drive.vz, seconds)
      driver.render(drive, seconds)
      chase.follow(car.group.position, drive.heading, drive.vx, drive.vz, seconds, reducedMotion.matches)
      if (homeTime >= home.duration + 1.25 && raceHud.resultsComplete) returnToMenu()
    }

    function update(seconds: number, visibleSeconds: number) {
      // Whatever happens on the road keeps the time of the game. The camera shakes on in slow motion, less briskly.
      let shaking = seconds
      const real = seconds
      if (reported && (phase === 'home' || phase === 'finish')) {
        const cue = raceHud.advanceResults(real)
        if (cue) sound.tally(cue)
      }
      if (phase === 'driving' || phase === 'finish') {
        const rate = director.pace(drive, seconds, reducedMotion.matches)
        setPace(rate)
        shaking = seconds * (.4 + .6 * rate)
        seconds *= rate
      }
      if (phase === 'pullout' || phase === 'driving' || phase === 'finish' || phase === 'home') particles.advance(seconds)
      if (phase === 'finish') return finishDrive(seconds, shaking, real)
      if (phase === 'home') return driveHome(seconds)
      if (phase === 'returning') {
        fadeTime += visibleSeconds
        if (fadeTime >= returnSeconds) {
          marks.clear()
          particles.clear()
          exhaust.reset()
          effects.reset()
          crashes.reset()
          wounds.reset()
          finale.reset()
          together.reset()
          touches.reset()
          driver.reset()
          breakage.restore()
          underfoot.reset()
          director.reset()
          setPace(1)
          driver.group.visible = false
          garage.park()
          starter.reset()
          orbitTime = 0
          chase.start(0)
          orbit()
          fade.classList.remove('srb-game-dark')
          showModes(true)
        }
        return
      }
      if (phase === 'menu' || phase === 'track') {
        if (!player.profile) return
        orbitTime += seconds
        orbit()
        return
      }
      if (phase === 'garage') return picker.update(seconds)
      if (phase === 'pullout' && departure) {
        pulloutTime += Math.min(.65, visibleSeconds)
        const progress = Math.min(1, pulloutTime / pulloutSeconds)
        const blend = progress ** 2 * (3 - 2 * progress)
        const now = departure.sample(progress)
        raceHud.update({
          ...race.frame(), point: now.point, heading: Math.atan2(now.forward[1], now.forward[0]),
          countdown: signalSeconds + Math.ceil((1 - progress) * 2),
        })
        const distance = now.distance - travelled
        const speed = distance / Math.max(.001, visibleSeconds)
        const throttle = progress === 1 ? 0 : Math.min(.55, speed / 12)
        const engine = { ...drive, speed, throttle, rpm: 900 + 2300 * throttle }
        sound.update(engine)
        exhaust.observe(engine, visibleSeconds)
        car.move(now.point, now.forward, distance, now.steering)
        driver.render({ ...engine, steering: now.steering, forwardSpeed: speed }, seconds)
        emitExhaust(now.forward[0] * speed, now.forward[1] * speed, seconds)
        travelled = now.distance
        cameraAngle = pulloutAngle + pulloutTurn * blend
        cameraPose(car.group.position, cameraAngle,
          THREE.MathUtils.lerp(pulloutRadius, chaseRadius, blend), THREE.MathUtils.lerp(pulloutHeight, chaseHeight, blend),
          2.9 * blend, now.forward, seconds)
        if (blend < 1) {
          const aim = car.group.position.clone()
          aim.x += 2.9 * blend * now.forward[0]
          aim.y += .87
          aim.z += 2.9 * blend * now.forward[1]
          camera.lookAt(aim.lerp(pulloutAim, 1 - THREE.MathUtils.smoothstep(progress, 0, .45)))
        }
        if (progress === 1) {
          phase = 'driving'
          pedals.ready()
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
        showCar(race.result ? 1 : simulation.fraction)
        car.group.visible = !!race.result || reducedMotion.matches || recoveryVisible(drive.collisionGrace)
        emitExhaust(drive.vx, drive.vz, seconds)
        renderDrive(seconds, shaking, real, simulation.fraction)
        if (race.result) {
          phase = 'finish'
          pedals.hide()
          ending = afterRace(race.result.outcome)
          if (race.result.outcome === 'engine') selectedGear = drive.gear
          else controls.clear()
          shifter.clear()
          hud.hidden = true
          raceHud.hide()
          if (!ending.playOut) showReport()
          if (ending.quiet) sound.quietRoad()
        } else driveHud()
      }
    }

    function draw() {
      const { x, y, z } = camera.position
      map.update(x, y, z)
      inspect?.()
      const activeCheckpoint = phase === 'driving' && !stagedScene && !race.result ? drive.checkpoint : undefined
      checkpointLight.update(activeCheckpoint, performance.now() / 1000, reducedMotion.matches)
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
        if (acceptsKeys() || phase === 'home' || phase === 'finish') playSounds()
        if (phase === 'finish' && ending.quiet) sound.quietRoad()
        if (driving()) startDriving()
      }
      const now = performance.now()
      const visibleSeconds = previous === undefined ? 0 : Math.max(0, (now - previous) / 1000)
      previous = now
      if (visibleSeconds > 0) {
        trackCadence(visibleSeconds)
        countFrame(visibleSeconds)
        update(Math.min(.5, visibleSeconds), visibleSeconds)
        if (phase !== 'photo' && !paused) updateStarter(Math.min(.1, visibleSeconds))
      }
      draw()
      if (phase === 'finish' && !reported && ending.takeBrokenShift(drive)) raceHud.brokenShift()
    }

    if (import.meta.env.DEV) {
      const repair = () => {
        Object.assign(drive, {
          engineFailed: false, failureCause: undefined, damage: 0, frontDrop: 0, limiterExposure: 0, rpm: 900,
          failures: 0, combos: 0, held: 0, extras: 0, failureAge: 0, failureSeverity: 0, cylinders: 4, missPhase: 0,
        })
        car.restore()
        effects.reset()
      }
      const [{ mountFailureLab }, { approach, facingPost, openWall, placeOf, stageImpact, stageRow, stageTrees, stageWall, stuntStages }, { createColliderView }, { besideSurface, facingKerb }, { loadAiDriver }, { createGhost }] = await Promise.all([
        import('./dev/failure-lab.ts'), import('./dev/crash-stage.ts'), import('./dev/collider-view.ts'), import('./dev/surface-stage.ts'), import('./dev/ai-driver.ts'), import('./dev/ghost.ts'),
      ])
      const drivers = await Promise.all(circuits.map(async circuit => {
        const { track, competition, route, course, plan, entry } = circuit
        const ai = await loadAiDriver(track, terrain, entry.id)
        const rival = await loadAiDriver(track, terrain, entry.id)
        active.throwIfAborted()
        const ghost = createGhost({ course, track: competition, route, budgets: plan.seconds, unlimited: plan.unlimited, surfaces: map.surfaces, ground: surface, obstacles, terrain }, rival, map.scene)
        active.addEventListener('abort', ghost.dispose, { once: true })
        return { id: entry.id, ai, ghost }
      }))
      let { ai, ghost } = drivers.find(row => row.id === entry.id)!
      let ghostEnabled = false
      setLabTrack = id => {
        ai.enable(false)
        ghost.enable(false)
        const current = drivers.find(row => row.id === id)!
        ai = current.ai
        ghost = current.ghost
        ai.enable(!manual)
        ghost.enable(ghostEnabled)
      }
      labCoast = () => ghost.tick(drive)
      labTick = (input, gear) => {
        tick(...ai.frame(drive, input, gear))
        ghost.tick(drive)
      }
      const colliders = createColliderView(surface)
      map.scene.add(colliders.lines)
      active.addEventListener('abort', colliders.dispose, { once: true })
      const settle = (speed: number, sideslip: number, reverse: boolean, gear: Gear) => {
        stagedScene = true
        eligible = false
        drive.collisionGrace = 0
        car.group.visible = true
        raceHud.hide()
        if (drive.flight.flying) rightCar()
        drive.pinned = 0
        renewWreck(drive)
        Object.assign(drive, { speed, sideslip, forwardSpeed: (reverse ? -1 : 1) * speed * Math.cos(sideslip), yawRate: 0, steering: 0, rearSlide: 0 })
        drive.gear = selectedGear = gear
        drive.rpm = Math.max(900, lockedRpm(drive.forwardSpeed, gear, drive.model))
        drive.shiftTime = 0
        drive.engagementPending = false
      }
      // Put the car back on its wheels where it lies.
      const rightCar = () => {
        Object.assign(drive, createSuspension(drive.point, drive.heading, surface, terrain, drive.model), {
          flight: createFlight(), pinned: 0, stun: 0, speed: 0, forwardSpeed: 0, vx: 0, vz: 0, yawRate: 0, sideslip: 0,
        })
        renewWreck(drive)
        lastPose = capturePose(drive)
      }
      // Stand the car still at a place, ready to go.
      const setDown = ({ point, direction }: { point: TrackPoint; direction: TrackPoint }) => {
        const heading = Math.atan2(direction[1], direction[0])
        settle(0, 0, false, 1)
        Object.assign(drive, createSuspension(point, heading, surface, terrain, drive.model), { flight: createFlight(), point, heading, vx: 0, vz: 0, checkpoint: course.checkpoints.length })
        lastPose = capturePose(drive)
        chase.start(heading)
      }
      const unplant = ({ id, model }: { id: number; model: THREE.Object3D }) => {
        obstacles.remove(id)
        standing.delete(id)
        drive.loose = drive.loose.filter(body => body.id !== id)
        model.removeFromParent()
      }
      const pristine = map.bollards[0].model.clone()
      const planted: { id: number; model: THREE.Object3D }[] = []
      const pristinePosts = new Map<PostKind, { model: THREE.Object3D; radius: number; height: number; crown?: number }>()
      for (const kind of ['sign', 'lamppost', 'tallLamp'] as const) {
        const { model, radius, height } = map.fixtures.find(fixture => fixture.kind === kind)!
        pristinePosts.set(kind, { model: model.clone(), radius, height })
      }
      for (const kind of ['tree', 'youngTree'] as const) {
        const { height, species } = stageTrees[kind]
        pristinePosts.set(kind, { model: map.tree(height, species), radius: trunkRadius(height, species), height, crown: crownWidth(height, species) })
      }
      const radiusOf = (kind: PostKind) => pristinePosts.get(kind)?.radius ?? bollardSize.radius
      // Stand a real bollard or another post next to the car.
      const plant = (ahead: number, right: number, kind: PostKind = 'bollard') => {
        const { point: [x, z], heading } = drive, dx = Math.cos(heading), dz = Math.sin(heading)
        const px = x + ahead * dx - right * dz, pz = z + ahead * dz + right * dx
        const post = pristinePosts.get(kind), model = (post?.model ?? pristine).clone(), base = surface(px, pz)
        model.position.set(px, base, pz)
        // The plate of a sign faces the car.
        const plate = kind === 'sign' && model.children.find(({ userData }) => userData.part === 'plate')
        if (plate) model.rotation.y = Math.atan2(-dx, -dz) - plate.rotation.y
        map.scene.add(model)
        map.refreshShadows()
        let id: number
        if (post && kind !== 'bollard') {
          const { radius, height, crown } = post
          standing.set(id = obstacles.add({ kind, at: [px, pz], radius, base, bottom: 0, top: height, crown }), model)
        } else id = addBollard(model as THREE.Group)
        planted.push({ id, model })
        if (planted.length > 16) unplant(planted.shift()!)
      }
      const cruise = (speed: number): Gear => ([1, 2, 3, 4, 5] as const).find(gear => lockedRpm(speed, gear, drive.model) < carPhysics[drive.model].shiftLampRpm) ?? 5
      const clearSight = lineOfSight(obstacles)
      const wallFor = (kind: 'wall' | 'parapet' | 'hedge') => {
        if (kind === 'wall') return openWall([...faces].filter(([, { front }]) => front).map(([id]) => obstacles.get(id)!), terrain, road, clearSight, drive.point)
        const walls = map.barriers.filter(barrier => kind === 'hedge' ? barrier.kind === kind : barrier.bridge).map(({ from: [ax, az], to: [bx, bz] }) => ({ ax, az, bx, bz }))
        return openWall(walls, terrain, road, clearSight, drive.point, 4, kind === 'hedge' ? 14 : 0)
      }
      clearLab = () => { for (const plant of planted.splice(0)) unplant(plant) }
      const mendBody = () => {
        drive.harm = createHarm()
        drive.harm.contacts = drive.contactCount
        for (const wheel of drive.wheels) wheel.drop = 0
        drive.harm.slams = drive.flight.slams
        renewWreck(drive)
        wounds.reset()
        finale.reset()
        together.reset()
        touches.reset()
        car.polish()
      }
      // What a stage still has to do, and when.
      let cues: { at: number; play(): void }[] = []
      const later = (seconds: number, play: () => void) => cues.push({ at: drive.activeTime + seconds, play })
      const nothing = 1 << 30
      inspect = () => {
        colliders.update(drive)
        ghost.render(drive, phase === 'finish' ? settling / tickSeconds : simulation.fraction, phase === 'driving' ? car.group.position : undefined)
        const due = cues.filter(({ at }) => at <= drive.activeTime)
        if (due.length) cues = cues.filter(cue => !due.includes(cue))
        for (const { play } of due) play()
      }
      // Set up a crash, and keep it for another take from the same spot with the same numbers.
      let take: (() => void) | undefined
      const staged = (play: () => void) => {
        cues = []
        const { point, heading, crashRng } = drive, spot = { point, direction: [Math.cos(heading), Math.sin(heading)] as TrackPoint }
        take = () => {
          clearLab?.()
          setDown(spot)
          mendBody()
          drive.crashRng = crashRng
          cues = []
          play()
        }
        play()
      }
      // Everything that a combo needs, and the crash that brings it about.
      const comboStages: Record<CrashComboId, () => void> = {
        // A row that leads away from the car, or it would drive through it.
        bowling() {
          settle(17, 0, false, 2)
          plant(7, -.1)
          for (let i = 0; i < 6; i++) plant(16.5 + 1.9 * i, 2.2 + .3 * i)
        },
        dominoes() {
          settle(25, 0, false, 3)
          plant(8, -.4, 'lamppost')
          plant(23, 3.6, 'tallLamp')
          plant(28.5, 3.8, 'youngTree')
          plant(32, 3.9, 'sign')
          plant(34, 4, 'bollard')
        },
        pinball() {
          settle(20, 0, false, 3)
          for (const [ahead, right, turn] of chicane) plantWall(ahead, right, turn)
        },
        runaway() {
          settle(21, 0, false, 3)
          plant(27, 1.6, 'sign')
          later(.35, () => inflict(drive, harmBit.lostWheel, { ...placeOf('front-right'), up: .5, tier: 'crash', seed: 1 + Math.floor(1e6 * Math.random()) }))
        },
        // A gentle blow bends the sign, and then the car dies in front of it.
        encore() {
          settle(5, 0, false, 1)
          drive.crashPlan = outcomeBit('sign', 'lean')
          plant(3.4, .7, 'sign')
          later(1.1, () => {
            wreckAgain('wheels', endingBit.hubcap)
          })
        },
        // Against a low obstacle that holds, so that nothing stands in the way of what comes back.
        boomerang() {
          settle(25, 0, false, 3)
          plant(8, .1, 'tree')
          drive.crashPlan = outcomeBit('tree', 'strip')
          drive.wreck.plan = endingBit.ticking
          drive.harm.parts.bonnet.state = 'loose'
          const thrown = () => { if (drive.contactCount && drive.harm.parts.bonnet.state !== 'gone' && drive.touchAge < 1) dropPart(drive.harm, 'bonnet'); else if (!drive.contactCount) later(.01, thrown) }
          thrown()
        },
        christmasTree() {
          settle(42, 0, false, 4)
          plant(13, .1, 'lamppost')
          drive.crashPlan = outcomeBit('lamppost', 'drop')
          drive.wreck.plan = endingBit.ticking
        },
        convertible() {
          const { zone, kmh } = stuntStages.roof, stage = stageImpact(zone, kmh, bollardSize.radius)
          settle(stage.speed, 0, false, cruise(stage.speed))
          for (let pane = 0; pane < 6; pane++) burstWindow(drive.harm, pane)
          drive.flight.plan = 'roof'
          drive.wreck.plan = endingBit.ticking
          plant(stage.ahead, stage.right)
        },
        // What has just been knocked over lies around a car that is about to go.
        chainReaction() {
          const places = [[4.6, 2.6, 'bollard'], [3.2, -3.4, 'bollard'], [-1, 4.4, 'sign'], [-3.5, -3.6, 'bollard'], [5.4, -1, 'sign'], [1.5, -7.5, 'youngTree'], [6.5, 5.5, 'lamppost']] as const
          for (const [ahead, right, kind] of places) plant(ahead, right, kind)
          for (const { id } of planted.slice(0, 5)) knockOver(drive, obstacles.get(id)!, Math.cos(drive.heading), Math.sin(drive.heading), 3)
          for (const body of drive.loose) body.order = 1
          later(1.4, () => wreckAgain('wheels', endingBit.lateBlast))
        },
        lastStraw() {
          drive.pilot.plan = driverBit.kick
          wreckAgain('wheels', endingBit.ticking)
        },
        softLanding() {
          settle(39, 0, false, 4)
          plant(14, .1, 'tree')
          plantHedge(24, .6)
          drive.pilot.plan = driverBit.throwAhead
          drive.wreck.plan = endingBit.ticking
        },
        buriedTwice() {
          const face = wallFor('wall')
          if (!face) return
          setDown(stageWall(face, 90, 160, .16, .3))
          const speed = 160 / 3.6
          settle(speed, 0, false, cruise(speed))
          Object.assign(drive, { vx: speed * Math.cos(drive.heading), vz: speed * Math.sin(drive.heading), crashPlan: outcomeBit('wall', 'embed') })
          drive.wreck.plan = endingBit.buried
        },
      }
      // Any crash will do for most of the touches, so these are plain ones.
      const strike = (kind: 'bollard' | 'tree' | 'lamppost', kmh: number, right: number, plan = 0) => {
        settle(kmh / 3.6, 0, false, cruise(kmh / 3.6))
        drive.crashPlan = plan
        plant(9, right, kind)
      }
      const touchStages: Record<CrashTouchId, () => void> = {
        plate: () => strike('tree', 75, .1, outcomeBit('tree', 'strip')),
        wiper: () => strike('tree', 45, .1, outcomeBit('tree', 'strip')),
        birds: () => strike('tree', 60, .3, outcomeBit('tree', 'strip')),
        alarm: () => strike('lamppost', 40, .1, outcomeBit('lamppost', 'hold')),
        nut: () => strike('lamppost', 45, .6, outcomeBit('lamppost', 'hold')),
        trickle() {
          settle(13, 0, false, 2)
          plantWall(12, 2.6, 78)
        },
      }
      // Lay the car down as a wreck, with the combo still in force.
      const wreckAgain = (rest: Rest, plan: number) => {
        settle(0, 0, false, 1)
        const { plan: kept } = drive.crashCombos
        wreckHere(drive, rest, plan)
        drive.crashCombos.plan = kept
      }
      const plantHedge = (ahead: number, right: number) => {
        const { point: [x, z], heading } = drive, dx = Math.cos(heading), dz = Math.sin(heading), half = 2.4
        const px = x + ahead * dx - right * dz, pz = z + ahead * dz + right * dx, base = surface(px, pz)
        const model = new THREE.Mesh(new THREE.BoxGeometry(2 * half, 1.05, .8).translate(0, .5, 0), new THREE.MeshLambertMaterial({ color: 0x5d7a3c }))
        model.position.set(px, base, pz)
        model.rotation.y = -heading - Math.PI / 2
        model.castShadow = model.receiveShadow = true
        map.scene.add(model)
        map.refreshShadows()
        planted.push({ id: obstacles.add({ kind: 'hedge', at: [px + half * dz, pz - half * dx], to: [px - half * dz, pz + half * dx], radius: .4, base, bottom: 0, top: 1.05 }), model })
      }
      const outcomeBit = (kind: 'wall' | 'lamppost' | 'sign' | 'tree', name: OutcomeId) => (kinds[kind].outcomes as readonly Outcome[]).find(({ id }) => id === name)!.bit
      // Metres ahead and to the right of the car, and the degrees by which each wall stands across its way.
      const chicane = [[12, 2.3, 24], [24, -4.2, 2], [34, -1.4, 22], [45, -6.6, 0]] as const
      const plaster = new THREE.MeshLambertMaterial({ color: 0xe9dcc3 })
      const plantWall = (ahead: number, right: number, degrees: number) => {
        const { point: [x, z], heading } = drive, dx = Math.cos(heading), dz = Math.sin(heading), way = heading - degrees * Math.PI / 180, half = 4
        const px = x + ahead * dx - right * dz, pz = z + ahead * dz + right * dx, base = surface(px, pz)
        const model = new THREE.Mesh(new THREE.BoxGeometry(2 * half, 2.6, .3).translate(0, 1.2, 0), plaster)
        model.position.set(px, base, pz)
        model.rotation.y = -way
        model.castShadow = model.receiveShadow = true
        map.scene.add(model)
        map.refreshShadows()
        const ex = half * Math.cos(way), ez = half * Math.sin(way)
        planted.push({ id: obstacles.add({ kind: 'wall', at: [px - ex, pz - ez], to: [px + ex, pz + ez], radius: .15, base, bottom: 0, top: 2.5 }), model })
      }
      mountFailureLab(root, active, {
        forgetUser() {
          if (!player.forget(() => window.confirm("Forget this user? This will delete this driver's license and all their saved records."))) return
          dispose()
          window.location.reload()
        },
        crashCombo: id => staged(() => {
          clearLab?.()
          mendBody()
          drive.crashCombos.plan = crashComboBit[id]
          comboStages[id]()
        }),
        crashTouch: id => staged(() => {
          clearLab?.()
          mendBody()
          touchStages[id]()
          drive.crashTouches.plan = crashTouchBit[id]
          drive.crashCombos.plan = nothing
        }),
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
          settle(kmh / 3.6, 0, false, gear)
        },
        visitBollards() {
          const spot = approach(track.legs, map.bollards.filter(({ corridor }) => corridor === 'Palace approach'))
          if (spot) setDown(spot)
        },
        visitSurface(id) {
          const spot = besideSurface(track.legs, terrain, id)
          if (spot) setDown(spot)
        },
        visitKerb(angle) {
          const spot = facingKerb(map.kerbs, terrain, angle, drive.point)
          if (spot) setDown(spot)
        },
        vault: kmh => staged(() => {
          settle(kmh / 3.6, 0, false, cruise(kmh / 3.6))
          // Nothing clears the row before the car gets there.
          drive.crashCombos.plan = nothing
          for (const { ahead, right } of stageRow(kmh, bollardSize.radius)) plant(ahead, right)
        }),
        stunt: id => staged(() => {
          const { zone, kmh } = stuntStages[id], stage = stageImpact(zone, kmh, bollardSize.radius)
          settle(stage.speed, 0, false, cruise(stage.speed))
          drive.flight.plan = id
          plant(stage.ahead, stage.right)
        }),
        // Slide sideways into a kerb.
        tripKerb(kmh) {
          const speed = kmh / 3.6, spot = facingKerb(map.kerbs, terrain, 70, drive.point, 3 + .12 * speed)
          if (!spot) return
          const way = Math.atan2(spot.direction[1], spot.direction[0]) - 1.2
          setDown({ point: spot.point, direction: [Math.cos(way), Math.sin(way)] })
          settle(speed, 1.2, false, 0)
          Object.assign(drive, { vx: speed * spot.direction[0], vz: speed * spot.direction[1] })
        },
        visitPost(kind) {
          const found = [...posts.models.keys(), ...posts.drawn.keys()].map(id => obstacles.get(id)!).filter(post => post.kind === kind && !drive.gone.includes(post.id))
          const spot = facingPost(found, road, clearSight, drive.point)
          if (spot) setDown(spot)
        },
        impact: (zone, kmh, plan = 0, kind = 'bollard') => staged(() => {
          const stage = stageImpact(zone, kmh, radiusOf(kind))
          const forward = !stage.reverse && !stage.sideslip
          settle(stage.speed, stage.sideslip, stage.reverse, forward ? cruise(stage.speed) : 0)
          drive.crashPlan = plan
          plant(stage.ahead, stage.right, kind)
        }),
        visitWall(kind) {
          const face = wallFor(kind)
          if (face) setDown(stageWall(face, kind === 'wall' ? 30 : 60, 60, .25, kind === 'wall' ? .8 : .15))
        },
        hitWall: (kind, angle, kmh, plan = 0) => staged(() => {
          const face = wallFor(kind)
          if (!face) return
          // The bridge has no room for a long run.
          setDown(stageWall(face, angle, kmh, kind === 'wall' ? .16 : .25, kind === 'wall' ? .3 : Math.min(.3, 9 / kmh)))
          const speed = kmh / 3.6
          settle(speed, 0, false, cruise(speed))
          Object.assign(drive, { vx: speed * Math.cos(drive.heading), vz: speed * Math.sin(drive.heading), crashPlan: plan })
        }),
        harm(mask, zone) {
          inflict(drive, mask, { ...placeOf(zone), up: .55, tier: 'crash', seed: crypto.getRandomValues(new Uint32Array(1))[0] })
        },
        repairBody: mendBody,
        // Lay the car down where it is, as if a crash had just left it there.
        wreckHere(rest, plan) {
          if (drive.wreck.crashes || drive.wreck.rest) mendBody()
          if (drive.flight.flying) rightCar()
          if (rest === 'embedded') {
            const face = wallFor('wall')
            if (!face) return
            setDown(stageWall(face, 90, 0, .16, 0))
          }
          settle(0, 0, false, 1)
          wreckHere(drive, rest, plan)
          const seed = crypto.getRandomValues(new Uint32Array(1))[0], front = rest === 'wheels' || rest === 'embedded'
          inflict(drive, drawHarm({ zone: front ? 'front' : 'left', band: 'body', top: 1.2, tier: 'wreck', seed }) & ~harmBit.lostWheel, { ...placeOf(front ? 'front' : 'left'), up: .6, tier: 'wreck', seed })
          lastPose = capturePose(drive)
        },
        showColliders: colliders.show,
        direct(on) { director.enabled = on },
        replay(angle) {
          director.plan = angle
          take?.()
          return take !== undefined
        },
        angle: () => director.angle,
        slowTo(depth) { director.depth = depth },
        hideDriver(on) { driver.hidden = on },
        seatDriver: () => seatPilot(drive),
        rightCar,
        // Pull it back out of the wall it is stuck in.
        freeCar() {
          if (!drive.pinned) return
          const back = 2
          drive.point = [drive.point[0] - back * Math.cos(drive.heading), drive.point[1] - back * Math.sin(drive.heading)]
          rightCar()
        },
        repair,
        boom: effects.boom,
        openOptions: () => showOptions('sound', true),
        aiDrive(on) {
          ai.enable(on)
          manual = !on
          if (on) eligible = false
          shiftJudge.reset()
          // The lever of the player goes on from the gear that the car is in.
          selectedGear = drive.gear
        },
        ghost(on) { ghostEnabled = on; ghost.enable(on) },
        aiFinish: () => ai.finish === undefined ? undefined : formatTime(ai.finish),
        stats: () => ({ particles: particles.stats().live, debris: debris.stats().live, calls: view.info.render.calls }),
      })
    }

    orbit()
    if (import.meta.env.DEV) {
      const query = new URLSearchParams(location.search)
      if (query.has('photo')) {
        const { photographCharacter } = await import('./dev/character-photo.ts')
        active.throwIfAborted()
        photographCharacter(query, starter, camera, course.start.direction)
        phase = 'photo'
      }
    }
    map.update(camera.position.x, camera.position.y, camera.position.z)
    // The first map update aims the sun.
    lightParticles()
    await map.whenReady(650)
    active.throwIfAborted()
    draw()
    ready = true
    if (phase !== 'photo') {
      if (player.profile) showModes(true)
      else showDriverLicense(root, active, (nickname, plate) => {
        personalizeCar(player.register(nickname, plate).plate)
        showModes(true)
      })
    }
    frame = requestAnimationFrame(render)
    return () => dispose()
  } catch (error) {
    dispose()
    throw error
  }
}
