// What the road and the car do to each other when the car comes down: dust, sparks, noise and scratches.
// Presentation only. It watches the drive and never writes it.
import { centre, toCar, toWorld, type Place } from './chassis.ts'
import type { Beat } from './chase.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import type { Particles } from './particles.ts'
import type { BangLevels } from './sound.ts'
import { surfaces } from './surfaces.ts'
import type { Graze } from '../rally-car.ts'

export type FlightSound = {
  knock(level: number): void
  thud(level: number): void
  bang(levels: BangLevels): void
  clang(level: number): void
  screech(level: number): void
}

const tick = 1 / 120
const clamp = (value: number) => Math.max(0, Math.min(1, value))

// A patch on a panel with a normal, whose lines run along a slide.
export function grazeAt(x: number, y: number, z: number, normalX: number, normalY: number, normalZ: number, slideX: number, slideY: number, slideZ: number,
  long: number, wide: number, depth: number, seed: number): Graze {
  const inward = slideX * normalX + slideY * normalY + slideZ * normalZ
  let wayX = slideX - inward * normalX, wayY = slideY - inward * normalY, wayZ = slideZ - inward * normalZ
  const length = Math.hypot(wayX, wayY, wayZ)
  if (length < .05) {
    // A blow without a slide. Any direction along the panel will do.
    const level = Math.hypot(normalX, normalZ)
    wayX = level > .1 ? -normalZ / level : 1
    wayY = 0
    wayZ = level > .1 ? normalX / level : 0
  } else {
    wayX /= length
    wayY /= length
    wayZ /= length
  }
  return { x, y, z, normalX, normalY, normalZ, wayX, wayY, wayZ, long, wide, depth, seed }
}

export function createFlightEffects({ car, particles, debris, sound, camera, random }: {
  car: { scratch(mark: Graze): unknown }
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: FlightSound
  camera: { direct(beat: Beat, scale?: number): void }
  random: () => number
}) {
  const place: Place = { x: 0, y: 0, z: 0 }, way: Place = { x: 0, y: 0, z: 0 }
  let aloft = false, slams = 0, rubbed = 0
  let quiet = 0                           // seconds until the next slam may be heard
  let screech = 0, heard = false          // level of the sliding metal
  const spread = (reach: number) => (random() * 2 - 1) * reach

  const soft = (drive: Drive, x: number, z: number) => surfaces[drive.terrain?.surfaceAt(x, z) ?? 0].loose

  function dust(x: number, y: number, z: number, count: number, vx: number, vz: number, up: number, wide: number, earthy: boolean, size: number) {
    for (let i = 0; i < count; i++) particles.emit({
      x: x + spread(.25), y: y + .1 * random(), z: z + spread(.25),
      vx: vx + spread(wide), vy: up * (.3 + .8 * random()), vz: vz + spread(wide),
      r: earthy ? .42 : .86, g: earthy ? .32 : .76, b: earthy ? .18 : .62, alpha: .75,
      size: .5 * size, grow: (1.5 + random()) * size, life: .9 + .9 * random(), drag: 2.4, lift: -.12,
    })
  }

  function sparks(x: number, y: number, z: number, count: number, vx: number, vz: number, wild: number) {
    for (let i = 0; i < count; i++) {
      const share = .15 + .6 * random()
      particles.emit({
        x: x + spread(.12), y: y + .03, z: z + spread(.12), vx: share * vx + spread(wild), vy: .6 + 3.2 * random(), vz: share * vz + spread(wild),
        shape: 1, glow: 1, r: 1, g: .74, b: .36, alpha: 1, size: .045, grow: .045, life: .3 + .5 * random(), drag: .5, lift: -9.8,
      })
    }
  }

  function clods(x: number, y: number, z: number, count: number, vx: number, vz: number, up: number) {
    for (let i = 0; i < count; i++) debris.throw({
      x: x + spread(.3), y: y + .1, z: z + spread(.3), vx: vx * (.2 + .5 * random()) + spread(1.6), vy: up * (.5 + .7 * random()), vz: vz * (.2 + .5 * random()) + spread(1.6),
      part: random() < .5 ? 'turf' : 'clod', spin: 5 + 9 * random(), life: 9 + 5 * random(),
    })
  }

  // It stands on its wheels again: the springs hit their stops and dust squirts out from all four tyres.
  function alight(drive: Drive) {
    const force = clamp((drive.landingSpeed - .8) / 7)
    if (!force) return
    sound.thud(.35 + .65 * force)
    if (force > .3) sound.bang({ crack: .3 * force, thump: 1.1 * force, decay: .07 + .05 * force })
    if (force > .45) sound.clang(.4 * force)
    camera.direct({ shake: .2 + .95 * force, rise: -.5 * force, hold: .1, attack: .04, release: .45 })
    const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading)
    for (const { ahead, right, height } of drive.wheels) {
      const x = drive.point[0] + ahead * cos - right * sin, z = drive.point[1] + ahead * sin + right * cos
      const out = Math.sign(right) * (1.5 + 2.5 * force), loose = soft(drive, x, z)
      dust(x, height, z, 3 + Math.round(6 * force), .45 * drive.vx - out * sin, .45 * drive.vz + out * cos, .7 + 1.2 * force, .8, loose, .7 + .4 * force)
      if (loose) clods(x, height, z, Math.round(3 * force), drive.vx, drive.vz, 2 + 2 * force)
    }
  }

  // A corner of the car strikes the ground.
  function slam(drive: Drive) {
    const { flight } = drive, { slam, slamX, slamY, slamZ } = flight, body = slamY > .2, force = clamp((slam - 1) / (body ? 7 : 9))
    const { x, y, z } = toWorld(drive, slamX, slamY, slamZ, place), loose = soft(drive, x, z)
    dust(x, y, z, 3 + Math.round(12 * force), .5 * drive.vx, .5 * drive.vz, .7 + 1.4 * force, .9 + force, loose, .7 + .5 * force)
    if (loose) clods(x, y, z, Math.round(7 * force), drive.vx, drive.vz, 2 + 2.5 * force)
    else if (body) sparks(x, y, z, 6 + Math.round(26 * force), drive.vx, drive.vz, 3)
    if (quiet > 0) return
    quiet = .1
    sound.thud(.25 + .75 * force)
    if (body) {
      sound.knock((loose ? .5 : .8) * (.35 + .65 * force))
      if (force > .15) sound.clang((loose ? .4 : .85) * force)
      if (force > .3) sound.bang({ crack: (loose ? .5 : 1) * force, thump: 1.2 * force, decay: .06 + .07 * force, hold: .02 * force })
    }
    camera.direct({ shake: (body ? .3 : .15) + .9 * force })
  }

  // Bodywork that slides sheds sparks on stone and asphalt, and tears up soft ground.
  function slide(drive: Drive) {
    const { rub, rubX, rubY, rubZ, qx, qz } = drive.flight
    // On its roof the car lies on all four edges of it, and it hides what flies from the front one.
    const flat = 1 - 2 * (qx * qx + qz * qz) < -.8
    const { x, y, z } = toWorld(drive, flat ? (random() < .5 ? -.7 : .7) : rubX, flat ? 1.48 : rubY, flat ? spread(.9) + .4 : rubZ, place), loose = soft(drive, x, z)
    const many = loose || rub < 1 ? 0 : .25 * rub
    sparks(x, y, z, Math.floor(many) + (random() < many % 1 ? 1 : 0), drive.vx, drive.vz, 2.2)
    if (random() < (loose ? .03 : .014) * rub) dust(x, y, z, 1, .3 * drive.vx, .3 * drive.vz, .8, .7, loose, .8)
    if (loose && random() < .008 * rub) clods(x, y, z, 1, drive.vx, drive.vz, 2.4)
    screech = Math.max(screech, (loose ? .22 : 1) * clamp(.15 + rub / 16))
  }

  // The road takes the paint off whatever lies on it: a patch for each blow, and one more for every bit of the slide.
  function chafe(drive: Drive, struck: boolean) {
    const { flight } = drive
    rubbed += flight.rub * tick
    if (!struck && rubbed < .5) return
    rubbed = 0
    // The way down as the car sees it.
    toCar(drive, flight.x, flight.y - 1, flight.z, place)
    const downX = place.x, downY = place.y - centre, downZ = place.z
    // The road passes the car the other way.
    toCar(drive, flight.x - drive.vx, flight.y, flight.z - drive.vz, way)
    const slideX = way.x, slideY = way.y - centre, slideZ = way.z
    const seed = (drive.seed + flight.launches * 31 + flight.slams) % 997
    const depth = struck ? Math.min(1, .35 + .07 * flight.slam) : Math.min(.62, .3 + .02 * flight.rub)
    if (downY > .8) {
      // On its roof the whole top lies on the road, and the lines run its full length.
      car.scratch(grazeAt(0, 1.46, .5, 0, 1, 0, slideX, slideY, slideZ, 1.1, .72, Math.min(.55, depth), seed))
      return
    }
    const x = struck ? flight.slamX : flight.rubX, y = struck ? flight.slamY : flight.rubY, z = struck ? flight.slamZ : flight.rubZ
    // An edge marks each panel that meets at it and that looks at the road.
    const sideX = Math.sign(downX), sideZ = Math.sign(downZ)
    if (downY > .3) car.scratch(grazeAt(x, y, z, 0, 1, 0, slideX, slideY, slideZ, .45, .2, depth, seed))
    if (Math.abs(downX) > .35) car.scratch(grazeAt(sideX * .88, Math.min(y, .62), z, sideX, 0, 0, slideX, slideY, slideZ, .5, .3, depth, seed))
    if (Math.abs(downZ) > .4) car.scratch(grazeAt(x, Math.min(y, .6), sideZ * 2, 0, 0, sideZ, slideX, slideY, slideZ, .4, .25, depth, seed))
  }

  return {
    // Once per tick.
    observe(drive: Drive) {
      const { flight } = drive
      quiet -= tick
      if (flight.flying) {
        const struck = flight.slams !== slams
        if (struck) slam(drive)
        if (flight.rub > .3) slide(drive)
        chafe(drive, struck && flight.slamY > .2)
      } else if (aloft && drive.landingCount) alight(drive)
      aloft = flight.flying
      slams = flight.slams
    },
    render(seconds: number) {
      if (!screech && !heard) return
      sound.screech(screech)
      heard = screech > 0
      // A car that hops along keeps a trace of the noise between two touches.
      screech = screech < .02 ? 0 : screech * Math.exp(-seconds / .07)
    },
    reset() {
      if (heard) sound.screech(0)
      aloft = heard = false
      slams = rubbed = quiet = screech = 0
    },
  }
}
