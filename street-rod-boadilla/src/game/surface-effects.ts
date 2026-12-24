import * as THREE from 'three'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { createGroundRibbon, type GroundRibbon } from './ground-ribbon.ts'
import type { Particles } from './particles.ts'
import { surfaces, type SurfaceId } from './surfaces.ts'

// Metres between the joints of the paving that a wheel can be heard to cross.
const slab = 3
const wide = .13                          // half the width of a track
const missing = -50

// Broken noise along a track, shared by both kinds.
const grainNoise = `
  vec3 q = fract(floor(road * 24.0).xyx * 0.1031);
  q += dot(q, q.yzx + 33.33);
  float n = fract((q.x + q.y) * q.z);
  float side = abs(tread.x);`

// Tracks stay for the whole run. Only a drive of more than a kilometre off the road reuses the oldest.
const lasting = { capacity: 16000, lifetime: 1e5, fade: 100, spacing: .35 }

// The wheels push the weathered top aside and leave the pale gravel below, with a darker rim.
function gravelTracks() {
  return createGroundRibbon({
    ...lasting,
    fragment: `${grainNoise}
      float rim = smoothstep(0.62, 0.8, side) * (1.0 - smoothstep(0.86, 1.0, side));
      vec3 color = mix(vec3(0.7, 0.53, 0.37) * (0.85 + 0.3 * n), vec3(0.15, 0.12, 0.085), 0.8 * rim);
      gl_FragColor = vec4(color, tread.y * 0.75 * (1.0 - smoothstep(0.75 + 0.25 * n, 1.0, side)));`,
  })
}

// Torn turf shows the soil under it.
function grassTracks() {
  return createGroundRibbon({
    ...lasting,
    fragment: `${grainNoise}
      vec3 color = mix(vec3(0.075, 0.042, 0.02), vec3(0.15, 0.09, 0.045), n);
      gl_FragColor = vec4(color, tread.y * (1.0 - smoothstep(0.45 + 0.5 * n, 1.0, side)));`,
  })
}

export type SurfaceSound = {
  roll(stone: number, gravel: number, grass: number): void  // lasting levels, 0 to 1
  joint(level: number): void
  kerb(level: number): void
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

// Presentation only: what each kind of ground throws up, keeps and sounds like. It never writes the drive.
export function createSurfaceEffects({ particles, debris, sound, camera, random = Math.random }: {
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw' | 'stats'>
  sound: SurfaceSound
  camera: { tremble(level: number): void; direct(beat: Beat, scale?: number): void }
  random?: () => number
}) {
  const group = new THREE.Group()
  group.name = 'Wheel tracks'
  const tracks: Partial<Record<SurfaceId, GroundRibbon>> = { gravel: gravelTracks(), grass: grassTracks() }
  for (const ribbon of Object.values(tracks)) group.add(ribbon.mesh)
  // What each wheel still has to throw: fine stuff and lumps.
  const fine = [0, 0, 0, 0], lumps = [0, 0, 0, 0]
  let rolled = 0, sounding = false, mounted = 0, tilt = 0
  const spread = (reach: number) => (random() * 2 - 1) * reach

  function lay(drive: Drive, i: number, cos: number, sin: number) {
    const { ahead, right, surface, skid, contact, recovering } = drive.wheels[i], { id } = surfaces[surface]
    const on = contact && !recovering && drive.speed > .3 ? tracks[id] : undefined
    for (const ribbon of Object.values(tracks)) if (ribbon !== on) ribbon.lift(i)
    if (!on) return
    const x = drive.point[0] + ahead * cos - right * sin, z = drive.point[1] + ahead * sin + right * cos
    const yaw = drive.heading - (ahead > 0 ? drive.steering : 0), half = wide * (1 + .25 * skid)
    const wx = -half * Math.sin(yaw), wz = half * Math.cos(yaw)
    const left = drive.ground(x - wx, z - wz), rightY = drive.ground(x + wx, z + wz)
    if (!Number.isFinite(left + rightY) || left === missing || rightY === missing) return on.lift(i)
    on.lay(i, x - wx, left + .014, z - wz, x + wx, rightY + .014, z + wz, .75 + .25 * skid)
  }

  // Stones, blades and soil leave the back of the tyre in a fan. They keep part of the speed of the car, or they
  // would pass under the camera before they rise into the picture.
  function throwUp(drive: Drive, i: number, id: SurfaceId, seconds: number, cos: number, sin: number) {
    const { ahead, right, skid } = drive.wheels[i], { speed } = drive
    const pace = clamp((speed - 1.5) / 18), work = pace * (.45 + .55 * skid) + .35 * skid * clamp(speed / 5)
    const rate = id === 'gravel' ? 110 * work : id === 'grass' ? 85 * work : id === 'paving' ? 7 * pace : 5 * pace
    fine[i] = Math.min(9, fine[i] + rate * seconds)
    const x = drive.point[0] + (ahead - .3) * cos - right * sin, z = drive.point[1] + (ahead - .3) * sin + right * cos
    const y = drive.bodyY + .06, out = Math.sign(right)
    for (; fine[i] >= 1; fine[i]--) {
      const aside = out * (.4 + 1.6 * random()) + spread(.6), keep = .3 + .4 * random()
      const vx = keep * drive.vx - aside * sin, vz = keep * drive.vz + aside * cos
      if (id === 'stone' || id === 'paving') {
        const pale = id === 'paving' ? .62 : .5
        particles.emit({
          x, y, z, vx, vy: .3 + .4 * random(), vz, r: pale, g: .93 * pale, b: .8 * pale, alpha: id === 'paving' ? .45 : .32,
          size: .25, grow: 1.3 + .5 * random(), life: .7 + .5 * random(), drag: 1.8,
        })
        continue
      }
      const gravel = id === 'gravel', shade = .7 + .5 * random()
      if (random() < (gravel ? .3 : .22)) particles.emit({
        x, y, z, vx, vy: .5 + 1.1 * random(), vz, alpha: gravel ? .8 : .6,
        r: gravel ? .6 : .2, g: gravel ? .53 : .135, b: gravel ? .4 : .07,
        size: .35, grow: (gravel ? 2 : 1.3) + .8 * random(), life: .8 + .6 * random(), drag: 1.6, lift: -.1,
      })
      else {
        const up = (2 + 3.6 * random()) * (.6 + .6 * work)
        // Stones are pale. Half of what grass throws is green.
        const green = !gravel && random() < .55
        particles.emit({
          x: x + spread(.08), y, z: z + spread(.08), vx, vy: up, vz, shape: 1, alpha: 1,
          r: shade * (gravel ? .6 : green ? .17 : .13), g: shade * (gravel ? .54 : green ? .27 : .075), b: shade * (gravel ? .43 : green ? .05 : .035),
          size: gravel ? .09 + .08 * random() : .08 + .08 * random(), grow: .07, life: .6 + .4 * random(), drag: .3, lift: -9.8,
        })
      }
    }
    if (id !== 'grass' && id !== 'gravel') return
    // Lumps only come out where the tyre digs in.
    lumps[i] += seconds * clamp(speed / 8) * (id === 'grass' ? 1.2 * pace + 9 * skid : 5 * skid)
    if (lumps[i] < 1) return
    lumps[i] = 0
    if (debris.stats().live > 60) return
    const aside = out * (.5 + 1.5 * random()), keep = .45 + .25 * random()
    debris.throw({
      x, y: y + .05, z, vx: keep * drive.vx - aside * sin, vy: 2.2 + 2.2 * random(), vz: keep * drive.vz + aside * cos,
      part: id === 'grass' ? 'turf' : 'graniteChip', spin: 5 + 9 * random(), life: 9 + 4 * random(),
    })
  }

  // An axle, or one wheel, runs over a kerb. The track crosses kerbs, so this must never look or sound like a crash:
  // a dull tap, and a picture that tilts by less than half a degree, up on the side that climbs.
  function mount({ kerbSpeed, speed, wheels }: Drive) {
    const force = clamp(.1 + kerbSpeed / 40 + speed / 90)
    tilt = 0
    if (speed < .5) return
    sound.kerb(force)
    const side = Math.sign(wheels.reduce((sum, { right, kerb }) => sum + right * kerb, 0)) || 1
    tilt = side * (.003 + .004 * force)
  }

  return {
    group,
    // Once a tick, so that no track has a gap and no joint goes missing.
    observe(drive: Drive, seconds: number) {
      const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading), before = rolled
      rolled += drive.speed * seconds
      if (drive.kerbCount !== mounted) {
        mounted = drive.kerbCount
        mount(drive)
      }
      // The tilt lasts while a wheel is on the kerb. Off it, the picture goes back to level.
      if (tilt && drive.wheels.some(({ kerb }) => kerb > 0)) camera.direct({ roll: tilt, attack: .04, hold: .05, release: .08, faint: true })
      else tilt = 0
      for (let i = 0; i < 4; i++) {
        lay(drive, i, cos, sin)
        const { ahead, right, surface, contact } = drive.wheels[i]
        if (right > 0 || !contact || surfaces[surface].id !== 'paving') continue
        if (Math.floor((rolled + ahead) / slab) !== Math.floor((before + ahead) / slab)) sound.joint(clamp(drive.speed / 14) * (ahead > 0 ? 1 : .75))
      }
    },
    render(drive: Drive, seconds: number) {
      let stone = 0, gravel = 0, grass = 0, paving = 0
      const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading)
      for (let i = 0; i < 4; i++) {
        const { surface, contact, load, skid } = drive.wheels[i], { id } = surfaces[surface]
        if (id === 'none' || id === 'asphalt' || !contact || !load) continue
        const level = .25 * clamp(drive.speed / 22)
        if (id === 'stone') stone += level
        else if (id === 'paving') paving += level
        else if (id === 'gravel') gravel += level + .12 * skid * clamp(drive.speed / 6)
        else grass += level + .08 * skid * clamp(drive.speed / 6)
        throwUp(drive, i, id, seconds, cos, sin)
      }
      const any = stone + gravel + grass > 0
      if (any || sounding) sound.roll(stone, clamp(gravel), clamp(grass))
      sounding = any
      camera.tremble(stone + .45 * paving + .7 * gravel + .4 * grass)
    },
    reset() {
      for (const ribbon of Object.values(tracks)) ribbon.clear()
      fine.fill(0)
      lumps.fill(0)
      rolled = mounted = tilt = 0
      if (sounding) sound.roll(0, 0, 0)
      sounding = false
      camera.tremble(0)
    },
    dispose() {
      group.removeFromParent()
      for (const ribbon of Object.values(tracks)) ribbon.dispose()
    },
  }
}
