import type { ExtraId } from './extras.ts'
import { born, exhale, flameJet, launch, paint, reached, sparks, spot, type Show, type ShowContext } from './failure-shows.ts'

// Every touch starts at its own moment, so it does not hide in the first bang.
const delay = ({ param }: ShowContext) => .4 + 1.4 * param(2)

// Smoke from above: it leaks out of the seams of the bonnet, white or black.
const wisps: Show = {
  frame(context, age, seconds) {
    const { drive, car, stream, random, param } = context
    const start = delay(context), end = start + 6 + 6 * param(1), shade = param(3) < .5 ? .92 : .04
    const thicker = 1 + drive.speed / 14
    for (let i = born(34 * thicker, start, end, age, seconds); i > 0; i--) {
      const side = random() < .5 ? -1 : 1, past = random() * seconds
      const { x, y, z } = car.anchor([side * (.3 + .5 * random()), .95, -1.1 - .7 * random()], spot)
      stream.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
        ...launch(drive, .9, side * .6 * random(), 1.6 + 1.2 * random() + drive.speed / 25, 0),
        r: shade, g: shade, b: shade, alpha: .6, size: .3, grow: 1.6 + .6 * random(), life: 1.4 + .5 * random(), drag: 1.4, lift: .5,
      })
    }
    return age < end
  },
}

// The pipes cough up a cloud with a colour of its own: oil blue, rust brown or soot black.
const tints = [[.4, .47, .62], [.42, .3, .2], [.03, .03, .03]] as const
const colouredSmoke: Show = {
  frame(context, age, seconds) {
    const { drive, outlets, stream, backward, random, param } = context
    const start = delay(context), end = start + 3 + 3 * param(1)
    const [r, g, b] = tints[Math.min(tints.length - 1, Math.floor(tints.length * param(3)))]
    const fast = Math.min(1, drive.speed / 15), puffs = born(45, start, end, age, seconds)
    for (const outlet of outlets) for (let i = 0; i < puffs; i++) {
      exhale({ drive, particles: stream, backward, random }, outlet, .2 + .7 * fast, 2 + 2 * random(), .3, {
        r, g, b, alpha: .75, size: .3 + .3 * fast, grow: 2 + random(), life: 2.4, drag: 2 - fast, lift: .35,
      }, random() * seconds, .5 + 1.1 * fast)
    }
    return age < end
  },
}

// Just when it seems over, the pipes spit one more flame. Or two, or three.
const lastGasp: Show = {
  frame(context, age, seconds) {
    const { drive, sound, outlets, param, reduced, particles } = context
    const count = 1 + Math.floor(3 * param(1)), first = 2.6 + 2.5 * param(2)
    for (let i = 0; i < count; i++) {
      const at = first + i * (.35 + .5 * param(3)), outlet = outlets[i % outlets.length]
      if (reached(at, age, seconds)) {
        sound.pop(.8)
        context.shake(.3)
        if (!reduced) particles.emit({
          x: outlet.x, y: outlet.y, z: outlet.z, vx: drive.vx, vy: 0, vz: drive.vz,
          shape: 2, glow: 1, r: 1, g: .6, b: .25, alpha: .35, size: 2.6, grow: 2.6, life: .08,
        })
      }
      if (age > at && age < at + .14) flameJet(context, outlet, Math.ceil(380 * seconds), seconds)
    }
    return age < first + 3
  },
}

// A thin, crooked line of oil on the road.
const dribble: Show = {
  frame(context, age, seconds) {
    const { drive, car, oil, ground, param } = context
    const start = delay(context), end = start + 5 + 5 * param(1)
    if (age < start || drive.speed < 1) return true
    if (age > end) {
      oil.lift(3)
      return false
    }
    const steps = Math.max(1, Math.ceil(drive.speed * seconds / .6))
    for (let i = steps - 1; i >= 0; i--) {
      const past = seconds * i / steps, time = age - past
      const { x, z } = car.anchor([.35 * Math.sin(5 * time) + .15 * Math.sin(13 * time), .2, .4], spot)
      paint(oil, 3, ground, Math.atan2(drive.vz, drive.vx), x - drive.vx * past, z - drive.vz * past, .07 + .04 * Math.sin(9 * time), .9)
    }
    return true
  },
}

// A few pieces fall out from under the car one by one and tumble down the road.
const pieces = ['sparkPlug', 'valve', 'rod', 'piston', 'camshaft'] as const
const droppedParts: Show = {
  frame(context, age, seconds) {
    const { drive, car, debris, sound, particles, random, param } = context
    const start = delay(context), count = 2 + Math.floor(3 * param(1))
    for (let i = 0; i < count; i++) {
      if (!reached(start + i * (.3 + .4 * param(3)), age, seconds)) continue
      const { x, y, z } = car.anchor([(random() - .5) * .8, .25, 1.6], spot), aside = (random() * 2 - 1) * 2
      debris.throw({ x, y, z, ...launch(drive, .93, aside, 3.6 + 1.6 * random(), 0), part: pieces[Math.floor(pieces.length * random())], spin: 9 })
      sound.clang(.4)
      sparks(drive, particles, random, { x, y: y - .1, z }, 8)
    }
    return age < start + 4
  },
}

// Something hangs loose and strikes sparks in fits and starts.
const underSparks: Show = {
  frame(context, age, seconds) {
    const { drive, car, particles, sound, random, param, side } = context
    const start = delay(context), end = start + 3 + 3 * param(1)
    if (age < start) return true
    const rubbing = age < end && drive.speed >= 3 && !drive.airborne
    const strike = rubbing ? Math.max(0, Math.sin(11 * age) + Math.sin(7.3 * age + 1) - .3) : 0
    if (strike) {
      const { x, y, z } = car.anchor([.7 * side, .06, 1.9], spot)
      sparks(drive, particles, random, { x, y, z }, Math.floor(150 * strike * seconds + random()))
    }
    // Asked for in every frame, also with 0, because the scrape holds its last level.
    sound.scrape(.35 * Math.min(1, strike))
    return age < end
  },
}

export const extraShows: Record<ExtraId, Show> = { wisps, colouredSmoke, lastGasp, dribble, droppedParts, underSparks }
