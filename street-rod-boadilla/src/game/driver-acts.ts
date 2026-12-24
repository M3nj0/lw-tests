// What the driver does outside the car, one act for each event of the catalogue. Presentation only: when an act begins comes from the
// simulation, and what it looks like is made here. An act runs once per frame and may ask for the car, but it never changes the drive.
import * as THREE from 'three'
import type { Obstacle } from './collision.ts'
import type { Drive } from './course.ts'
import { fallGravity, poses, type Body } from './driver-body.ts'
import { driverEvents, type DriverEventId } from './driver-events.ts'
import type { Particles } from './particles.ts'
import { detail } from './random.ts'
import type { DriverSound } from './driver-show.ts'

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const circle = 2 * Math.PI

// The flight out of the car: seconds until he is through the window, the speeds in m/s, the radians that he has turned over when he comes
// down on his shoulders, and the ones at which he sits.
const throwing = { out: .12, ahead: [5.8, 8], side: [4.6, 6], up: [4.6, 3.4], shoulders: 3.65, sits: 2 * circle - .3, rolls: 3.6, slides: 6.5 } as const
// Where his hips go through a window, in the space of the car.
const windows = { ahead: [0, 1.02, -1.15], side: [1.2, 1, .45] } as const
// Half of the car on the map, in metres, with the room that he keeps.
export const berth = { long: 2.5, wide: 1.4 }

export function createActs({ body, car, scene, particles, sound, random = Math.random }: {
  body: Body
  car: THREE.Object3D
  scene: THREE.Object3D
  particles: Pick<Particles, 'emit'>
  sound: DriverSound
  random?: () => number
}) {
  const { at, velocity, rig } = body
  const spot = new THREE.Vector3(), start = new THREE.Vector3(), found: Obstacle[] = []
  // The way that he is thrown or runs, on the map.
  const way = { x: 1, z: 0 }
  let act = -1, age = 0, seed = 0, down = 0, lying = 0, owed = 0, rubs = 0, turned = 0, seconds = 0
  const chance = (slot: number) => detail(seed, 130 + act, slot)
  const between = (range: readonly [number, number] | readonly number[], share: number) => range[0] + (range[1] - range[0]) * share
  const spread = (reach: number) => (random() * 2 - 1) * reach

  // Metres to the nearest thing that stands around a place, below 0 in it.
  function room(drive: Drive, x: number, z: number, y = at.y) {
    let least = 3
    found.length = 0
    drive.obstacles.near(x, z, 3, found)
    for (const { id, ax, az, bx, bz, radius, base, top } of found) {
      if (top < .3 || base + top < y - .7 || drive.gone.length && drive.gone.includes(id)) continue
      const ex = bx - ax, ez = bz - az, long = ex * ex + ez * ez, t = long ? clamp(((x - ax) * ex + (z - az) * ez) / long) : 0
      least = Math.min(least, Math.hypot(x - ax - t * ex, z - az - t * ez) - radius)
    }
    return least
  }

  const turns = [.12, .3, .45, .6, .75, .95, 1.2]
  // Of a few ways next to the one that the blow gives, the one with the longest free run.
  function choose(drive: Drive, { x: fromX, y: fromY, z: fromZ }: THREE.Vector3, angle: number, height: number, run: number) {
    const first = chance(1) < .5 ? -1 : 1
    let best = -1
    for (const off of turns) for (const side of [first, -first]) {
      const x = Math.cos(angle + side * off), z = Math.sin(angle + side * off)
      let far = 0
      // He clears low things on his way up.
      while (far < run && room(drive, fromX + far * x, fromZ + far * z, fromY + (far < 4 ? height : 0)) > .55) far += .4
      if (far <= best) continue
      best = far
      way.x = x
      way.z = z
      if (far >= run) return
    }
  }

  // Everything on the ground keeps out of the way of the car.
  function keepClear({ point, heading, vx, vz }: Drive, margin = 0) {
    const cos = Math.cos(heading), sin = Math.sin(heading), dx = at.x - point[0], dz = at.z - point[1]
    const ahead = dx * cos + dz * sin, right = dz * cos - dx * sin, going = .5 * (vx * cos + vz * sin)
    if (ahead > berth.long + margin + Math.max(0, going) || ahead < -berth.long - margin + Math.min(0, going)) return
    const inside = berth.wide + margin - Math.abs(right)
    if (inside <= 0) return
    const push = Math.min(inside, 7 * seconds) * (right < 0 ? -1 : 1)
    at.x -= push * sin
    at.z += push * cos
  }

  function dust(amount: number, x = at.x, z = at.z) {
    owed += amount
    for (; owed >= 1; owed--) particles.emit({
      x: x + spread(.3), y: body.floorAt(x, z) + .08, z: z + spread(.3), vx: .3 * velocity.x + spread(.7), vy: .3 + .7 * random(), vz: .3 * velocity.z + spread(.7),
      r: .5, g: .45, b: .38, alpha: .34, size: .25, grow: 1 + .7 * random(), life: .7 + .6 * random(), drag: 2.2, spin: spread(1),
    })
  }

  // Small stars go round his helmet.
  let twinkle = 0
  function stars(share: number) {
    twinkle += 40 * seconds
    rig.spot('head', 0, 1.93, 0, spot)
    for (; twinkle >= 1; twinkle--) {
      const n = Math.floor(3 * random()), turn = 5.2 * age + n * circle / 3
      particles.emit({ x: spot.x + .27 * Math.cos(turn), y: spot.y + .04 * Math.sin(2 * turn), z: spot.z + .27 * Math.sin(turn), vx: 0, vy: 0, vz: 0, r: 1, g: .74, b: .14, alpha: .95 * share, shape: 2, glow: 1, size: .24, grow: .1, life: .22 })
    }
  }

  // Slide or roll on over the ground, slower and slower, and never through something that stands there.
  function drag(drive: Drive, slows: number) {
    const speed = Math.hypot(velocity.x, velocity.z), left = Math.max(0, speed - slows * seconds) / (speed || 1)
    velocity.x *= left
    velocity.z *= left
    if (speed > .3 && room(drive, at.x + velocity.x * seconds + .3 * way.x, at.z + velocity.z * seconds + .3 * way.z) < .35) {
      if (speed > 2) sound.thud(.35)
      velocity.x *= -.1
      velocity.z *= -.1
    }
    return speed * left
  }

  function windmill(share: number, pace = 13) {
    const swing = pace * age
    rig.turn('upperArmL', .9 * share * Math.sin(swing), 0, .45 * share * Math.cos(swing))
    rig.turn('upperArmR', .9 * share * Math.sin(swing + 2.4), 0, -.45 * share * Math.cos(swing + 2.4))
    rig.turn('foreArmL', -.45 * share * (1 + Math.sin(swing + 1)))
    rig.turn('foreArmR', -.45 * share * (1 + Math.sin(swing + 3.4)))
    rig.turn('thighL', .55 * share * Math.sin(.8 * swing), 0, 0)
    rig.turn('thighR', -.55 * share * Math.sin(.8 * swing), 0, 0)
    rig.turn('shinL', .4 * share * (1 + Math.sin(.8 * swing + 1)))
    rig.turn('shinR', .4 * share * (1 - Math.sin(.8 * swing + 1)))
  }

  function aim(drive: Drive, side: boolean) {
    const { pilot, wreck } = drive, exit = side ? windows.side : windows.ahead
    spot.set(pilot.side, 0, 0).transformDirection(car.matrixWorld)
    const angle = side ? Math.atan2(spot.z, spot.x) : Math.atan2(wreck.wayZ, wreck.wayX)
    choose(drive, car.localToWorld(spot.set(side ? pilot.side * exit[0] : 0, exit[1], exit[2])), angle, side ? 1 : 1.6, side ? 9 : 14)
  }

  // Out through a window, over himself in the air, down on his shoulders, on in a forward roll, and to a stop on his seat.
  function thrown(drive: Drive, side: boolean) {
    const exit = side ? windows.side : windows.ahead
    if (age === 0) {
      start.copy(at)
      aim(drive, side)
      down = lying = 0
      turned = body.pitch
      velocity.set(0, 0, 0)
    }
    const yaw = Math.atan2(way.x, way.z)
    body.turnTo(yaw, 14, seconds)
    body.roll *= Math.exp(-9 * seconds)
    if (age <= throwing.out) {
      const share = age / throwing.out
      // He draws his legs up until he is flat, so that they stay in the car.
      body.towards(share < .5 ? poses.tuck : poses.dive, share < .5 ? 60 : 24, seconds)
      body.pitch = THREE.MathUtils.lerp(turned, 1.25, 1 - (1 - share) ** 3)
      car.localToWorld(spot.set(side ? drive.pilot.side * exit[0] : 0, exit[1], exit[2]))
      at.lerpVectors(start, spot, share)
      at.y += .26 * Math.sin(Math.PI * Math.min(1, 1.6 * share))
      return body.pin(seconds)
    }
    if (!lying) {
      // The car has moved on meanwhile.
      aim(drive, side)
      const pace = side ? between(throwing.side, chance(2)) : clamp(.24 * drive.wreck.force, ...throwing.ahead)
      // Out of a side window he keeps a little of the speed of the car.
      const keeps = side ? Math.min(.16, 4 / Math.max(1, drive.speed)) : 0
      velocity.set(way.x * pace + keeps * drive.vx, side ? throwing.up[1] : throwing.up[0], way.z * pace + keeps * drive.vz)
      lying = (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * fallGravity * Math.max(.2, at.y - body.floorAt(at.x, at.z) - .35))) / fallGravity
      turned = 1.25
      if (side) sound.knock(.3)
    }
    if (!down) {
      const t = age - throwing.out, share = t / lying
      const tucks = smooth((share - .62) / .3)
      body.towards(tucks > .3 ? poses.tuck : poses.flail, tucks > .3 ? 11 : 9, seconds)
      windmill(1 - tucks)
      body.pitch = turned + (throwing.shoulders - turned) * (.22 * Math.min(1, share) + .78 * smooth((share - .25) / .75))
      drag(drive, 0)
      const hit = body.fall(seconds, .18)
      if (!hit) return
      down = age
      turned = body.pitch
      sound.thud(clamp(.12 * hit, .4, .9))
      sound.knock(.5)
      dust(16)
      return
    }
    keepClear(drive)
    if (body.pitch < throwing.sits) {
      const speed = drag(drive, throwing.rolls)
      const open = smooth((body.pitch - throwing.sits + 1.5) / 1.5)
      body.towards(open > .2 ? poses.slide : poses.tuck, 9, seconds)
      windmill(.35 * open)
      body.pitch = Math.min(throwing.sits, body.pitch + Math.max(3.4, speed / .52) * seconds)
      if (body.fall(seconds, .12, down < age - .25) > 1.7) {
        sound.thud(.35)
        dust(6)
      }
      dust(speed * 5 * seconds)
      return
    }
    // The rest of the way he slides on his seat.
    const speed = drag(drive, throwing.slides)
    body.towards(speed > .6 ? poses.slide : poses.sit, 7, seconds)
    windmill(.3 * clamp(speed / 3))
    if (speed > .6 && (rubs -= seconds) < 0) {
      sound.brush(clamp(.1 * speed, .1, .5))
      rubs = .16
    }
    body.fall(seconds, 0, true)
    dust(speed * 9 * seconds)
  }

  function onSeat(drive: Drive) {
    // A whole turn is none.
    const { x, z } = at, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), share = 1 - Math.exp(-5 * seconds)
    // He sits as the ground lies.
    const rise = Math.atan((body.floorAt(x + .5 * sin, z + .5 * cos) - body.floorAt(x - .3 * sin, z - .3 * cos)) / .8) * (1 - body.planted)
    const tilt = Math.atan((body.floorAt(x + .3 * cos, z - .3 * sin) - body.floorAt(x - .3 * cos, z + .3 * sin)) / .6) * (1 - body.planted)
    body.floorAt(x, z)
    body.pitch += (Math.round(body.pitch / circle) * circle - clamp(rise, -.5, .5) - body.pitch) * share
    body.roll += (clamp(tilt, -.4, .4) - body.roll) * share
    velocity.x = velocity.z = 0
    keepClear(drive)
  }

  const acts: Record<DriverEventId, (drive: Drive) => void> = {
    throwAhead: drive => thrown(drive, false),
    throwSide: drive => thrown(drive, true),
    // He sits there and shakes his head until it is clear again.
    daze(drive) {
      onSeat(drive)
      body.towards(poses.sit, 5, seconds)
      const shake = smooth((age - .7) / .25) * (1 - smooth((age - 1.9) / .4)), sway = 1 - smooth((age - .5) / .8)
      rig.turn('head', .1 * shake + .35 * sway, .62 * shake * Math.sin(17 * age), .3 * sway * Math.sin(4.2 * age))
      rig.turn('neck', .2 * sway, .2 * shake * Math.sin(17 * age - .5), .15 * sway * Math.sin(4.2 * age))
      rig.turn('chest', 0, .12 * shake * Math.sin(17 * age - 1), .12 * sway * Math.sin(4.2 * age - .6))
      body.fall(seconds, 0, true)
      stars(1 - smooth((age - 1.9) / .5))
    },
    // He has had enough for today: his arms on his knees, and now and then he shakes his head at it.
    staySitting(drive) {
      onSeat(drive)
      body.towards(poses.rest, 4, seconds)
      const breath = Math.sin(1.9 * age), beat = age % 7, no = smooth((beat - 3) / .3) * (1 - smooth((beat - 4.6) / .4))
      rig.turn('chest', .025 * breath)
      rig.turn('head', .22 * (1 - no) + .02 * breath, .34 * no * Math.sin(6.5 * age))
      body.fall(seconds, 0, true)
    },
    getUp(drive) {
      if (age === 0) body.footprints()
      upright(drive, 1.5)
      // His legs are not with him yet.
      const dizzy = smooth((age - 1.1) / .5) * (.25 + .75 * Math.exp(-.35 * Math.max(0, age - 1.6)))
      reel(dizzy)
      body.stand(seconds, .02 * dizzy, 1 + .7 * dizzy)
      touchHelmet(smooth((age - 1.7) / .4) * (1 - smooth((age - 3.4) / .5)))
    },
  }

  // Up from the ground, over a squat.
  function upright(drive: Drive, takes: number) {
    onSeat(drive)
    const share = age / takes
    body.towards(share < .45 ? poses.squat : poses.stand, share < .45 ? 6 : 5, seconds)
    rig.turn('upperArmL', 0, 0, .5 * Math.sin(Math.PI * clamp(share)))
    rig.turn('upperArmR', 0, 0, -.5 * Math.sin(Math.PI * clamp(share)))
  }
  function reel(share: number) {
    const a = Math.sin(3.1 * age), b = Math.sin(2.3 * age + 1)
    rig.turn('hips', .05 * share * b, 0, .09 * share * a)
    rig.turn('spine', .1 * share * Math.sin(3.1 * age - .7), 0, .13 * share * Math.sin(3.1 * age - .5))
    rig.turn('chest', .05 * share, 0, .1 * share * Math.sin(3.1 * age - .9))
    rig.turn('head', .1 * share, 0, .16 * share * Math.sin(3.1 * age - 1.4))
    rig.turn('upperArmL', .3 * share * b, 0, .5 * share * (1 + .6 * a))
    rig.turn('upperArmR', -.3 * share * b, 0, -.5 * share * (1 - .6 * a))
    const cos = Math.cos(body.yaw), sin = Math.sin(body.yaw)
    at.x += .34 * share * a * cos * seconds
    at.z -= .34 * share * a * sin * seconds
  }
  function touchHelmet(share: number) { if (share > 0) body.touch('armR', 'head', -.13, 1.78, .05, share) }

  return {
    way,
    reset() { act = -1 },
    // One frame of what he does now.
    play(drive: Drive, dt: number) {
      seconds = dt
      const { pilot } = drive
      if (pilot.event !== act) {
        act = pilot.event
        age = 0
        seed = pilot.seed
        if (body.figure.group.parent !== scene) body.leaveSeat(scene)
      } else age += dt
      const { id } = driverEvents[act]
      acts[id](drive)
      body.hands(dt)
    },
  }
}
