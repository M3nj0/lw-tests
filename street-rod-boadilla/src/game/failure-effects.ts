import * as THREE from 'three'
import { comboShows } from './combo-shows.ts'
import { combosIn, comboSlot } from './combos.ts'
import type { Debris } from './debris.ts'
import type { Drive } from './course.ts'
import { extraShows } from './extra-shows.ts'
import { extraSlot, extrasIn } from './extras.ts'
import { bit, catalogue, failureParam } from './failure.ts'
import { explode, shows, type FailureCamera, type FailureCar, type FailureSound, type Show, type ShowContext } from './failure-shows.ts'
import type { Fireballs } from './fireball.ts'
import type { Flash } from './flash.ts'
import type { GroundDecals } from './ground-decals.ts'
import type { GroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import type { Props } from './props.ts'

// Presentation only. It watches the drive for new outcomes and plays one show for each.
export function createFailureEffects({
  particles, debris, props, oil, fire, fireballs, decals, flash, scene, ground, sound, car, camera, random = Math.random,
}: {
  particles: Pick<Particles, 'emit' | 'stats'>
  debris: Pick<Debris, 'throw' | 'update' | 'clear'>
  props: Pick<Props, 'launch' | 'release' | 'update' | 'clear'>
  oil: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fire: Pick<GroundRibbon, 'lay' | 'lift' | 'advance' | 'clear'>
  fireballs: Pick<Fireballs, 'ignite' | 'advance' | 'clear'>
  decals: Pick<GroundDecals, 'stamp' | 'advance' | 'clear'>
  flash: Pick<Flash, 'flash' | 'advance' | 'clear'>
  scene: THREE.Object3D
  ground(x: number, z: number): number
  sound: FailureSound
  car: FailureCar
  camera: FailureCamera
  random?: () => number
}) {
  const outlets = [new THREE.Vector3(), new THREE.Vector3()] as const
  // Shows share these three lasting sounds. The loudest request of each frame wins.
  const wanted: Partial<Record<'steam' | 'scrape' | 'fire', number>> = {}
  const want = (name: keyof typeof wanted) => (level: number) => { wanted[name] = Math.max(wanted[name] ?? 0, level) }
  const mixed: FailureSound = { ...sound, steam: want('steam'), scrape: want('scrape'), fire: want('fire') }
  function mix() {
    for (const name of ['steam', 'scrape', 'fire'] as const) {
      const level = wanted[name]
      if (level !== undefined) sound[name](level)
      wanted[name] = undefined
    }
  }
  const backward = new THREE.Vector3()
  const running: { show: Show; context: ShowContext; age: number }[] = []
  let seen = 0, seenCombos = 0, cylinders = 4, reducedMotion = false, tickRest = 0

  // Above 1,100 live particles the lasting smoke and fire thin out, down to a quarter, so bursts always find room.
  const burnt = new Map<unknown, number>()
  let room = 1, credit = 0
  const stream: ShowContext['stream'] = {
    emit(particle) {
      credit += room
      if (credit < 1) return
      credit -= 1
      particles.emit(particle)
    },
  }

  function aim() {
    outlets.forEach((outlet, i) => car.tailpipe(i, outlet, backward))
  }

  // Combos take their fixed details from slots of their own, after the outcomes.
  function begin(drive: Drive, show: Show | undefined, index: number) {
    if (!show) return
    const { failureSeed: seed, failureSeverity: severity } = drive
    const context: ShowContext = {
      drive, severity, param: slot => failureParam(seed, index, slot),
      flash: { flash: (strength: number) => { if (!reducedMotion) flash.flash(strength) } },
      particles, stream, burnt, debris, props, oil, fire, fireballs, decals, scene, ground, sound: mixed, car, outlets, backward, reduced: reducedMotion, random,
      beat: beat => camera.direct(beat, .5 + .5 * severity),
      shake: (shake, shakeHold = 0) => camera.direct({ shake, shakeHold }),
      side: failureParam(seed, index, 7) < .5 ? -1 : 1,
    }
    show.start?.(context)
    if (show.frame) running.push({ show, context, age: 0 })
  }

  // Parts strike sparks from the road. The ticks are rationed, so a shower of parts does not turn into noise.
  function bounce(x: number, y: number, z: number, speed: number, heavy = false) {
    if (speed > 3 || heavy) for (let i = heavy ? 12 : 3; i > 0; i--) particles.emit({
      x, y, z, vx: (random() * 2 - 1) * 3, vy: 1 + 2 * random(), vz: (random() * 2 - 1) * 3,
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .02, grow: .02, life: .2 + .2 * random(), drag: .6, lift: -9.8,
    })
    if (heavy) {
      sound.clang(Math.min(1, speed / 6))
      sound.bang({ crack: 0, thump: Math.min(1, speed / 6), decay: .08 })
      return
    }
    if (tickRest > 0) return
    tickRest = 1 / 12
    sound.tick(Math.min(1, speed / 8))
  }

  return {
    // An explosion without a failure, to compare the strengths in the lab.
    boom(strength: number) {
      explode({ sound, beat: camera.direct, shake: (shake, shakeHold) => camera.direct({ shake, shakeHold }) }, strength)
    },
    observe(drive: Drive) {
      let fresh = drive.failures & ~seen
      // A limping engine can lose another cylinder. The outcome is the same one again.
      if (drive.cylinders < cylinders) fresh |= drive.failures & bit.limp
      cylinders = drive.cylinders
      const combos = combosIn(drive.combos & ~seenCombos)
      if (!fresh && !combos.length) return
      seen |= fresh
      seenCombos |= drive.combos
      aim()
      const replaced = combos.reduce((mask, combo) => mask | combo.replaces, 0)
      for (const outcome of catalogue) if (fresh & outcome.bit & ~replaced) begin(drive, shows[outcome.id], outcome.index)
      for (const combo of combos) begin(drive, comboShows[combo.id], comboSlot + combo.index)
      if (fresh) for (const extra of extrasIn(drive.extras)) begin(drive, extraShows[extra.id], extraSlot + extra.index)
    },
    render(drive: Drive, seconds: number, reduced: boolean) {
      reducedMotion = reduced
      tickRest -= seconds
      debris.update(seconds, bounce)
      props.update(seconds, bounce)
      fireballs.advance(seconds)
      decals.advance(seconds)
      flash.advance(seconds, reduced)
      oil.advance(seconds)
      fire.advance(seconds)
      if (!running.length) return
      room = Math.max(.25, Math.min(1, (1800 - particles.stats().live) / 700))
      burnt.clear()
      aim()
      // In the order they started, so a combo has the last word over its ingredients.
      for (let i = 0; i < running.length;) {
        const entry = running[i]
        entry.age += seconds
        entry.context.drive = drive
        entry.context.reduced = reduced
        if (entry.show.frame!(entry.context, entry.age, seconds)) i++
        else running.splice(i, 1)
      }
      mix()
    },
    reset() {
      running.length = 0
      seen = seenCombos = 0
      cylinders = 4
      debris.clear()
      props.clear()
      fireballs.clear()
      decals.clear()
      flash.clear()
      oil.clear()
      fire.clear()
      for (const name of ['steam', 'scrape', 'fire'] as const) wanted[name] = undefined
      sound.steam(0)
      sound.scrape(0)
      sound.fire(0)
      car.restore()
    },
    get running() { return running.length },
  }
}
