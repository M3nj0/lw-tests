// Shows what is wrong with the wheels: the smoke of a wing on a tyre, a flat that goes to pieces, sparks from a bare rim or a brake disc,
// and the wheel that rolls away. Presentation only. The simulation decides all of it.
import * as THREE from 'three'
import type { LineOfSight } from './collision.ts'
import type { Drive } from './course.ts'
import type { Limb } from './damage.ts'
import type { Debris } from './debris.ts'
import { createGroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import { createProps } from './props.ts'

export type WheelState = 'whole' | 'flat' | 'rim' | 'lost'
export type LimpingCar = {
  group: THREE.Object3D
  anchor(point: readonly [number, number, number], target: THREE.Vector3): THREE.Vector3
  setWheel(index: number, state: WheelState): void
  copyWheel(index: number): THREE.Mesh
  mendWheels(): void
}
export type WheelSound = {
  clang(level: number): void
  knock(level: number): void
  thud(level: number): void
  pop(strength: number): void
  hold(voice: 'howl' | 'rim', level: number): void
}

// The road where bare metal has ploughed it: a pale scar with a dark middle, for the rest of the run.
const createGouge = () => createGroundRibbon({
  capacity: 1400, lifetime: 900, fade: 5,
  fragment: `
      float side = abs(tread.x);
      float line = fract(sin(floor((tread.x + 1.0) * 5.0) * 12.9898) * 43758.5453);
      float grain = fract(sin(dot(floor(road * 28.0), vec2(12.9898, 78.233))) * 43758.5453);
      float alpha = tread.y * (1.0 - smoothstep(0.6, 1.0, side)) * (0.45 + 0.4 * line) * (0.75 + 0.25 * grain);
      gl_FragColor = vec4(mix(vec3(0.03, 0.028, 0.026), vec3(0.42, 0.39, 0.35), smoothstep(0.1, 0.5, line)), alpha);`,
})

const stateOf = ({ lost, rim, flat }: Limb): WheelState => lost ? 'lost' : rim ? 'rim' : flat ? 'flat' : 'whole'
const places = [-1.22, 1.22].flatMap(z => [-.754, .754].map(x => ({ x, z })))

export function createLimpingWheels({ car, scene, ground, particles, debris, sound, sight, random = Math.random }: {
  car: LimpingCar
  scene: THREE.Object3D
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: WheelSound
  sight?: LineOfSight                     // what a thrown part cannot pass
  random?: () => number
}) {
  const props = createProps(ground, 4, sight), thrown: THREE.Mesh[] = [], spot = new THREE.Vector3(), way = new THREE.Vector3()
  const shown: WheelState[] = places.map(() => 'whole'), beats = places.map(() => 0)
  const gouge = createGouge()
  const levels = { howl: 0, rim: 0 }
  let runaway: THREE.Mesh | undefined, hops = 0, falling = 0
  let smoke = 0, sparks = 0, shreds = 0, touched = false
  const spread = (reach: number) => (random() * 2 - 1) * reach

  function hold(voice: 'howl' | 'rim', level: number) {
    if (level || levels[voice]) sound.hold(voice, level)
    levels[voice] = level
  }

  function strips(drive: Drive, index: number, count: number) {
    const { x, z } = places[index], at = car.anchor([x, .2, z], spot)
    for (let i = 0; i < count; i++) {
      debris.throw({ x: at.x + spread(.15), y: at.y + .1 * random(), z: at.z + spread(.15), vx: .5 * drive.vx + spread(2), vy: 1.5 + 3 * random(), vz: .5 * drive.vz + spread(2), part: 'treadStrip', spin: 16, life: 20 })
    }
  }

  function change(drive: Drive, index: number, state: WheelState) {
    const { x, z } = places[index], at = car.anchor([x, .25, z], spot)
    if (state === 'flat') {
      sound.pop(1.4)
      for (let i = 0; i < 12; i++) particles.emit({ x: at.x, y: at.y, z: at.z, vx: .7 * drive.vx + spread(3), vy: .4 + random(), vz: .7 * drive.vz + spread(3), r: .7, g: .68, b: .64, alpha: .5, size: .2, grow: .9, life: .5 + .5 * random(), drag: 3 })
    } else if (state === 'rim') {
      strips(drive, index, 9)
      sound.thud(.6)
      sound.clang(.5)
    } else if (state === 'lost') {
      const mesh = car.copyWheel(index), side = Math.sign(x)
      thrown.push(mesh)
      scene.add(mesh)
      if (drive.crashCombos?.wheel.index === index) {
        // The simulation knows where this one goes.
        runaway = mesh
        mesh.quaternion.identity()
        sound.clang(1)
        sound.thud(1)
        car.setWheel(index, state)
        return
      }
      way.set(side, 0, 0).transformDirection(car.group.matrixWorld)
      // An explosion throws it further.
      const fling = Math.min(1.7, Math.max(1, drive.wreck?.fling ?? 1)), out = fling * (2.2 + 1.6 * random()), keep = .96
      props.launch(mesh, scene, { vx: keep * drive.vx + out * way.x, vy: fling * (3 + 2 * random()), vz: keep * drive.vz + out * way.z, spin: [-drive.forwardSpeed / .34, 0, 0], radius: .34, rolls: 3 + 2 * random(), flat: { axis: [1, 0, 0], half: .14 } })
      sound.clang(1)
      sound.thud(1)
    }
    car.setWheel(index, state)
  }

  function clearThrown() {
    props.clear()
    runaway = undefined
    hops = falling = 0
    for (const mesh of thrown) mesh.removeFromParent()
    thrown.length = 0
  }

  // The wheel that goes its own way, with a puff wherever it touches down.
  function chase({ crashCombos: { wheel: { x, y, z, vx, vy, vz, way: heading, tilt, turned } } }: Drive) {
    if (!runaway) return
    runaway.position.set(x, y, z)
    // Its axle is its own X, across the way that it rolls.
    runaway.rotation.set(-turned, -Math.PI / 2 - heading, tilt, 'YZX')
    if (falling < -1 && vy >= 0) {
      const force = Math.min(1, -falling / 5)
      if (++hops < 12) sound.thud(.15 + .5 * force)
      for (let i = 0; i < 3 + 6 * force; i++) particles.emit({ x, y: y - .3, z, vx: .3 * vx + spread(1), vy: .4 + .7 * random(), vz: .3 * vz + spread(1), r: .62, g: .55, b: .44, alpha: .6, size: .2, grow: .8 + .6 * random(), life: .6 + .4 * random(), drag: 2.4 })
    }
    falling = vy
  }

  // Sparks from metal on the road, thrown back and up by the speed.
  function grind(drive: Drive, index: number, fan: number, rate: number, seconds: number) {
    const { x, z } = places[index], at = car.anchor([x, .03, z + .1], spot), { speed } = drive
    sparks += seconds * rate * Math.min(1, speed / 14)
    for (; sparks >= 1; sparks--) {
      const hot = random(), back = .15 + .5 * random()
      particles.emit({
        x: at.x + spread(.08), y: at.y, z: at.z + spread(.08), vx: back * drive.vx + spread(fan), vy: .5 + fan * 1.5 * random() ** 2, vz: back * drive.vz + spread(fan),
        shape: 1, glow: 1, r: 1, g: .5 + .4 * hot, b: .12 + .35 * hot, alpha: 1, size: .05, grow: .015, life: .3 + .6 * random(), lift: -8, drag: .5,
      })
    }
  }

  // Metal on the road leaves a scar behind the wheel that is gone.
  function plough(drive: Drive, index: number, wide: number) {
    const { x, z } = places[index], at = car.anchor([x, .03, z + .1], spot), side = wide / (drive.speed || 1), wx = -drive.vz * side, wz = drive.vx * side
    const left = ground(at.x - wx, at.z - wz), right = ground(at.x + wx, at.z + wz)
    if (!Number.isFinite(left + right) || left === -50 || right === -50) return gouge.lift(index)
    gouge.lay(index, at.x - wx, left + .016, at.z - wz, at.x + wx, right + .016, at.z + wz, .9)
  }

  return {
    marks: gouge.mesh,                    // the scars, for the scene
    dispose() {
      clearThrown()
      gouge.dispose()
    },
    reset() {
      if (!touched) return
      touched = false
      clearThrown()
      gouge.clear()
      shown.fill('whole')
      car.mendWheels()
      hold('howl', 0)
      hold('rim', 0)
      smoke = sparks = shreds = 0
    },
    // Once per tick.
    observe(drive: Drive) {
      if (!drive.harm.lame) return
      touched = true
      for (let i = 0; i < 4; i++) {
        const state = stateOf(drive.harm.limbs[i])
        if (state === shown[i]) continue
        shown[i] = state
        change(drive, i, state)
      }
    },
    render(drive: Drive, seconds: number) {
      if (seconds <= 0 || !touched) return
      if (thrown.length) props.update(seconds, (_x, _y, _z, speed) => sound.thud(Math.min(.8, .14 * speed)))
      chase(drive)
      const { harm: { limbs }, speed } = drive, rolling = !drive.airborne && !drive.flight.flying && speed > 1
      let howl = 0, rim = 0
      gouge.advance(seconds)
      for (let i = 0; i < 4 && rolling; i++) {
        const { jam, flat, rim: bare, lost } = limbs[i], { x, z } = places[i], pace = Math.min(1, speed / 16)
        if (lost || bare) {
          rim = Math.max(rim, (lost ? 1 : .6) * (.2 + .8 * pace))
          grind(drive, i, lost ? 3 : 1.4, lost ? 420 : 110, seconds)
          plough(drive, i, lost ? .1 : .06)
          continue
        }
        if (jam) {
          howl = Math.max(howl, .25 + .75 * pace)
          smoke += seconds * (12 + 34 * pace)
          const at = car.anchor([1.08 * x, .7, z + .12], spot)
          for (; smoke >= 1; smoke--) {
            const grey = .34 + .16 * random()
            particles.emit({
              x: at.x + spread(.1), y: at.y + spread(.05), z: at.z + spread(.16), vx: .55 * drive.vx + spread(.5), vy: .7 + .8 * random(), vz: .55 * drive.vz + spread(.5),
              r: grey, g: grey, b: 1.12 * grey, alpha: .6, size: .24, grow: 1.5 + .8 * random(), life: 1 + .8 * random(), drag: 1.8, lift: .7, spin: spread(1),
            })
          }
          if (random() < seconds * 3) strips(drive, i, 1)
        }
        if (!flat) continue
        // The slack tyre slaps the road once a turn, and leaves bits of itself.
        beats[i] += seconds * speed / 2.1
        if (beats[i] >= 1) {
          beats[i] %= 1
          if (speed < 24 || random() < .5) sound.thud(.12 + .1 * pace)
        }
        shreds += seconds * 2.5 * pace
        for (; shreds >= 1; shreds--) strips(drive, i, 1)
      }
      if (!rolling) for (let i = 0; i < 4; i++) gouge.lift(i)
      hold('howl', howl)
      hold('rim', rim)
    },
  }
}
