// What the driver does outside the car, one act for each event of the catalogue. Presentation only: when an act begins comes from the
// simulation, and what it looks like is made here. An act runs once per frame and may ask for the car, but it never changes the drive.
import * as THREE from 'three'
import type { Kerb } from '../editor/corridor-profile.ts'
import type { Drive } from './course.ts'
import { fallGravity, poses, type Body } from './driver-body.ts'
import { driverEvents, type DriverEventId } from './driver-events.ts'
import type { Particles } from './particles.ts'
import { kickAt, roomAt, rush } from './pilot.ts'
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

export function createActs({ body, car, scene, view, kerbs, particles, sound, random = Math.random }: {
  body: Body
  car: THREE.Object3D
  scene: THREE.Object3D
  view: THREE.Vector3
  kerbs: readonly Kerb[]
  particles: Pick<Particles, 'emit'>
  sound: DriverSound
  random?: () => number
}) {
  const { at, velocity, rig } = body
  const spot = new THREE.Vector3(), start = new THREE.Vector3()
  // The way that he is thrown or runs, on the map.
  const way = { x: 1, z: 0 }
  let act = -1, age = 0, seed = 0, down = 0, lying = 0, owed = 0, rubs = 0, turned = 0, seconds = 0, pace = 0, stage = 0, scenes = 0, over = false, soot = 0, smokes = 0, fumes = 0
  // The hedge that catches him, whether he is in it, and the leaves that he still carries.
  let nest: { x: number; z: number; top: number } | undefined, nested = false, leaves = 0, footing = 0
  const chance = (slot: number) => detail(seed, 130 + act, slot)
  const between = (range: readonly [number, number] | readonly number[], share: number) => range[0] + (range[1] - range[0]) * share
  const spread = (reach: number) => (random() * 2 - 1) * reach

  const room = (drive: Drive, x: number, z: number, y = at.y) => roomAt(drive, x, z, y)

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
    nest = drive.crashCombos?.nest
    if (nest) {
      const { x, z } = car.localToWorld(spot.set(side ? pilot.side * exit[0] : 0, exit[1], exit[2])), dx = nest.x - x, dz = nest.z - z, far = Math.hypot(dx, dz) || 1
      way.x = dx / far
      way.z = dz / far
      return
    }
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
      scenes++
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
      if (nest) {
        const rise = 5.4, high = at.y - body.floorAt(nest.x, nest.z) - nest.top, takes = (rise + Math.sqrt(rise ** 2 + 2 * fallGravity * Math.max(.1, high))) / fallGravity
        const pace = Math.hypot(nest.x - at.x, nest.z - at.z) / takes
        launch(way.x * pace, rise, way.z * pace)
        lying = takes
        return
      }
      const pace = side ? between(throwing.side, chance(2)) : clamp(.24 * drive.wreck.force, ...throwing.ahead)
      // Out of a side window he keeps a little of the speed of the car.
      const keeps = side ? Math.min(.16, 4 / Math.max(1, drive.speed)) : 0
      launch(way.x * pace + keeps * drive.vx, side ? throwing.up[1] : throwing.up[0], way.z * pace + keeps * drive.vz)
      if (side) sound.knock(.3)
    }
    if (nest) dive(nest)
    else tumble(drive, throwing.out)
  }

  // Over in a somersault and head first into the hedge.
  function dive(hedge: NonNullable<typeof nest>) {
    if (nested) return kickAbout(1)
    const share = clamp((age - throwing.out) / lying)
    body.towards(poses.flail, 9, seconds)
    windmill(1)
    body.pitch = turned + (Math.PI + .05 - turned) * smooth(share)
    velocity.y -= fallGravity * seconds
    at.addScaledVector(velocity, seconds)
    body.pin(seconds)
    if (share < 1) return
    nested = true
    leaves = 5
    at.set(hedge.x, body.floorAt(hedge.x, hedge.z) + hedge.top + .12, hedge.z)
    sound.brush(1)
    sound.thud(.6)
    shed(60, 1.6)
  }

  // Only his legs stick out, and they kick.
  function kickAbout(share: number) {
    body.towards(poses.stand, 7, seconds)
    body.pitch += (Math.PI + .12 * Math.sin(5 * age) - body.pitch) * (1 - Math.exp(-8 * seconds))
    const swing = 11 * age
    rig.turn('thighL', .75 * share * Math.sin(swing) - .3, 0, .3)
    rig.turn('thighR', -.75 * share * Math.sin(swing) - .3, 0, -.3)
    rig.turn('shinL', .55 * share * (1 + Math.sin(swing + 1)))
    rig.turn('shinR', .55 * share * (1 - Math.sin(swing + 1)))
    body.pin(seconds)
    if (random() < 9 * share * seconds) shed(2, .8)
    if (share > .5 && (rubs -= seconds) < 0) {
      sound.brush(.25)
      rubs = .3
    }
  }

  // Leaves fly out of the hedge, or off him.
  function shed(count: number, force: number) {
    for (let i = 0; i < count; i++) {
      const shade = .75 + .5 * random()
      particles.emit({ x: at.x + spread(.4), y: at.y + spread(.35), z: at.z + spread(.4), vx: spread(1.6 * force), vy: .6 + 2 * force * random(), vz: spread(1.6 * force), shape: 3, spin: spread(3), r: .3 * shade, g: .46 * shade, b: .17 * shade, alpha: 1, size: .17, grow: .17, life: 1.4 + 1.2 * random(), drag: 1.6, lift: -3.6 })
    }
  }

  // Out of the hedge towards the car, feet first, and on to them.
  function clamber(drive: Drive, takes: number) {
    if (age === 0) {
      start.copy(at)
      const dx = drive.point[0] - at.x, dz = drive.point[1] - at.z, far = Math.hypot(dx, dz) || 1
      last.set(at.x + 1.35 * dx / far, 0, at.z + 1.35 * dz / far)
      last.y = body.floorAt(last.x, last.z) + .55
      sound.brush(.8)
      shed(24, 1)
    }
    const share = age / takes
    body.towards(share < .6 ? poses.tuck : poses.squat, 9, seconds)
    at.lerpVectors(start, last, smooth(share))
    at.y += .35 * Math.sin(Math.PI * clamp(share))
    body.pitch = Math.PI + Math.PI * smooth(share)
    body.pin(seconds)
  }

  function launch(x: number, y: number, z: number) {
    velocity.set(x, y, z)
    lying = (y + Math.sqrt(y ** 2 + 2 * fallGravity * Math.max(.2, at.y - body.floorAt(at.x, at.z) - .35))) / fallGravity
    turned = body.pitch
  }
  // Through the air since `from`, and on over the ground.
  function tumble(drive: Drive, from: number) {
    if (!down) {
      const t = age - from, share = t / lying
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

  // He sits or stands as the ground lies.
  function level() {
    // A whole turn is none.
    const { x, z } = at, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), share = 1 - Math.exp(-5 * seconds)
    const rise = Math.atan((body.floorAt(x + .5 * sin, z + .5 * cos) - body.floorAt(x - .3 * sin, z - .3 * cos)) / .8) * (1 - body.planted)
    const tilt = Math.atan((body.floorAt(x + .3 * cos, z - .3 * sin) - body.floorAt(x - .3 * cos, z + .3 * sin)) / .6) * (1 - body.planted)
    body.floorAt(x, z)
    body.pitch += (Math.round(body.pitch / circle) * circle - clamp(rise, -.5, .5) - body.pitch) * share
    body.roll += (clamp(tilt, -.4, .4) - body.roll) * share
  }
  function onSeat(drive: Drive) {
    level()
    velocity.x = velocity.z = 0
    keepClear(drive)
  }

  const acts: Record<DriverEventId, (drive: Drive) => void> = {
    throwAhead: drive => thrown(drive, false),
    throwSide: drive => thrown(drive, true),
    // He sits there and shakes his head until it is clear again.
    daze(drive) {
      if (nested) return kickAbout(.55 + .45 * Math.sin(1.9 * age))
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
      if (nested) {
        over = age > 6
        return kickAbout(.3 * Math.max(0, Math.sin(1.1 * age)))
      }
      onSeat(drive)
      body.towards(poses.rest, 4, seconds)
      const breath = Math.sin(1.9 * age), beat = age % 7, no = smooth((beat - 3) / .3) * (1 - smooth((beat - 4.6) / .4))
      over = age > 6
      rig.turn('chest', .025 * breath)
      rig.turn('head', .22 * (1 - no) + .02 * breath, .34 * no * Math.sin(6.5 * age))
      body.fall(seconds, 0, true)
    },
    // He puts some ground between himself and the car, and looks round when he is far enough away.
    runClear(drive) {
      if (age === 0) {
        stage = pace = 0
        chooseWay(drive)
      }
      const { wreck, pilot } = drive
      if (stage === 0) {
        // Is it burning? It is.
        if (pilot.late && wreck.fuse > .95) {
          faceCar(drive)
          const looks = smooth((age - .2) / .3)
          rig.turn('spine', .3 * looks)
          rig.turn('head', .1 * looks, .3 * looks * Math.sin(4 * age))
          body.touch('armR', 'head', -.1, 1.76, .16, looks, .4)
          return body.stand(seconds, .06 * looks)
        }
        stage = 1
        turned = 0
        chooseWay(drive)
      }
      if (stage === 1) {
        turned += run(drive, 5.4)
        if (turned < 14 && (pace > .4 || turned < .5) && (pilot.lasts - age > .9 || pilot.late)) return
        stage = 2
        turned = age
      }
      pant(drive, age - turned)
    },
    // Straight ahead, at his own pace. Whatever happens behind him is none of his business.
    walkAway(drive) {
      if (age === 0) {
        stage = pace = 0
        chooseWay(drive)
      }
      const blown = drive.wreck.blasts ? drive.wreck.age : -1, visor = blown < 0 ? 0 : smooth((blown - .9) / .4) * (1 - smooth((blown - 2.1) / .5))
      if (room(drive, at.x + way.x, at.z + way.z) < .4) face(at.x + way.x, at.z + way.z)
      else {
        body.turnTo(Math.atan2(way.x, way.z), 5, seconds)
        pace += (1.55 - pace) * (1 - Math.exp(-4 * seconds))
        level()
        body.towards(poses.stand, 8, seconds)
      }
      // The blast pushes him a little, and he takes no notice.
      if (blown >= 0) rig.turn('spine', .16 * Math.exp(-5 * blown) * Math.sin(16 * blown))
      if (pace) body.go(pace, 0, seconds)
      else body.stand(seconds)
      body.touch('armR', 'head', -.16, 1.79, .12, visor, .2)
    },
    // A few steps, and the helmet is gone. So he goes back for it, and runs again.
    backForHelmet(drive) {
      if (age === 0) {
        stage = pace = 0
        chooseWay(drive)
      }
      if (stage === 0) {
        run(drive, 5)
        if (age < .95) return
        stage = 1
        takeOff()
        hurl(-1.1 * way.x + .4 * way.z, 2.6, -1.1 * way.z - .4 * way.x)
        fromAside(at.x + way.x, at.z + way.z)
      }
      if (stage === 1) {
        // Two more steps, and his hand goes to his head.
        run(drive, 4)
        rig.turn('head', -.1)
        body.touch('armR', 'head', -.1, 1.82, -.03, smooth((age - 1.05) / .2), .2)
        if (age < 1.55) return
        stage = 2
        pace = .4
      }
      if (stage === 2) {
        const dx = shell.at.x - at.x, dz = shell.at.z - at.z, far = Math.hypot(dx, dz) || 1
        const short = .42 / far
        if (walk(at.x + dx * (1 - short), at.z + dz * (1 - short), 3.6, .5) > .15 && age < 3.6) return
        stage = 3
        turned = age
      }
      if (stage === 3) {
        // Down for it, and up with it.
        const t = age - turned, bends = smooth(t / .3) * (1 - smooth((t - .5) / .3))
        face(shell.state === 'loose' ? shell.at.x : at.x + Math.sin(body.yaw), shell.state === 'loose' ? shell.at.z : at.z + Math.cos(body.yaw))
        body.mix(poses.squat, .8 * bends)
        body.stand(seconds, .5 * bends)
        if (t < .4) {
          body.grab('armL', shell.at, bends)
          body.grab('armR', shell.at, bends)
          return
        }
        if (shell.state === 'loose') shell.state = 'held'
        body.touch('armL', 'chest', .14, 1.14, .3, 1, -.2)
        body.touch('armR', 'chest', -.14, 1.14, .3, 1, -.2)
        if (t < .8) return
        stage = 4
        turned = 0
        pace = 0
      }
      const put = age > 6.6 ? smooth((age - 6.6) / .5) : 0
      if (stage === 4) {
        turned += run(drive, 5.4)
        body.touch('armL', 'chest', .14, 1.14, .28, 1, -.2)
        body.touch('armR', 'chest', -.14, 1.14, .28, 1, -.2)
        if (turned < 14 && age < 6.4 && (pace > .4 || turned < .5)) return
        stage = 5
      }
      // Far enough. On with it.
      faceCar(drive)
      body.stand(seconds)
      if (shell.state === 'held') {
        body.touch('armL', 'chest', .15, 1.14 + .62 * put, .3 - .28 * put, 1, -.2)
        body.touch('armR', 'chest', -.15, 1.14 + .62 * put, .3 - .28 * put, 1, -.2)
        if (put >= 1) wear()
      }
    },
    // It lifts him off his feet, over himself and on into a roll. Then he gets up, black from head to foot, and smokes.
    caughtByBlast(drive) {
      if (age === 0) {
        const { point, pilot } = drive, inside = Math.hypot(at.x - point[0], at.z - point[1]) < 1.2
        if (inside) lookOut(drive, pilot.side, 0, 0)
        chooseWay(drive, inside)
        scenes++
        stage = pace = down = 0
        body.halt()
        body.planted = 0
        if (inside) at.y += .5
        launch((inside ? 6.4 : 5.4) * way.x, inside ? 6.6 : 4.4, (inside ? 6.4 : 5.4) * way.z)
        soot = 1
        smokes = 9
        sound.thud(.6)
      }
      body.turnTo(Math.atan2(way.x, way.z), 14, seconds)
      body.roll *= Math.exp(-7 * seconds)
      if (age < 3.7) {
        tumble(drive, 0)
        return
      }
      if (stage < 1) {
        stage = 1
        body.footprints()
      }
      upright(1.3, 3.7)
      const dizzy = smooth((age - 4.8) / .4) * Math.exp(-.5 * Math.max(0, age - 5.2)), puff = age - 5.6
      reel(.6 * dizzy)
      // One cough, and a small cloud comes out of the visor.
      const cough = smooth(puff / .1) * (1 - smooth((puff - .15) / .35))
      rig.turn('chest', .3 * cough)
      rig.turn('head', .25 * cough)
      if (puff >= 0 && puff - seconds < 0) {
        rig.spot('head', 0, 1.69, .2, spot)
        for (let i = 0; i < 9; i++) particles.emit({ x: spot.x, y: spot.y, z: spot.z, vx: (.8 + .5 * random()) * Math.sin(body.yaw) + spread(.25), vy: spread(.2), vz: (.8 + .5 * random()) * Math.cos(body.yaw) + spread(.25), r: .05, g: .05, b: .055, alpha: .7, size: .12, grow: .5, life: .9 + .5 * random(), drag: 2.2, lift: .5, spin: spread(1) })
      }
      body.stand(seconds, .02 * dizzy, 1 + .5 * dizzy)
    },
    getUp(drive) {
      if (nested) {
        if (age < 1.1) return clamber(drive, 1.1)
        nested = false
        body.pitch = 0
        footing = 1.1
        body.footprints()
      } else if (age === 0) {
        footing = 0
        body.footprints()
      }
      upright(1.5, footing)
      // His legs are not with him yet.
      const dizzy = smooth((age - 1.1) / .5) * (.25 + .75 * Math.exp(-.35 * Math.max(0, age - 1.6)))
      reel(dizzy)
      body.stand(seconds, .02 * dizzy, 1 + .7 * dizzy)
      touchHelmet(smooth((age - 1.7) / .4) * (1 - smooth((age - 3.4) / .5)))
    },
    // The door is open. He turns on the seat, puts his feet out and stands up.
    stepOut(drive) {
      const { side } = drive.pilot
      begin(drive, side, 0, 0)
      if (age > steps[2].at) return settleDown(drive, steps[2].at, .7, 3.1, 1.5)
      along(steps, side)
      body.pin(seconds)
    },
    // Up through the window that faces the sky, over its edge, and down.
    climbOut(drive) {
      const { side } = drive.pilot
      // Over the roof, away from the wheels.
      begin(drive, 0, 1, 0)
      const top = climbs[climbs.length - 1].at, lands = top + .55
      if (age <= top) {
        along(climbs, side)
        body.pin(seconds)
        // His hands are on the edge of the window.
        const holds = smooth((age - .5) / .3) * (1 - smooth((age - top + .1) / .1))
        body.grab('armL', car.localToWorld(spot.set(side * .93, 1.12, .75)), holds)
        body.grab('armR', car.localToWorld(spot.set(side * .93, 1.12, .1)), holds)
        start.copy(at)
        return
      }
      if (age <= lands) {
        // He jumps.
        const share = (age - top) / (lands - top)
        car.localToWorld(next.set(0, .5, .42)).addScaledVector(outward, 2.35)
        next.y = body.floorAt(next.x, next.z) + .62
        at.lerpVectors(start, next, share)
        at.y = THREE.MathUtils.lerp(start.y, next.y, share * share) + .5 * share * (1 - share)
        body.towards(share < .6 ? poses.stand : poses.squat, 9, seconds)
        windmill(.5 * Math.sin(Math.PI * share))
        return body.pin(seconds)
      }
      if (stage < 1) {
        sound.thud(.35)
        dust(8)
      }
      settleDown(drive, lands, .7, 3.7, 1.2)
    },
    // Out of the window at the ground on his hands and knees.
    crawlOut(drive) {
      const { side } = drive.pilot
      begin(drive, side, 0, 0)
      const end = crawls[crawls.length - 1].at
      if (age > end) return settleDown(drive, end, .8, 3.6, 1.2)
      along(crawls, side, 6)
      const t = 5.4 * age, moves = smooth((age - .8) / .3) * (1 - smooth((age - 2.8) / .3))
      if (moves) {
        rig.turn('upperArmL', .5 * moves * Math.sin(t))
        rig.turn('upperArmR', -.5 * moves * Math.sin(t))
        rig.turn('thighL', -.4 * moves * Math.sin(t + .4))
        rig.turn('thighR', .4 * moves * Math.sin(t + .4))
        rig.turn('hips', 0, .12 * moves * Math.sin(t), .1 * moves * Math.sin(t))
      }
      if (age < 1.2) return body.pin(seconds)
      body.lie(seconds)
    },
    // The doors are stuck in the wall. Through the car, and out at the back.
    tailgateOut(drive) {
      begin(drive, 0, 0, 1)
      const end = tails[tails.length - 1].at
      if (age > end) return settleDown(drive, end, .7, 4.2, 0, -2.3)
      along(tails, 1, 7)
      body.pin(seconds)
    },
    // Both hands on his helmet. This cannot be true.
    handsOnHelmet(drive) {
      if (age === 0) fromAside(drive.point[0], drive.point[1])
      faceCar(drive)
      const up = smooth((age - .25) / .5) * (1 - smooth((age - 3.9) / .5)), no = smooth((age - 1.4) / .3) * (1 - smooth((age - 3.4) / .4))
      rig.turn('spine', -.1 * up + .12 * no)
      rig.turn('chest', -.08 * up, 0, .05 * no * Math.sin(2.4 * age))
      rig.turn('head', -.12 * up + .3 * no, .4 * no * Math.sin(5.6 * age))
      body.stand(seconds, .03 * up)
      body.touch('armL', 'head', .17, 1.76, .02, up, .1)
      body.touch('armR', 'head', -.17, 1.76, .02, up, .1)
    },
    // Up to the car, one good kick, and then he hops about with his foot in his hands.
    kick(drive) {
      if (age === 0) {
        // The nearest side of the car, a leg away.
        const { point, heading } = drive, cos = Math.cos(heading), sin = Math.sin(heading), dx = at.x - point[0], dz = at.z - point[1]
        const ahead = dx * cos + dz * sin, right = dz * cos - dx * sin, half = drive.wreck.rest === 'side' ? .75 : .86, behind = Math.abs(ahead) > 2.1 && Math.abs(right) < 1.3
        const a = behind ? Math.sign(ahead) * 2 : clamp(ahead, -1.3, 1.3), r = behind ? clamp(right, -.6, .6) : Math.sign(right) * half
        last.set(point[0] + a * cos - r * sin, 0, point[1] + a * sin + r * cos)
        const off = .74, oa = behind ? Math.sign(ahead) * off : 0, or = behind ? 0 : Math.sign(right) * off
        target.set(last.x + oa * cos - or * sin, 0, last.z + oa * sin + or * cos)
        stage = pace = 0
      }
      const swings = kickAt - .5
      if (age < swings - .25 && stage < 1 && walk(target.x, target.z, 1.9)) return
      if (stage < 1) {
        stage = 1
        fromAside(last.x, last.z)
      }
      const t = age - kickAt, back = smooth((t + .5) / .28) * (1 - smooth((t + .16) / .14)), hits = smooth((t + .16) / .15) * (1 - smooth((t - .1) / .25))
      face(last.x, last.z)
      const hurts = smooth((t - .15) / .3) * (1 - smooth((t - 2.3) / .4))
      rig.turn('spine', .22 * back - .2 * hits + .3 * hurts)
      rig.turn('chest', .1 * hurts)
      rig.turn('head', .15 * hurts - .5 * hurts * Math.max(0, Math.sin(7 * t)))
      rig.turn('upperArmL', -.7 * hits, 0, .9 * Math.max(back, hits))
      rig.turn('upperArmR', .7 * hits, 0, -.9 * Math.max(back, hits))
      // Away from the car with every hop.
      const beat = 7.2 * t, away = hurts * .42 * seconds
      body.hop = .13 * hurts * Math.abs(Math.sin(beat))
      if (hurts > .1) {
        const dx = at.x - last.x, dz = at.z - last.z, far = Math.hypot(dx, dz) || 1
        at.x += away * dx / far
        at.z += away * dz / far
        body.yaw += .5 * hurts * seconds
        if (body.hop > .03) for (const name of soles) {
          body.feet[name].x += away * dx / far
          body.feet[name].z += away * dz / far
        }
      }
      body.stand(seconds, .04 * hurts)
      const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), legs = Math.max(back, hits, hurts)
      if (legs > .01) {
        // The place of his right foot, ahead of him, up and to his left.
        const ahead = -.42 * back + .72 * hits + .3 * hurts, up = .3 * back + .42 * hits + .62 * hurts, aside = -.1 * (1 - hurts)
        const floor = body.floorAt(at.x, at.z) + body.hop
        spot.set(at.x + ahead * sin + aside * cos, floor + .1 + up, at.z + ahead * cos - aside * sin)
        next.set(sin - .5 * cos * hurts, .3, cos + .5 * sin * hurts).normalize()
        rig.reach('legR', spot, next, legs)
        if (hurts > .02) {
          bones.footR.getWorldPosition(spot)
          spot.y += .04
          body.grab('armR', spot, hurts)
          body.grab('armL', spot, hurts)
        }
      }
      if (t >= 0 && t - seconds < 0) {
        sound.clang(.7)
        sound.thud(.5)
        bones.footR.getWorldPosition(spot)
        dust(5, spot.x, spot.z)
      }
    },
    // It is what it is. Off to the nearest kerb, if there is one.
    sitOnKerb(drive) {
      if (age === 0) {
        stage = pace = 0
        nearestKerb(drive)
      }
      const up = smooth((age - .3) / .3) * (1 - smooth((age - 1.5) / .3))
      if (age < 1.8) {
        faceCar(drive)
        if (up > 0) body.mix(poses.shrug, up)
        return body.stand(seconds)
      }
      if (stage === 0) {
        if (age < 12 && walk(target.x, target.z, 1.5)) return
        stage = 1
        fromAside(last.x, last.z)
        turned = age
      }
      if (stage === 1) {
        face(last.x, last.z)
        body.stand(seconds)
        if (age - turned < .9) return
        stage = 2
        turned = age
      }
      const t = age - turned
      level()
      over = t > 5.4
      body.towards(t < .45 ? poses.squat : poses.rest, t < .45 ? 5 : 4, seconds)
      rig.turn('chest', .025 * Math.sin(1.9 * t))
      const no = smooth((t % 7 - 3) / .3) * (1 - smooth((t % 7 - 4.6) / .4))
      rig.turn('head', .2 * (1 - no), .34 * no * Math.sin(6.5 * t))
      body.lower(seconds)
    },
    // Off with it, up over his head, and down on the road.
    throwHelmet(drive) {
      if (age === 0) fromAside(drive.point[0], drive.point[1])
      faceCar(drive)
      const reach = smooth(age / .45), off = smooth((age - .55) / .35), over = smooth((age - .95) / .35), down = smooth((age - 1.4) / .16), ends = smooth((age - 1.75) / .4)
      rig.turn('spine', -.22 * over * (1 - down) + .5 * down * (1 - ends))
      rig.turn('chest', -.1 * over * (1 - down) + .25 * down * (1 - ends))
      rig.turn('head', .2 * reach * (1 - over) + .2 * ends)
      body.stand(seconds, .12 * down * (1 - ends))
      if (age >= .55 && shell.state === 'worn') takeOff()
      // From the sides of his head up, back over it, and down in front of him.
      const up = 1.72 + .32 * off + .1 * over - 1.05 * down, ahead = .03 - .12 * over + .5 * down, share = reach * (1 - ends)
      body.touch('armL', 'chest', .15, up, ahead, share, -.3)
      body.touch('armR', 'chest', -.15, up, ahead, share, -.3)
      if (age >= 1.52 && shell.state === 'held') {
        const sin = Math.sin(body.yaw + .5), cos = Math.cos(body.yaw + .5)
        hurl(2.6 * sin, -5.2, 2.6 * cos)
      }
      // What is left to say about it.
      if (ends > 0) {
        const no = ends * (1 - smooth((age - 3.6) / .5))
        body.touch('armL', 'hips', .2, 1.02, .04, no, .1)
        body.touch('armR', 'hips', -.2, 1.02, .04, no, .1)
      }
    },
    // To whoever is looking: nothing has happened.
    wave() {
      face(view.x, view.z)
      over = age > 5.6
      const up = smooth((age - .3) / .4) * (1 - smooth((age - 4.6) / .5)), swing = Math.sin(8.5 * age)
      rig.turn('chest', 0, 0, .05 * up * swing)
      rig.turn('head', -.06 * up, 0, .12 * up)
      rig.turn('upperArmR', 0, 0, -(2.5 + .12 * swing) * up)
      rig.turn('foreArmR', 0, 0, -(.25 + .38 * swing) * up)
      rig.turn('upperArmL', -.25 * up, 0, .1 * up)
      rig.turn('foreArmL', -1.2 * up)
      body.stand(seconds)
    },
  }

  // Up from the ground, over a squat.
  function upright(takes: number, since = 0) {
    level()
    const share = (age - since) / takes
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

  // Along a line of places, each with the way he faces and the pose he has there.
  type Key = { at: number; x: number; y: number; z: number; out?: number; pose: typeof poses.stand; pitch?: number; turn?: number }
  const last = new THREE.Vector3(), next = new THREE.Vector3(), outward = new THREE.Vector3()
  // A key is a place in the space of the car, on the side `pilot.side`. With `out` it is `y` metres over the ground, that far from the car.
  function placeOf({ x, y, z, out }: Key, side: number, to: THREE.Vector3) {
    if (out === undefined) return car.localToWorld(to.set(x * side, y, z))
    car.localToWorld(to.set(0, .5, z)).addScaledVector(outward, out)
    to.y = body.floorAt(to.x, to.z) + y
    return to
  }
  function along(keys: readonly Key[], side: number, drawn = 8) {
    let i = 0
    while (i < keys.length - 1 && age > keys[i].at) i++
    const key = keys[i], before = keys[i - 1], since = before?.at ?? 0, share = smooth((age - since) / (key.at - since))
    placeOf(key, side, next)
    if (before) placeOf(before, side, last)
    else last.copy(start)
    at.lerpVectors(last, next, share)
    body.towards(key.pose, drawn, seconds)
    // On the way over an edge he goes up first.
    const ease = 1 - Math.exp(-7 * seconds)
    body.turnTo(Math.atan2(outward.x, outward.z) + (key.turn ?? 0), 6, seconds)
    body.pitch += ((key.pitch ?? 0) - body.pitch) * ease
    body.roll -= body.roll * ease
    return i
  }
  // The way out of the car on the map: to a side of it, or behind it.
  function lookOut(drive: Drive, x: number, y: number, z: number) {
    outward.set(x, y, z).transformDirection(car.matrixWorld)
    if (Math.hypot(outward.x, outward.z) < .2) outward.set(-Math.sin(drive.heading), 0, Math.cos(drive.heading))
    outward.y = 0
    outward.normalize()
    way.x = outward.x
    way.z = outward.z
    scenes++
  }
  // The camera shows him from the side when he turns to something, a little from the front.
  function fromAside(x: number, z: number) {
    const dx = x - at.x, dz = z - at.z, far = Math.hypot(dx, dz) || 1
    way.x = -dz / far
    way.z = dx / far
    scenes++
  }

  // Walk to a place and stop there. Returns the metres that are left.
  function walk(x: number, z: number, speed: number, running = 0) {
    const dx = x - at.x, dz = z - at.z, far = Math.hypot(dx, dz)
    if (far < .12 && pace < .5) {
      pace = 0
      body.halt()
      body.towards(poses.stand, 7, seconds)
      body.stand(seconds)
      return 0
    }
    const off = body.turnTo(Math.atan2(dx, dz), 5.5, seconds)
    const wanted = Math.min(speed, .25 + 2.2 * far) * clamp(1.5 - off, .12, 1)
    pace += (wanted - pace) * (1 - Math.exp(-6 * seconds))
    level()
    body.towards(poses.stand, 8, seconds)
    body.go(Math.min(pace, far / Math.max(seconds, .001)), running, seconds)
    return far
  }
  // Away from the car, in the way that has the most room.
  function chooseWay(drive: Drive, out = false) {
    const { point } = drive, dx = out ? outward.x : at.x - point[0], dz = out ? outward.z : at.z - point[1]
    choose(drive, at, Math.atan2(dz, dx), 0, 16)
    scenes++
  }
  // Run on that way, and stop before whatever stands there. Returns the metres that he has made.
  function run(drive: Drive, speed: number) {
    const free = room(drive, at.x + 1.4 * way.x, at.z + 1.4 * way.z), off = body.turnTo(Math.atan2(way.x, way.z), 9, seconds)
    pace += (speed * clamp((free - .2) / .5) * clamp(1.6 - off, .1, 1) - pace) * (1 - Math.exp(-4.5 * seconds))
    level()
    body.towards(poses.stand, 9, seconds)
    body.go(pace, clamp((pace - 1.4) / 2.4), seconds)
    return pace * seconds
  }
  // Out of breath, his hands on his knees. When it goes off he ducks.
  function pant(drive: Drive, since: number) {
    faceCar(drive)
    const blown = drive.wreck.blasts ? drive.wreck.age : 9, ducks = smooth(blown / .12) * (1 - smooth((blown - .7) / .5)), bends = smooth((since - .3) / .4) * (1 - ducks) * (1 - smooth((since - 4.5) / .6)), breath = Math.sin(7 * since)
    rig.turn('spine', .5 * bends + .3 * ducks + .03 * bends * breath)
    rig.turn('chest', .25 * bends + .3 * ducks)
    rig.turn('head', -.55 * bends + .2 * ducks)
    body.stand(seconds, .1 * bends + .3 * ducks)
    const knees = ducks > .1 ? 0 : bends
    if (ducks > .1) {
      body.touch('armL', 'head', .12, 1.86, .02, ducks, .1)
      body.touch('armR', 'head', -.12, 1.86, .02, ducks, .1)
    } else {
      body.touch('armL', 'shinL', .11, .6, .1, knees, .5)
      body.touch('armR', 'shinR', -.11, .6, .1, knees, .5)
    }
  }
  // Stand there and look at something.
  function face(x: number, z: number) {
    pace = 0
    body.halt()
    level()
    body.turnTo(Math.atan2(x - at.x, z - at.z), 4, seconds)
    body.towards(poses.stand, 6, seconds)
  }
  const faceCar = ({ point }: Drive) => face(point[0], point[1])
  const target = new THREE.Vector3()

  // After his way out: up on his feet, and a few steps back to look at it.
  function settleDown(drive: Drive, from: number, takes: number, far: number, aside: number, right = 0) {
    if (age < from + takes) {
      if (stage < 1) {
        stage = 1
        body.footprints()
      }
      upright(takes, from)
      return body.stand(seconds, .5 * (1 - smooth((age - from) / takes)))
    }
    if (stage < 2) {
      stage = 2
      car.localToWorld(target.set(right, .5, aside)).addScaledVector(outward, far)
    }
    if (stage === 2 && !walk(target.x, target.z, 1.5)) stage = 3
    if (stage < 3) return
    faceCar(drive)
    body.stand(seconds)
  }

  // The keys of each way out. The last one stands him on the ground.
  const steps: readonly Key[] = [
    { at: .75, x: .5, y: .72, z: .5, pose: poses.perch }, { at: 1.25, x: .98, y: .78, z: .42, pose: poses.perch }, { at: 1.75, x: 0, y: .8, z: .42, out: 1.55, pose: poses.squat },
  ]
  const climbs: readonly Key[] = [
    { at: .7, x: .42, y: .74, z: .42, pose: poses.tuck }, { at: 1.5, x: 1, y: .8, z: .42, pose: poses.stand }, { at: 2.1, x: 1.12, y: 1.25, z: .42, pose: poses.perch }, { at: 2.5, x: 1.12, y: 1.5, z: .42, pose: poses.perch },
  ]
  const crawls: readonly Key[] = [
    { at: .9, x: .35, y: .98, z: .42, pose: poses.crawl, pitch: 1.35 }, { at: 3, x: 0, y: .32, z: .42, out: 2.15, pose: poses.crawl, pitch: 1.35 }, { at: 3.5, x: 0, y: .5, z: .42, out: 2.2, pose: poses.squat, pitch: .5 },
  ]
  const tails: readonly Key[] = [
    { at: 1.2, x: 0, y: .98, z: 1.05, pose: poses.crawl, pitch: 1.2 }, { at: 1.9, x: 0, y: 1.02, z: 1.75, pose: poses.tuck, pitch: .3 }, { at: 2.3, x: 0, y: .98, z: 2.02, pose: poses.perch }, { at: 2.75, x: 0, y: .8, z: 2, out: 2.75, pose: poses.squat },
  ]

  // `target` is where he sits down, and `last` what he looks at then.
  function nearestKerb({ point, heading }: Drive) {
    const cos = Math.cos(heading), sin = Math.sin(heading)
    let nearest = 9
    target.copy(at)
    last.set(point[0], 0, point[1])
    for (const [[ax, az], [bx, bz]] of kerbs) {
      if (Math.min(Math.abs(ax - at.x), Math.abs(bx - at.x)) > 40) continue
      const ex = bx - ax, ez = bz - az, t = clamp(((at.x - ax) * ex + (at.z - az) * ez) / (ex * ex + ez * ez || 1)), x = ax + t * ex, z = az + t * ez, far = Math.hypot(x - at.x, z - at.z)
      if (far >= nearest) continue
      // Not through the car, and not next to it.
      let shut = false
      for (let i = 1; i <= 8 && !shut; i++) {
        const dx = at.x + (x - at.x) * i / 8 - point[0], dz = at.z + (z - at.z) * i / 8 - point[1]
        shut = Math.abs(dx * cos + dz * sin) < berth.long && Math.abs(dz * cos - dx * sin) < berth.wide
      }
      if (shut) continue
      nearest = far
      target.set(x, 0, z)
    }
  }

  function begin(drive: Drive, x: number, y: number, z: number) {
    if (age > 0) return
    start.copy(at)
    stage = pace = 0
    lookOut(drive, x, y, z)
  }

  // The helmet leaves the figure as a joint of its own, so it costs no draw call.
  const { bones } = body.figure, { helmet } = bones, home = helmet.position.clone(), shell = { at: new THREE.Vector3(), velocity: new THREE.Vector3(), turn: new THREE.Quaternion(), spin: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), rate: 0, state: 'worn' as 'worn' | 'held' | 'loose' }
  const shellRadius = .17, soles = ['footL', 'footR'] as const
  function wear() {
    if (shell.state === 'worn') return
    shell.state = 'worn'
    bones.head.add(helmet)
    helmet.position.copy(home)
    helmet.quaternion.identity()
    helmet.scale.setScalar(1)
    body.figure.setFace('helmet')
  }
  function takeOff() {
    helmet.getWorldPosition(shell.at)
    helmet.getWorldQuaternion(shell.turn)
    body.figure.setFace('bare')
    helmet.scale.setScalar(1)
    body.figure.group.children[0].attach(helmet)
    shell.state = 'held'
  }
  function hurl(x: number, y: number, z: number) {
    shell.state = 'loose'
    shell.velocity.set(x, y, z)
    shell.axis.set(z, 0, -x).normalize()
    shell.rate = 9
  }
  // Where the helmet is, once it is off his head.
  function carryShell() {
    if (shell.state === 'worn') return
    const { at: place, velocity: speed, turn, spin, axis } = shell
    if (shell.state === 'held') {
      bones.handL.getWorldPosition(place).add(bones.handR.getWorldPosition(spot)).multiplyScalar(.5)
      place.y += .05
      body.figure.group.getWorldQuaternion(turn)
    } else {
      speed.y -= 9.81 * seconds
      place.addScaledVector(speed, seconds)
      const floor = body.floorAt(place.x, place.z) + shellRadius
      if (place.y <= floor) {
        if (speed.y < -1.2) sound.knock(clamp(-.13 * speed.y, .2, .9))
        place.y = floor
        speed.y = speed.y < -.9 ? -.48 * speed.y : 0
        const keeps = Math.exp(-(speed.y ? 0 : 1.1) * seconds)
        speed.x *= keeps
        speed.z *= keeps
        const pace = Math.hypot(speed.x, speed.z)
        shell.rate = pace / shellRadius
        if (pace > .05) axis.set(speed.z / pace, 0, -speed.x / pace)
      }
      turn.premultiply(spin.setFromAxisAngle(axis, shell.rate * seconds))
    }
    const root = body.figure.group.children[0]
    helmet.position.copy(root.worldToLocal(spot.copy(place)))
    helmet.quaternion.copy(root.getWorldQuaternion(spin).invert().multiply(turn))
    helmet.updateMatrixWorld(true)
  }

  const { material } = body.figure.mesh
  function tint() { material.color.setScalar(1 - .8 * soot) }
  // Wisps rise from him, fewer and fewer.
  function fume() {
    smokes -= seconds
    fumes += Math.min(1, smokes / 5) * 22 * seconds
    for (; fumes >= 1; fumes--) {
      rig.spot(random() < .5 ? 'chest' : 'head', spread(.16), 1.2 + .6 * random(), spread(.12), spot)
      particles.emit({ x: spot.x, y: spot.y, z: spot.z, vx: spread(.12), vy: .5 + .4 * random(), vz: spread(.12), r: .09, g: .09, b: .095, alpha: .42, size: .14, grow: .6, life: 1 + .7 * random(), drag: .8, lift: .4, spin: spread(1) })
    }
  }

  function touchHelmet(share: number) { if (share > 0) body.touch('armR', 'head', -.13, 1.78, .05, share) }

  return {
    way,
    get scenes() { return scenes },
    // Nothing new comes from here on.
    get over() { return over },
    reset() {
      act = -1
      over = nested = false
      nest = undefined
      soot = smokes = leaves = 0
      tint()
      wear()
    },
    // One frame of what he does now.
    play(drive: Drive, dt: number) {
      seconds = dt
      const { pilot } = drive
      if (pilot.event !== act) {
        act = pilot.event
        age = 0
        over = false
        seed = pilot.seed
        if (body.figure.group.parent !== scene) body.leaveSeat(scene)
      } else age += dt * (pilot.hurry && driverEvents[act].out ? rush : 1)
      const { id } = driverEvents[act]
      acts[id](drive)
      body.hands(dt)
      carryShell()
      tint()
      if (smokes > 0) fume()
      // They fall off him wherever he goes.
      if (leaves > 0 && !nested && driverEvents[act].group !== 'throw') {
        leaves -= dt
        if (random() < 14 * dt * Math.min(1, leaves / 2)) shed(1, .25)
      }
    },
  }
}
