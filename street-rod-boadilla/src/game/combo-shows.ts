import { anchors } from '../rally-car.ts'
import { oilFlood, ringsEnd, silence, type ComboId } from './combos.ts'
import { debrisDrag } from './debris.ts'
import { emitSparks } from './exhaust.ts'
import { failureMoment } from './failure.ts'
import type { Flying } from './props.ts'
import type { Drive } from './course.ts'
import { born, burn, exhale, explode, flameJet, fling, geyserFlow, launch, paint, reached, shows, sparks, spot, torch as burnPiece, type Show, type ShowContext } from './failure-shows.ts'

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

// Every lift of the throttle fires a volley through the broken exhaust.
function machineGun(): Show {
  const flames = [0, 0] // seconds that the flame of each pipe still lasts
  let open = false, rest = 0, volley: number[] = [], hop = 0, heat = 0
  return {
    frame(context, age, seconds) {
      const { drive, sound, car, particles, outlets, backward, reduced, random, param, shake } = context
      if (drive.engineFailed) {
        car.setExhaustHeat(heat = Math.max(0, heat - seconds / 6))
        return heat > 0
      }
      rest -= seconds
      const lifted = open && drive.throttle < .1
      open = drive.throttle > .4
      // The first volley comes with the failure, so nobody has to find out how.
      const first = reached(.45, age, seconds)
      if (first || (lifted && rest <= 0 && drive.rpm > 2200)) {
        const shots = first ? 9 : 5 + Math.floor(5 * random())
        volley = Array.from({ length: shots }, (_, i) => i * (.075 + .02 * param(1)) + .012 * random())
        rest = .6
      }
      const due = volley.filter(delay => delay <= 0).length
      volley = volley.filter(delay => delay > 0).map(delay => delay - seconds)
      for (let i = 0; i < due; i++) {
        const pipe = (volley.length + i) % outlets.length, outlet = outlets[pipe]
        flames[pipe] = .09
        sound.pop(.65)
        shake(.16)
        emitSparks(particles, random, outlet, backward, drive.vx, drive.vz, 5)
        exhale(context, outlet, .6, 2, .4, { r: .03, g: .03, b: .03, alpha: .4, size: .2, grow: 1.1, life: 1, drag: 1.5, lift: .5 }, 0, 1)
        if (!reduced) particles.emit({
          x: outlet.x, y: outlet.y, z: outlet.z, vx: drive.vx, vy: 0, vz: drive.vz,
          shape: 2, glow: 1, r: 1, g: .6, b: .25, alpha: .35, size: 2.6, grow: 2.6, life: .06,
        })
        hop = 1
        heat = Math.min(1, heat + .12)
      }
      flames.forEach((left, pipe) => {
        if (left <= 0) return
        flames[pipe] -= seconds
        flameJet(context, outlets[pipe], Math.ceil(420 * seconds), seconds)
      })
      // The recoil throws the loose pipes up off the road.
      if (hop > .02) {
        car.setExhaustDrop(.43 - .2 * hop)
        hop *= Math.exp(-seconds / .05)
      }
      heat = Math.max(0, heat - seconds / 14)
      car.setExhaustHeat(heat)
      return true
    },
  }
}

// The bang blows the white smoke out in big rings, and the camera flies through them.
const smokeRings: Show = {
  start(context) { context.beat({ push: -1.5, look: .5, attack: .2, hold: 1.8, release: 1.2 }) },
  frame(context, age, seconds) {
    const { drive, sound, outlets, backward, particles, param } = context
    const [left, right = left] = outlets
    for (let ring = 0; ring < 3 + Math.floor(3 * param(1)); ring++) {
      if (!reached(.15 + .3 * ring, age, seconds)) continue
      sound.bang({ crack: 0, thump: .6, decay: .07 })
      context.shake(.2)
      const level = Math.hypot(backward.x, backward.z) || 1
      const sx = -backward.z / level, sz = backward.x / level
      for (let i = 0; i < 30; i++) {
        const angle = i * Math.PI / 15, aside = Math.cos(angle), up = Math.sin(angle)
        particles.emit({
          x: (left.x + right.x) / 2 + sx * aside * .45, y: left.y + .45 + up * .45, z: (left.z + right.z) / 2 + sz * aside * .45,
          vx: drive.vx + backward.x * 6 + sx * aside * 1.7, vy: 1.7 + up * 1.7, vz: drive.vz + backward.z * 6 + sz * aside * 1.7,
          r: .95, g: .95, b: .95, alpha: .85, size: .3, grow: .85, life: 1.7, drag: .08,
        })
      }
    }
    return age < ringsEnd
  },
}

// Steam builds up under a bonnet that will not open, until it does.
const cooked = 1.5
const pressureCooker: Show = {
  start(context) {
    context.sound.whistle(.7)
    context.beat({ push: 1.4, look: .5, attack: .6, hold: cooked, release: .2 })
  },
  frame(context, age, seconds) {
    const { drive, sound, car, stream, reduced, random } = context
    if (reached(cooked, age, seconds)) {
      shows.bonnetPop!.start!(context)
      sound.whistle(1)
      context.shake(.3, .15)
      context.beat({ push: -2.2, look: 2.4, fov: 4, attack: .12, hold: 2.4, release: 1.5 })
    }
    if (age >= cooked) {
      const since = age - cooked
      geyserFlow(context, since, seconds, 1.9)
      return shows.bonnetPop!.frame!(context, since, seconds)
    }
    const along = age / cooked
    sound.steam(along)
    if (!reduced) car.setBonnet((.03 + .16 * along ** 2) * Math.abs(Math.sin(38 * age)))
    // The catch rattles faster and faster.
    const beats = (time: number) => Math.floor(4 * time + 5 * Math.max(0, time) ** 2)
    if (beats(age) > beats(age - seconds)) sound.tick(.5 + .5 * along)
    context.shake(.7 * along * seconds)
    // Jets of steam from the seams, longer and longer.
    for (let i = Math.floor((40 + 130 * along) * seconds + random()); i > 0; i--) {
      const at = random() < .5 ? -1 : 1, past = random() * seconds
      const { x, y, z } = car.anchor([at * .8, .85, -1.9 + .8 * random()], spot)
      stream.emit({
        x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
        ...launch(drive, .93, at * (2 + 5 * along), 1.2 + 2 * along * random(), 0),
        r: .95, g: .95, b: .95, alpha: .5, size: .15, grow: .9 + .6 * along, life: .5 + .4 * random(), drag: 1.5, lift: .5,
      })
    }
    return true
  },
}

// Fuel dribbles from the tank, lights far behind and burns up the road until it reaches the car.
const fuseRun = 1
function fuse(): Show {
  const line = fuelLine(4, .22)
  let front = 0
  return {
    start({ beat }) { beat({ rise: 1.2, push: -2.5, attack: .3, hold: 1.2, release: .3 }) },
    frame(context, age, seconds) {
      const { drive, oil, ground, car, sound, beat } = context
      const blast = failureMoment(drive.failures, drive.failureSeed, 'tankBlast'), lights = blast - fuseRun
      if (age < blast) {
        const before = line.length
        line.pour(context, anchors.tank, seconds)
        const { x, z } = car.anchor(anchors.tank, spot)
        if (line.length > before) {
          const steps = Math.max(1, Math.ceil(drive.speed * seconds / .6))
          for (let i = steps - 1; i >= 0; i--) {
            const past = seconds * i / steps
            paint(oil, 2, ground, Math.atan2(drive.vz, drive.vx), x - drive.vx * past, z - drive.vz * past, .1, .8)
          }
        }
      }
      if (age < lights) return true
      if (reached(lights, age, seconds)) {
        front = Math.max(0, line.length - 16)
        beat({ rise: 1.2, push: -2.5, look: 0, attack: .25, hold: fuseRun, release: .3 })
      }
      if (age < blast) {
        // It gains on the car at a steady pace, however fast the car goes.
        const next = Math.max(front, line.length - Math.min(16, line.length) * (blast - age) / fuseRun)
        line.light(context, front, next, age)
        front = next
        line.head(context, front, .45)
        const along = 1 - (blast - age) / fuseRun
        sound.fire(.3 + .5 * along)
        sound.steam(.3 + .7 * along)
      } else line.light(context, front, line.length, age)
      line.burn(context, age, seconds, 120, 20)
      return age < blast + 5
    },
  }
}

// The wind feeds the fire through the open bonnet. The flame streams over the roof until the bonnet tears off.
const tear = 3.6
function torch(): Show {
  let bonnet: Flying | undefined
  return {
    start(context) { shows.bonnetPop!.start!(context) },
    frame(context, age, seconds) {
      const { drive, car, stream, sound, side, random } = context
      if (age < tear) shows.bonnetPop!.frame!(context, age, seconds)
      else sound.steam(0)
      if (reached(.7, age, seconds)) {
        sound.bang({ crack: 0, thump: .9, decay: .3 })
        context.beat({ push: -1.8, rise: .8, look: 1, attack: .5, hold: tear, release: 1.5 })
      }
      if (reached(tear, age, seconds)) {
        sound.clang(1)
        explode(context, .8, { look: 2, roll: .06 * side, attack: .1, hold: .9, release: 1.2 })
        bonnet = fling(context, 'bonnet', { vy: 9, spin: [8, 2, 3], radius: .4 }, 3.4, 1.3 * side)
      }
      if (bonnet && age < tear + 12) burnPiece(context, bonnet, 110, 25, seconds)
      const strength = Math.min(1, Math.max(0, age - .7) / .8) * (age < 9 ? 1 : Math.max(.15, 1 - (age - 9) / 5))
      sound.fire(strength)
      const spread = (reach: number) => (random() * 2 - 1) * reach
      const fast = Math.min(1, drive.speed / 20)
      for (let i = Math.floor(330 * strength * seconds + random()); i > 0; i--) {
        const { x, y, z } = car.anchor([spread(.5), .95, -1.5 + spread(.3)], spot), past = random() * seconds
        stream.emit({
          x: x - drive.vx * past, y, z: z - drive.vz * past, age: past,
          // Up first and then back over the roof.
          ...launch(drive, 1 - .1 * fast, spread(.7), 3.4 + 1.6 * random(), -5 * fast * random()),
          glow: 1, r: 1, g: .32 + .3 * random(), b: .06, alpha: 1, size: .35, grow: 1.1 + .7 * random(),
          life: .35 + .4 * random(), drag: .9, lift: 1.5,
        })
        if (random() < .07) stream.emit({
          x, y: y + 1.6, z, ...launch(drive, .75, 0, 3, 0),
          r: .025, g: .025, b: .025, alpha: .6, size: .8, grow: 3, life: 2, drag: 1, lift: .8,
        })
      }
      return true
    },
  }
}

// The bang shoots the loose exhaust out past the camera. What is left breathes fire under the car.
const shot = .3
const exhaustCannon: Show = {
  start({ sound, car }) {
    sound.clang(.7)
    car.setExhaustDrop(.2)
  },
  frame(context, age, seconds) {
    const { drive, sound, car, outlets, particles, side, random } = context
    if (reached(shot, age, seconds)) {
      const { x, y, z } = outlets[0]
      const pipes = car.detach('exhausts')
      if (pipes) context.props.launch(pipes, context.scene, { ...launch(drive, 1, 1.1 * side, 5.6, -8.5), spin: [7, 2, 4], radius: .12 })
      explode(context, 1, { fov: 6, push: -1, roll: .06 * side, attack: .04, hold: .4, release: .9 })
      sound.clang(1)
      sparks(drive, particles, random, { x, y, z }, 30)
    }
    if (age > shot && age < shot + .5) for (const outlet of outlets) flameJet(context, outlet, Math.ceil(260 * seconds), seconds)
    return age < 1
  },
}

// The fire bursts the radiator, and the steam puts it out. Sometimes it does not.
const doused = 3.6, flare = 7
const fireOut: Show = {
  start(context) { shows.engineFire!.start!(context) },
  frame(context, age, seconds) {
    const { drive, sound, car, particles, stream, random, param, side } = context
    const returns = param(1) < .5
    const spread = (reach: number) => (random() * 2 - 1) * reach
    if (reached(1.6, age, seconds)) car.setSoot('front')
    if (reached(doused, age, seconds)) {
      shows.geyser!.start!(context)
      const { x, y, z } = car.anchor(anchors.engine, spot)
      for (let i = 0; i < 55; i++) particles.emit({
        x: x + spread(.8), y, z: z + spread(.8), ...launch(drive, .9, spread(4), 1 + 4 * random(), spread(3)),
        r: .95, g: .95, b: .95, alpha: .6, size: .6, grow: 3.2 + random(), life: 1.6 + random(), drag: 1.8, lift: .5,
      })
    }
    if (returns && reached(flare, age, seconds)) {
      explode(context, 1, { push: -1.2, fov: 4, roll: .05 * side, attack: .05, hold: .5, release: 1 })
      const { x, y, z } = car.anchor(anchors.engine, spot)
      context.fireballs.ignite({ x, y: y + .4, z, radius: 1.2, life: .9, vx: drive.vx, vz: drive.vz })
    }
    const heat = age < doused ? Math.min(1, age / 1.4) : returns && age > flare ? Math.max(.15, 1 - (age - flare) / 14) : 0
    if (heat) {
      burn(context, heat, seconds, [anchors.cowl, ...anchors.arches])
      sound.fire(heat)
    } else sound.fire(0)
    if (age >= doused && !(returns && age > flare)) {
      const since = age - doused
      geyserFlow(context, since, seconds, 1.4)
      sound.steam(Math.max(.15, 1 - since / 10))
      // The wet, hot nose goes on steaming at both sides.
      for (let i = born(26, .3, 14, since, seconds); i > 0; i--) stream.emit({
        ...car.anchor([spread(.9), .9, -1.4], spot), ...launch(drive, .9, spread(1), 1.6 + random(), 0),
        r: .9, g: .9, b: .9, alpha: .4, size: .4, grow: 2, life: 1.6, drag: 1.4, lift: .5,
      })
    } else if (age > flare) sound.steam(0)
    return true
  },
}

// One piston leaves through the bonnet, straight up. The camera follows it, and a while later it is back.
const fired = .55, climb = 17
// Loose parts lose speed to the air, and the trail has to stay on the piston.
const reachOf = (t: number) => (1 - Math.exp(-debrisDrag * t)) / debrisDrag
const heightOf = (t: number) => (climb + 9.81 / debrisDrag) * reachOf(t) - 9.81 / debrisDrag * t
const lands = 3.25 // seconds from the shot to the road
function pistonShot(): Show {
  let from: Drive | undefined, x = 0, y = 0, z = 0, vx = 0, vz = 0
  return {
    frame(context, age, seconds) {
      const { drive, sound, car, debris, particles, random, reduced } = context
      if (reached(fired, age, seconds)) {
        from = drive
        const at = car.anchor(anchors.engine, spot);
        ({ x, y, z } = at)
        // It keeps a little less than the speed of the car, so it stays in the picture on its way up.
        ;({ vx, vz } = launch(drive, .95, .6 * context.side, 0, 0))
        debris.throw({ x, y, z, vx, vy: climb, vz, part: 'piston', spin: 16, life: 12 })
        explode(context, .9, { look: 2.5, push: -2.5, fov: 5, attack: .12, hold: 1.7, release: 1 })
        sound.whistle(.5)
        sparks(drive, particles, random, at, 25)
      }
      const flown = age - fired
      if (!from || flown > lands + .2) return !from
      const since = Math.min(flown, lands), slowed = Math.exp(-debrisDrag * since)
      const place = (t: number) => ({ x: x + vx * reachOf(t), y: y + heightOf(t), z: z + vz * reachOf(t) })
      // A thick white trail, laid point by point so that it is a line in the sky.
      for (let i = Math.floor(120 * seconds + random()); i > 0 && flown < lands; i--) {
        const past = random() * seconds
        particles.emit({
          ...place(Math.max(0, since - past)), vx: .9 * vx, vy: 0, vz: .9 * vz,
          r: .93, g: .93, b: .93, alpha: .65, size: .22, grow: .7, life: 1.5, drag: .1,
        })
      }
      if (!reduced && flown < lands) particles.emit({
        ...place(since), vx: vx * slowed, vy: (climb + 9.81 / debrisDrag) * slowed - 9.81 / debrisDrag, vz: vz * slowed, glow: 1, r: 1, g: .55, b: .15, alpha: 1, size: .3, grow: .3, life: .05,
      })
      if (reached(fired + lands, age, seconds)) {
        sound.clang(1)
        sound.tick(1)
        context.shake(.35)
      }
      return true
    },
  }
}

// A puff, a dead engine and nothing else, while the camera leans in. The real failure follows.
const falseAlarm: Show = {
  start(context) {
    shows.puff!.start!(context)
    context.beat({ push: 1.5, look: .3, roll: .02 * context.side, attack: .7, hold: silence - .1, release: .15 })
  },
  frame(context, age, seconds) {
    if (age >= silence) return false
    // Metal that cools down, slower and slower.
    for (const moment of [.7, .95, 1.3, 1.8]) if (reached(moment, age, seconds)) context.sound.tick(.35)
    return shows.puff!.frame!(context, age, seconds)
  },
}

// A combo without a show of its own is played by the show of its outcome.
export const comboShows: Partial<Record<ComboId, Show>> = {
  smokeRings, pressureCooker, exhaustCannon, fireOut, falseAlarm,
  // These remember what they did, so every failure gets its own.
  get oilFire() { return oilFire() },
  get machineGun() { return machineGun() },
  get fuse() { return fuse() },
  get torch() { return torch() },
  get pistonShot() { return pistonShot() },
}
