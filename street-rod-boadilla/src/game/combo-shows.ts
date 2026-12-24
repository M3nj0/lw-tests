import { anchors } from '../rally-car.ts'
import { oilFlood, type ComboId } from './combos.ts'
import { explode, launch, paint, reached, sparks, spot, type Show, type ShowContext } from './failure-shows.ts'

// A line of fuel or oil behind the car. It lights where a front of flame passes over it.
function fuelLine(track: number, half: number) {
  const points: { x: number; y: number; z: number; heading: number; at: number; lit: number }[] = []
  let length = 0
  return {
    get length() { return length },
    // Pour at the place where the car is now. The points are close enough to join into a strip.
    pour({ drive, car }: ShowContext, from: readonly [number, number, number], seconds: number) {
      if (drive.speed < 1) return
      const { x, y, z } = car.anchor(from, spot)
      const steps = Math.max(1, Math.ceil(drive.speed * seconds / .6))
      for (let i = steps - 1; i >= 0; i--) {
        const past = seconds * i / steps
        length += drive.speed * seconds / steps
        points.push({ x: x - drive.vx * past, y, z: z - drive.vz * past, heading: Math.atan2(drive.vz, drive.vx), at: length, lit: Infinity })
      }
      if (points.length > 512) points.splice(0, points.length - 512)
    },
    // Light everything between two distances along the line, in the direction the front runs.
    light({ fire, ground }: ShowContext, from: number, to: number, age: number) {
      const passed = points.filter(({ at, lit }) => lit === Infinity && at > Math.min(from, to) && at <= Math.max(from, to))
      if (to < from) passed.reverse()
      for (const point of passed) {
        point.lit = age
        paint(fire, to < from ? track + 1 : track, ground, point.heading, point.x, point.z, half, 1)
      }
    },
    // Flames along what burns. Most of the line is soon behind the camera, so they gather in the last metres.
    burn({ stream, random }: ShowContext, age: number, seconds: number, rate: number, reach = 14) {
      const burning = points.filter(({ at, lit }) => age - lit >= 0 && age - lit < 4 && length - at < reach)
      if (!burning.length) return
      const spread = (amount: number) => (random() * 2 - 1) * amount
      for (let i = Math.floor(rate * seconds + random()); i > 0; i--) {
        const { x, y, z } = burning[Math.floor(random() * burning.length)]
        stream.emit({
          x: x + spread(half), y, z: z + spread(half), vx: spread(.4), vy: 1.6 + 1.6 * random(), vz: spread(.4),
          glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .28, grow: .55 + .4 * random(), life: .3 + .35 * random(), drag: 1, lift: 3,
        })
        if (random() < .12) stream.emit({
          x, y: y + .4, z, vx: 0, vy: 1.5, vz: 0, r: .025, g: .025, b: .025, alpha: .5, size: .5, grow: 2.2, life: 2, drag: 1, lift: .7,
        })
      }
    },
    // A bright head of flame at one distance along the line.
    head({ particles, random }: ShowContext, at: number, size: number) {
      const point = points.find(point => point.at >= at)
      if (!point) return
      const { x, y, z } = point
      for (let i = 0; i < 3; i++) particles.emit({
        x, y: y + .1, z, vx: random() - .5, vy: 2 + 2 * random(), vz: random() - .5,
        glow: 1, r: 1, g: .5 + .3 * random(), b: .12, alpha: 1, size, grow: 1.6 * size, life: .15 + .15 * random(), lift: 3,
      })
    },
  }
}

// Flames that come out from under the car on both sides and behind it.
function lick({ drive, car, stream, random }: ShowContext, heat: number, seconds: number) {
  const spread = (reach: number) => (random() * 2 - 1) * reach
  for (let i = Math.floor(260 * heat * seconds + random()); i > 0; i--) {
    const side = random() < .5 ? -1 : 1, behind = random() < .4, past = random() * seconds
    const { x, y, z } = car.anchor(behind ? [spread(.7), .15, 2] : [.95 * side, .15, -1.4 + 3 * random()], spot)
    stream.emit({
      x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
      ...launch(drive, .85, behind ? spread(.5) : side * (.4 + .6 * random()), 1.4 + 1.8 * random(), 0),
      glow: 1, r: 1, g: .3 + .3 * random(), b: .06, alpha: 1, size: .25, grow: .6 + .4 * random(), life: .25 + .35 * random(), drag: 1.2, lift: 3,
    })
    if (random() < .1) stream.emit({
      x, y: y + .5, z, ...launch(drive, .6, 0, 2, 0),
      r: .025, g: .025, b: .025, alpha: .5, size: .5, grow: 2.2, life: 1.8, drag: 1.2, lift: .8,
    })
  }
}

// The oil on the road catches fire behind the car. One front runs back under the camera and the other chases the car.
function oilFire(): Show {
  const line = fuelLine(2, .42)
  let ahead = 0, behind = 0, caught = Infinity
  return {
    frame(context, age, seconds) {
      const { drive, sound, side, random } = context
      const start = .8
      if (age < oilFlood) line.pour(context, anchors.sump, seconds)
      if (age < start) return true
      if (reached(start, age, seconds)) {
        ahead = behind = Math.max(0, line.length - 7)
        sound.bang({ crack: .2, thump: .7, decay: .2 })
        context.beat({ rise: 1.1, push: -2, attack: .35, hold: 2.5, release: 2 })
      }
      const further = Math.min(line.length, ahead + (drive.speed + 8) * seconds)
      line.light(context, ahead, further, age)
      line.light(context, behind, behind - 14 * seconds, age)
      ahead = further
      behind -= 14 * seconds
      if (caught === Infinity) {
        line.head(context, ahead, .5)
        if (line.length - ahead < .7) {
          caught = age
          explode(context, .7, { fov: 3, roll: .04 * side, attack: .05, hold: .3, release: .8 })
          const { x, y, z } = context.car.anchor(anchors.sump, spot)
          sparks(drive, context.particles, random, { x, y, z }, 15)
        }
      }
      line.burn(context, age, seconds, 340)
      const heat = caught === Infinity ? 0 : age < caught + 12 ? .55 : .1
      if (heat) lick(context, heat, seconds)
      sound.fire(Math.max(heat, .35))
      return true
    },
  }
}

export const comboShows: Record<ComboId, Show> = {
  // These remember what they did, so every failure gets its own.
  get oilFire() { return oilFire() },
}
