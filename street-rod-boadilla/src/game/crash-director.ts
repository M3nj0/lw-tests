// Plays a crash that ends the race like a stunt in a film. It reads the drive and never writes it: the simulation takes the same ticks
// with it and without it, only fewer of them for each real second.
import { MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import { angleBetween } from './chase.ts'
import { angleIds, angles, clearView, isPost, type AngleId, type Point, type Setup, type Subject } from './crash-shots.ts'
import { createObstacles } from './collision.ts'
import type { Drive } from './course.ts'
import type { Cast } from './driver-show.ts'
import { detail } from './random.ts'
import { felling } from './wreck.ts'

// A moment of slow motion, in real seconds: it eases in, holds and eases out.
type Dip = { age: number; hold: number; depth: number }
const ease = { in: .06, out: .4 }
const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

export const slowest = .2
// The impact holds longer the harder it is. The top of a tumble slows down a little once more.
const impact = { least: .5, most: 1.2, from: 28, to: 55 } // seconds, and m/s
// An explosion slows the game down once more. The camera is there `ahead` of it, stands back, and shakes with it in full for a while.
const explosion = { depth: 1.5, hold: .6, ahead: .7, waits: 3.4, linger: 4.6, quake: 1.6, stands: [1.6, 1.3, 1] } as const
const apex = { depth: 1.6, hold: .35, after: .45, high: .7 } // times the slowest, seconds, seconds and metres

// Real seconds: no shot is shorter than `least`, a long one gives way at the next beat or after `most`, `linger` shows how the wreck lies,
// `leave` a car that drives on, and the camera takes `back` to travel home.
const cuts = { least: .95, most: 2.4, linger: 3, leave: .35, back: 1.15, shots: 3 }
// A shot must look from another side than the last one, in radians.
const turned = .5
// How long something may hide the car, and how much of the shake of the chase camera reaches a shot.
const hidden = .12, shaken = .55
// Degrees. It widens to keep the car and what it hits in the picture.
const widest = 74
const away = 15.5, closest = 2.5 // metres

// The camera that films the driver by himself: metres and degrees, the ways from him that it tries, from where he is going, and the seconds
// for which something may hide him.
const solo = { far: [5.6, 4.4, 7.4], high: 1.15, lens: 34, ways: [.42, .85, 1.35, 2, 2.7], hidden: .3 } as const

export type Jolt = { slide: number; rise: number; roll: number; pan: number; tilt: number }
// Where the car is on the screen: its middle and its nose, as a unit vector.
export type Star = { centre: Vector3; nose: Vector3 }
type Way = { angle: number; radius: number; height: number; high: number }

export function createCrashDirector(ground: (x: number, z: number) => number = () => 0, bystander?: { visible: boolean; position: Point }) {
  const dips: Dip[] = Array.from({ length: 4 }, () => ({ age: Infinity, hold: 0, depth: 1 }))
  let enabled = true, depth = slowest, crashes = 0, rising = false, rate = 1

  // Something worth a cut has happened since the last one, and the first shot of a crash is due.
  let beat = false, due = false
  let shot: Setup | undefined, last: AngleId | undefined, shots = 0, blasts = 0, quake = 0, age = 0, since = 0, blind = 0, lens = 60, still = 0, slams = 0, tall = 0, forced: AngleId | undefined, wanted: AngleId | undefined
  // The way home, 0 to 1, or 1 when the camera is at the chase.
  let home = 1
  const eye: Point = { x: 0, y: 0, z: 0 }, trial: Point = { x: 0, y: 0, z: 0 }, focus = new Vector3(), aim = new Vector3(), look = new Vector3(), right = new Vector3(), view = new Quaternion()
  const left: Way = { angle: 0, radius: 0, height: 0, high: 0 }
  const subject: Subject = { x: 0, y: 0, z: 0, noseX: 1, noseY: 0, noseZ: 0, speed: 0, struck: false, post: false, gave: false, hitX: 0, hitZ: 0, run: 0 }
  const scene = { obstacles: createObstacles(), gone: [] as readonly number[], ground }
  const tried: AngleId[] = [], crown = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0 }))
  // The scene of the driver that is on the screen, how far it has got, and where the camera stands from him.
  const star = { scenes: 0, wait: 0, on: false, age: 0, blind: 0, turn: 0, far: 0, high: 0 }
  let leafy = 0 // metres, the radius of the crown of a tree that comes down across the car, or 0

  function dip(hold: number, to: number) {
    // The one that has finished, or the one that is nearest to its end.
    const free = dips.reduce((oldest, one) => one.age - one.hold > oldest.age - oldest.hold ? one : oldest)
    Object.assign(free, { age: 0, hold, depth: Math.min(1, to) })
  }

  function reset() {
    for (const one of dips) one.age = Infinity
    crashes = shots = blasts = quake = age = since = blind = still = 0
    rising = beat = due = star.on = false
    star.scenes = 0
    shot = last = forced = undefined
    home = rate = 1
  }

  // Whether the crown of the tree that comes down is around a point or between it and the car. It counts as it will lie, from the crack on,
  // so that the camera does not wait where the tree falls.
  function buried(at: Point) {
    if (!leafy) return false
    const dx = subject.x - at.x, dy = subject.y - at.y, dz = subject.z - at.z, long = dx * dx + dy * dy + dz * dz || 1
    for (const { x, y, z } of crown) {
      const share = ((x - at.x) * dx + (y - at.y) * dy + (z - at.z) * dz) / long
      if (Math.hypot(x - at.x, y - at.y, z - at.z) < leafy + .5) return true
      // Leaves that lie behind the middle of the car hide nothing.
      if (share > 0 && share < 1 && Math.hypot(at.x + share * dx - x, at.y + share * dy - y, at.z + share * dz - z) < leafy) return true
    }
    return false
  }

  // The middle of the car and both of its ends.
  function sees(at: Point) {
    const { x, y, z, noseX, noseY, noseZ, run } = subject
    if (buried(at)) return false
    return clearView(scene, at, x, y + .2, z, run) && clearView(scene, at, x + 1.5 * noseX, y + .2 + 1.5 * noseY, z + 1.5 * noseZ, run)
      && clearView(scene, at, x - 1.5 * noseX, y + .2 - 1.5 * noseY, z - 1.5 * noseZ, run)
  }

  // Find a place for an angle from which the car is in plain sight now and, for the ones that move by themselves, a moment later.
  function stage(angle: AngleId, { wreck, speed, roll, heading }: Drive, slot: number): Setup | undefined {
    const first = detail(wreck.seed, 60 + slot, 1) < .5 ? -1 : 1, { eye: at, sides } = angles[angle]
    const floor = ground(subject.x, subject.z), base = Math.max(Number.isFinite(floor) ? floor + .55 : -Infinity, Math.min(subject.y, floor + 1.4))
    for (const far of wreck.blasts || wreck.fuse ? explosion.stands : sides) for (const side of [first, -first] as (-1 | 1)[]) {
      const setup: Setup = { angle, side, far, x: subject.x, y: base, z: subject.z, wayX: wreck.wayX, wayZ: wreck.wayZ, turn: 0 }
      // Of a car on its side it shows the wheels, and not the roof.
      setup.turn = angle === 'orbit' ? wreck.rest === 'side' ? heading + Math.sign(roll) * Math.PI / 2 - side * .8 : Math.atan2(eye.z - subject.z, eye.x - subject.x) + side * .9 : 4.5 + .34 * Math.min(26, speed)
      let open = true
      for (const later of angle === 'orbit' ? [0, 1, 2] : [0]) {
        at(setup, subject, later, trial)
        open &&= sees(trial)
      }
      if (!open) continue
      at(setup, subject, 0, trial)
      // A cut to almost the same picture looks like a fault.
      if (shot && Math.abs(angleBetween(Math.atan2(eye.z - subject.z, eye.x - subject.x), Math.atan2(trial.z - subject.z, trial.x - subject.x))) < turned && Math.abs(trial.y - eye.y) < 3) continue
      return setup
    }
  }

  // Cut to another angle, drawn from those that fit and can see the car.
  function cut(drive: Drive) {
    const { cause = 'square', seed, live } = drive.wreck, slot = shots + 8 * since
    tried.length = 0
    let next: Setup | undefined
    if (wanted) {
      next = stage(wanted, drive, slot)
      forced = next && wanted
      wanted = undefined
    }
    while (!next && tried.length < angleIds.length) {
      let sum = 0
      const weigh = (id: AngleId) => {
        // What was hidden may do from the other side.
        if (tried.includes(id) || id === last && blind <= hidden) return 0
        const { fits, later } = angles[id]
        // From above, the smoke of a fire hides everything.
        const smoky = id === 'overhead' && (drive.wreck.blasts || drive.wreck.fuse) ? .15 : 1
        return smoky * (shots ? later * (id === 'orbit' && live ? .4 : 1) : fits[cause] ?? 0)
      }
      for (const id of angleIds) sum += weigh(id)
      if (!sum) break
      let pick = detail(seed, 40 + slot, tried.length) * sum
      const id = angleIds.find(id => (pick -= weigh(id)) < 0) ?? angleIds[0]
      tried.push(id)
      next = stage(id, drive, slot)
    }
    beat = due = false
    if (!next) return false
    shot = next
    last = next.angle
    shots++
    age = blind = 0
    home = 0
    focus.set(subject.x, subject.y, subject.z)
    lens = 0
    return true
  }

  // Let go of the car. The camera goes back round it on the side that is open, or over it.
  function leave(chase: Vector3) {
    shot = undefined
    home = 1e-6
    left.radius = Math.hypot(eye.x - subject.x, eye.z - subject.z)
    left.height = eye.y - subject.y
    const start = Math.atan2(eye.z - subject.z, eye.x - subject.x), turn = angleBetween(start, Math.atan2(chase.z - subject.z, chase.x - subject.x))
    let best = Infinity, leaves = 0
    for (const [way, high] of [[turn, 0], [turn, 3], [turn - Math.sign(turn) * 2 * Math.PI, 0], [turn, 7]]) {
      let shut = 0, under = 0
      left.angle = way
      left.high = high
      for (let i = 1; i < 6; i++) {
        travel(i / 6, chase, trial)
        if (buried(trial)) under++
        if (buried(trial) || !clearView(scene, trial, subject.x, subject.y + .4, subject.z, subject.run)) shut++
      }
      if (shut >= best) continue
      best = shut
      leaves = under
      wayHome.angle = way
      wayHome.high = high
      if (!shut) break
    }
    Object.assign(left, wayHome)
    // Every way leads through the crown of a fallen tree, or it is already around the camera. Cut to the chase.
    if (leaves || buried(eye)) home = 1
  }
  const wayHome = { angle: 0, high: 0 }

  // A point of the way home, round the car, that ends where the chase camera is by then.
  function travel(share: number, chase: Vector3, out: Point) {
    const end = Math.atan2(chase.z - subject.z, chase.x - subject.x), angle = end - (1 - share) * left.angle
    const radius = MathUtils.lerp(left.radius, Math.hypot(chase.x - subject.x, chase.z - subject.z), share)
    out.x = subject.x + radius * Math.cos(angle)
    out.z = subject.z + radius * Math.sin(angle)
    out.y = subject.y + MathUtils.lerp(left.height, chase.y - subject.y, share) + left.high * Math.sin(Math.PI * share)
    const floor = ground(out.x, out.z)
    if (Number.isFinite(floor)) out.y = Math.max(out.y, floor + .5)
  }

  // Find a place from which the driver is in plain sight, with the car behind him if it can be.
  function stageStar(cast: Cast, seed: number) {
    const { x, y, z, wayX, wayZ } = cast, low = sightOf(cast)
    const ahead = Math.atan2(wayZ, wayX), first = detail(seed, 66, star.scenes) < .5 ? -1 : 1
    for (const off of solo.ways) for (const far of solo.far) for (const side of [first, -first]) {
      const turn = ahead + side * off
      trial.x = x + far * Math.cos(turn)
      trial.z = z + far * Math.sin(turn)
      trial.y = Math.max(ground(trial.x, trial.z) || -Infinity, y - 1) + solo.high
      if (buried(trial) || !clearView(scene, trial, x, low, z) || !clearView(scene, trial, x + 1.5 * wayX, y + .3, z + 1.5 * wayZ) || crosses(trial, x, z)) continue
      Object.assign(star, { on: true, age: 0, blind: 0, turn, far })
      return true
    }
    return false
  }
  // Whether the car stands between the camera and him, or around the camera.
  function crosses(at: Point, x: number, z: number) {
    const dx = x - at.x, dz = z - at.z, share = clamp(((subject.x - at.x) * dx + (subject.z - at.z) * dz) / (dx * dx + dz * dz))
    if (share < .75 && Math.hypot(at.x + share * dx - subject.x, at.z + share * dz - subject.z) < 1.9) return true
    // And the one who starts the race, if she is there.
    if (!bystander?.visible) return false
    const { x: px, z: pz } = bystander.position, along = clamp(((px - at.x) * dx + (pz - at.z) * dz) / (dx * dx + dz * dz))
    return along < .95 && Math.hypot(at.x + along * dx - px, at.z + along * dz - pz) < .3 + .5 * (1 - along)
  }
  // The height at which one has to see him: his legs too, once he stands.
  const sightOf = ({ x, y, z }: Cast) => y - ground(x, z) > .8 ? y - .3 : y + .3

  // Where the camera stands from him now, in `trial`.
  function placeStar(seconds: number) {
    trial.x = focus.x + star.far * Math.cos(star.turn)
    trial.z = focus.z + star.far * Math.sin(star.turn)
    const floor = ground(trial.x, trial.z)
    const height = (Number.isFinite(floor) ? Math.max(floor, focus.y - 1.6) : focus.y - 1) + solo.high
    trial.y = star.age ? eye.y + (height - eye.y) * (1 - Math.exp(-seconds * 5)) : height
    if (Number.isFinite(floor)) trial.y = Math.max(trial.y, floor + .4)
  }

  // Follow him, at the pace of the game, from in front of him. Returns false when there is nothing more to see.
  function filmStar(camera: PerspectiveCamera, cast: Cast | undefined, drive: Drive, jolt: Jolt, seconds: number) {
    if (!cast || cast.scenes < star.scenes) star.scenes = cast?.scenes ?? 0
    if (cast && cast.scenes !== star.scenes) {
      // Without a clear view it tries again in a moment.
      if ((star.wait -= seconds) <= 0 && stageStar(cast, drive.wreck.seed)) {
        star.scenes = cast.scenes
        focus.set(cast.x, cast.y, cast.z)
      } else if (star.wait <= 0) star.wait = .12
    } else star.wait = 0
    if (!star.on) return false
    if (!cast) {
      star.on = false
      return false
    }
    const { x, y, z } = cast
    star.age += seconds
    star.turn += .035 * seconds
    focus.lerp(look.set(x, y, z), star.age ? 1 - Math.exp(-seconds * 16) : 1)
    placeStar(seconds)
    star.blind = clearView(scene, trial, x, sightOf(cast), z) && !crosses(trial, x, z) ? 0 : star.blind + seconds
    if (star.blind > solo.hidden) {
      if (!stageStar(cast, drive.wreck.seed)) {
        star.on = false
        return false
      }
      placeStar(seconds)
    }
    Object.assign(eye, trial)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(focus.x, focus.y + .12, focus.z)
    camera.updateMatrixWorld()
    // Wide enough for the car behind him, as long as it is near.
    const near = clamp(1.9 - Math.hypot(subject.x - x, subject.z - z) / 5)
    const need = Math.max(reach(camera, x, y + 1.15, z), reach(camera, x, y - 1.05, z), near * reach(camera, subject.x, subject.y + .5, subject.z))
    const open = clamp(2 * MathUtils.RAD2DEG * Math.atan(1.12 * need), solo.lens, 58)
    lens = star.age ? MathUtils.damp(lens, open, open > lens ? 9 : 2.5, seconds) : open
    zoom(camera, lens)
    const k = quake > 0 ? 1 : .3
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    camera.position.addScaledVector(right, k * jolt.slide)
    camera.position.y += k * Math.max(-.2, jolt.rise)
    camera.rotateY(k * jolt.pan)
    camera.rotateX(k * jolt.tilt)
    camera.rotateZ(k * jolt.roll)
    return true
  }

  // Degrees that the lens needs to hold a point of the scene, from the axes of the camera.
  function reach(camera: PerspectiveCamera, x: number, y: number, z: number) {
    look.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
    return look.z > -.5 ? 0 : Math.max(Math.abs(look.y), Math.abs(look.x) / camera.aspect) / -look.z
  }

  return {
    reset,
    get rate() { return rate },
    // The angle on the screen, or nothing while the chase camera has it.
    get angle() { return star.on ? 'driver' : shot?.angle },
    get returning() { return home > 0 && home < 1 },
    set enabled(on: boolean) { enabled = on },
    // The share of its speed at which the action runs while it is slowest.
    set depth(value: number) { depth = value },
    // Open the next crash with this angle, if it has a clear view.
    set plan(angle: AngleId | undefined) { wanted = angle },
    // Look at the last ticks and return the speed of the game for the next frame, 1 for normal. `seconds` are real ones.
    pace({ wreck, flight, verticalSpeed, pitch }: Drive, seconds: number, reduced: boolean) {
      if (wreck.crashes < crashes || wreck.blasts < blasts) reset()
      if (!enabled || reduced) {
        for (const one of dips) one.age = Infinity
        crashes = wreck.crashes
        blasts = wreck.blasts
        due = beat = false
        return rate = 1
      }
      if (wreck.crashes > crashes) {
        crashes = wreck.crashes
        due = true
        shots = since = still = 0
        slams = flight.slams
        tall = 0
        const hard = clamp((wreck.force - impact.from) / (impact.to - impact.from))
        // What starts without a blow has less to show at first.
        dip(wreck.cause === 'rolled' || wreck.cause === 'lostWheel' ? impact.least : impact.least + (impact.most - impact.least) * hard, depth)
      }
      // Somebody knows that it is about to go, and has set up a camera.
      if (wreck.fuse && wreck.fuse < explosion.ahead && !shot) due = true
      if (wreck.blasts > blasts) {
        blasts = wreck.blasts
        dip(explosion.hold, explosion.depth * depth)
        beat = true
        due ||= !shot
        shots = Math.min(shots, 1)
        still = 0
        slams = flight.slams
        quake = explosion.quake
      }
      const up = wreck.live && flight.flying && verticalSpeed > .5
      if (rising && !up && wreck.live && wreck.age > apex.after && flight.altitude > apex.high) {
        dip(apex.hold, apex.depth * depth)
        beat = true
      }
      rising = up
      // A tail that goes up on a wall has its own top.
      const steep = wreck.live && flight.rears > 0 && Math.abs(pitch) > .6 ? Math.abs(pitch) : 0
      if (steep && tall && steep < tall - .01) {
        dip(.6 * apex.hold, apex.depth * depth)
        beat = true
        tall = -1
      } else if (tall >= 0) tall = Math.max(tall, steep)
      // It comes down, and the next shot shows it.
      if (flight.slams !== slams) {
        beat ||= wreck.live && wreck.age > apex.after && flight.slam > 3
        slams = flight.slams
      }
      rate = 1
      for (const one of dips) {
        one.age += seconds
        const share = Math.min(smooth(one.age / ease.in), 1 - smooth((one.age - ease.in - one.hold) / ease.out))
        if (share > 0) rate = Math.min(rate, 1 - (1 - one.depth) * share)
      }
      return rate
    },
    // Take the camera from the chase, which has just placed it, and give it back. `jolt` is the shake of the chase camera.
    film(camera: PerspectiveCamera, drive: Drive, { centre, nose }: Star, jolt: Jolt, seconds: number, reduced: boolean, cast?: Cast) {
      const { wreck } = drive
      if (!enabled || reduced) {
        shot = undefined
        star.on = false
        home = 1
        return
      }
      if (!due && !shot && home === 1 && !cast && !star.on) return
      Object.assign(subject, { x: centre.x, y: centre.y, z: centre.z, noseX: nose.x, noseY: nose.y, noseZ: nose.z, speed: drive.speed })
      scene.obstacles = drive.obstacles
      scene.gone = drive.gone
      const down = wreck.felled ? drive.obstacles.get(wreck.obstacle) : undefined
      leafy = down?.crown ?? 0
      if (down && leafy) crown.forEach((leaf, i) => {
        const up = (.4 + .18 * i) * down.top, along = up * Math.sin(felling.rests)
        leaf.x = down.ax + along * Math.cos(wreck.fellWay)
        leaf.y = down.base + up * Math.cos(felling.rests)
        leaf.z = down.az + along * Math.sin(wreck.fellWay)
      })
      // The driver has the picture as long as he does something in it.
      const filmed = star.on
      if (filmStar(camera, cast, drive, jolt, seconds)) {
        quake = Math.max(0, quake - seconds)
        shot = undefined
        beat = due = false
        home = 0
        return
      }
      if (filmed) leave(camera.position)
      if (!due && !shot && home === 1) return
      if (due) {
        const against = wreck.obstacle ? drive.obstacles.get(wreck.obstacle) : undefined
        Object.assign(subject, { struck: against !== undefined, post: against !== undefined && isPost(against.kind), gave: drive.gone.includes(wreck.obstacle), hitX: wreck.x, hitZ: wreck.z, run: against?.run ?? 0 })
        if (!shot) Object.assign(eye, { x: camera.position.x, y: camera.position.y, z: camera.position.z })
        cut(drive)
      }
      quake = Math.max(0, quake - seconds)
      if (shot) {
        age += seconds
        still = wreck.live ? 0 : still + seconds
        const over = wreck.fuse && wreck.fuse < explosion.waits ? Infinity : blasts ? explosion.linger : wreck.rest ? cuts.linger : cuts.leave, cutting = shots < cuts.shots && !forced
        if (still > over && age > cuts.least) leave(camera.position)
        // It has gone past a camera that stays behind.
        else if (age > .5 && Math.hypot(eye.x - centre.x, eye.z - centre.z) > away) {
          if (!cut(drive)) leave(camera.position)
        } else if (cutting && wreck.live && age > cuts.least && (beat || age > cuts.most)) cut(drive)
        // The wreck lies still. One more look at it.
        else if (cutting && wreck.rest && still < 1.6 && age > cuts.least && last !== 'orbit') cut(drive)
      }
      if (shot) {
        angles[shot.angle].eye(shot, subject, age, trial)
        const floor = ground(trial.x, trial.z)
        if (Number.isFinite(floor)) trial.y = Math.max(trial.y, floor + .34)
        // The car must not run over the camera.
        blind = Math.hypot(trial.x - centre.x, trial.y - centre.y, trial.z - centre.z) < closest ? Infinity : sees(trial) ? 0 : blind + seconds
        if (blind > hidden) {
          // Something came between. Look from elsewhere, or go home.
          Object.assign(eye, trial)
          since++
          if (!cut(drive)) leave(camera.position)
          else angles[shot.angle].eye(shot, subject, 0, trial)
        }
      }
      if (shot) {
        const { x, y, z, hitX, hitZ } = subject
        Object.assign(eye, trial)
        // The eye follows the car with a little lag, and leans to what it hits while both are close.
        const lag = 1 - Math.exp(-seconds * 24)
        focus.lerp(look.set(x, y, z), age ? lag : 1)
        const near = subject.struck && shots === 1 ? clamp(2 - Math.hypot(hitX - x, hitZ - z) / 5) : 0
        aim.set(focus.x + .3 * near * (hitX - focus.x), focus.y + .1 + .25 * near, focus.z + .3 * near * (hitZ - focus.z))
        camera.position.set(eye.x, eye.y, eye.z)
        camera.lookAt(aim)
        camera.updateMatrixWorld()
        let need = Math.max(reach(camera, x + 2.2 * subject.noseX, y + .5 + 2.2 * subject.noseY, z + 2.2 * subject.noseZ), reach(camera, x - 2.2 * subject.noseX, y + .5 - 2.2 * subject.noseY, z - 2.2 * subject.noseZ), reach(camera, x, y - .8, z))
        if (near > .3) need = Math.max(need, reach(camera, hitX, y + .6, hitZ))
        const open = Math.min(widest, Math.max(angles[shot.angle].lens, 2 * MathUtils.RAD2DEG * Math.atan(1.18 * need)))
        lens = lens ? MathUtils.damp(lens, open, open > lens ? 14 : 2.5, seconds) : open
        zoom(camera, lens)
        // The shake of the blow reaches this camera too.
        const k = quake > 0 ? 1 : shaken * Math.min(1, camera.position.distanceTo(focus) / 6)
        right.setFromMatrixColumn(camera.matrixWorld, 0)
        camera.position.addScaledVector(right, k * jolt.slide)
        camera.position.y += k * Math.max(-.2, jolt.rise)
        camera.rotateY(k * jolt.pan)
        camera.rotateX(k * jolt.tilt)
        camera.rotateZ(k * jolt.roll)
        return
      }
      if (home >= 1) return
      home = Math.min(1, home + seconds / cuts.back)
      if (home === 1) return
      // The chase has its own pose for this frame. Come to it, turning the view and the lens at the same pace.
      const share = smooth(home), wide = camera.fov
      const back = right.copy(camera.position), ahead = look.set(0, 0, -1).applyQuaternion(camera.quaternion)
      const distance = Math.max(2, back.distanceTo(centre))
      aim.copy(back).addScaledVector(ahead, distance).lerp(centre, 1 - share)
      travel(share, back, eye)
      const kept = view.copy(camera.quaternion)
      camera.position.set(eye.x, eye.y, eye.z)
      camera.lookAt(aim)
      // The last of the way takes over the exact view of the chase, with its tilt.
      camera.quaternion.slerp(kept, share ** 3)
      zoom(camera, MathUtils.lerp(lens, wide, share))
    },
  }
}
export type CrashDirector = ReturnType<typeof createCrashDirector>

function zoom(camera: PerspectiveCamera, fov: number) {
  if (camera.fov === fov) return
  camera.fov = fov
  camera.updateProjectionMatrix()
}
