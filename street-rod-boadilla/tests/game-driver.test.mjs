import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Mesh, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { driver } from '../src/characters/driver.ts'
import { driverPoses, driverTouches } from '../src/characters/driver-poses.ts'
import { buildFigure } from '../src/characters/figure.ts'
import { createRig } from '../src/characters/rig.ts'
import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createDriver } from '../src/game/driver-show.ts'
import { driverBit, driverEvents, drawDriverEvent } from '../src/game/driver-events.ts'
import { createCrashDirector } from '../src/game/crash-director.ts'
import { requestShift } from '../src/game/dynamics.ts'
import { seatPilot } from '../src/game/pilot.ts'
import { endingBit } from '../src/game/endings.ts'
import { wreckHere } from '../src/game/wreck.ts'
import { capturePose, createDrivingCar } from '../src/game/vehicle.ts'
import { cockpit } from '../src/rally-car.ts'

const dt = 1 / 120
const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }
const coast = { throttle: false, brake: false, steer: 0 }
const wallAt = x => ({ kind: 'wall', at: [x, -40], to: [x, 40], radius: .15, base: 0, bottom: 0, top: 15, eaves: 9 })

function moving(kmh, things = [], seed = 1) {
  const obstacles = createObstacles()
  for (const thing of things) obstacles.add(thing)
  const v = kmh / 3.6
  return Object.assign(createDrive(course, undefined, seed, obstacles), { point: [0, 0], speed: v, forwardSpeed: v, vx: v, gear: 4 })
}
const picture = drive => JSON.stringify(drive, (key, value) => key === 'obstacles' || key === 'terrain' ? undefined : value)

test('the driver is one skinned mesh within his budget', () => {
  const figure = buildFigure(driver)
  let meshes = 0
  figure.group.traverse(object => { if (object instanceof Mesh) meshes++ })
  assert.equal(meshes, 1)
  assert.ok(figure.triangles < 7000, `${figure.triangles}`)
  assert.ok(Math.abs(figure.scale * driver.drawnHeight - 2.1) < 1e-9)
})

test('the rig bends an arm and a leg to a place, knees ahead and elbows behind', () => {
  const figure = buildFigure(driver), rig = createRig(driver, figure, driverTouches), at = new Vector3(), joint = new Vector3()
  figure.group.position.set(3, 1.1, -2)
  figure.group.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), .7)
  rig.pose(driverPoses.stand)
  rig.write()
  const ahead = new Vector3(0, 0, 1).applyQuaternion(figure.group.quaternion), behind = ahead.clone().negate()
  for (const [limb, end, middle, pole] of [['legL', 'footL', 'shinL', ahead], ['armR', 'handR', 'foreArmR', behind]]) {
    const hip = rig.limbs[limb].upper.getWorldPosition(new Vector3()), target = hip.clone().add(new Vector3(.1, -.4, .1))
    rig.reach(limb, target, pole)
    assert.ok(figure.bones[end].getWorldPosition(at).distanceTo(target) < 1e-6, limb)
    const half = hip.clone().add(target).multiplyScalar(.5)
    assert.ok(figure.bones[middle].getWorldPosition(joint).sub(half).dot(pole) > .1, limb)
  }
})

const silent = new Proxy({}, { get: () => () => {} })

// Drive on with the car and its driver on the screen, a frame every other tick.
function shown(drive, seconds, { input = coast, each, kerbs = [] } = {}) {
  const car = createDrivingCar(() => 0, () => 0), scene = new Group(), show = createDriver({ car, scene, ground: () => 0, view: new Vector3(-9, 3, 4), kerbs, particles: { emit() {} }, shadows: { cast() {} }, sound: silent })
  scene.add(car.group)
  car.takeOver({ position: new Vector3(), quaternion: new Quaternion(), up: new Vector3(0, 1, 0), children: car.group.children })
  const spot = new Vector3()
  for (let i = 0; i < seconds * 60; i++) {
    for (let k = 0; k < 2; k++) {
      stepDrive(course, drive, input, dt)
      show.observe(drive)
    }
    car.render(capturePose(drive), drive, 1, false)
    car.group.updateMatrixWorld(true)
    show.render(drive, 1 / 60)
    each?.({ i, car, show, head: car.group.worldToLocal(show.figure.bones.head.getWorldPosition(spot)) })
  }
  show.dispose()
}

test('his hands stay on the wheel, and the wheel turns with the steering', () => {
  const { wheel: { at, radius } } = cockpit, middle = new Vector3(...at), hand = new Vector3()
  let turned = 0
  shown(moving(60), 1.5, { input: { ...coast, steer: 1 }, each({ car, show }) {
    for (const name of ['handL', 'handR']) {
      const far = car.group.worldToLocal(show.figure.bones[name].getWorldPosition(hand)).distanceTo(middle)
      assert.ok(far > .7 * radius && far < radius + .13, `${name} ${far}`)
    }
    turned = car.skin.poses.at(-1).elements[0]
  } })
  assert.ok(turned < .95)
})

test('he leans out of a corner, and goes forward when the brakes bite', () => {
  const places = (input, kmh = 90) => {
    let last
    shown(moving(kmh), .8, { input, each({ head }) { last = head.clone() } })
    return last
  }
  const still = places(coast), right = places({ ...coast, steer: 1 }), left = places({ ...coast, steer: -1 }), braking = places({ ...coast, brake: true })
  assert.ok(right.x < still.x - .02 && left.x > still.x + .02, `${left.x} ${still.x} ${right.x}`)
  assert.ok(braking.z < still.z - .02)
})

test('a blow throws him towards what the car struck', () => {
  const reach = kmh => {
    let first, most = 0
    shown(moving(kmh, [wallAt(5)]), 1, { each({ head }) {
      first ??= head.z
      most = Math.max(most, first - head.z)
    } })
    return most
  }
  const mild = reach(35), hard = reach(100)
  assert.ok(mild > .04 && hard > mild + .05, `${mild} ${hard}`)
})

test('the driver on the screen never changes the drive', () => {
  const plain = moving(150, [wallAt(9)], 4), watched = moving(150, [wallAt(9)], 4)
  for (let i = 0; i < 360; i++) stepDrive(course, plain, coast, dt)
  shown(watched, 3)
  assert.equal(picture(watched), picture(plain))
})

const trunkAt = x => ({ kind: 'tree', at: [x, 0], radius: .4, base: 0, bottom: 0, top: 9, crown: 2.4 })
const planned = (drive, ...ids) => {
  drive.pilot.plan = ids.reduce((mask, id) => mask | driverBit[id], 0)
  return drive
}
const run = (drive, seconds, input = coast) => {
  for (let i = 0; i < seconds * 120; i++) stepDrive(course, drive, input, dt)
  return drive
}

test('the catalogue of the driver keeps its bits, and every event has something to follow', () => {
  driverEvents.forEach(({ id, index, bit, after }, i) => {
    assert.equal(index, i, id)
    assert.equal(bit, 1 << i, id)
    for (const name of after) assert.ok(driverEvents.some(one => one.id === name || one.group === name), `${id} after ${name}`)
  })
  const daze = driverEvents.find(({ id }) => id === 'daze'), next = new Set()
  for (let seed = 1; seed < 60; seed++) next.add(drawDriverEvent(daze, 'wheels', seed, 1).id)
  assert.deepEqual([...next].sort(), ['getUp', 'staySitting'])
})

test('a square blow against a trunk throws him out now and then, and always the same way', () => {
  let thrown = 0, all = 0
  for (let seed = 1; seed <= 120; seed++) {
    const drive = run(moving(150, [trunkAt(5)], seed), .5)
    if (drive.wreck.cause !== 'square') continue
    all++
    if (drive.pilot.aboard) continue
    thrown++
    assert.ok(drive.harm.panes[0].burst)
    assert.equal(picture(run(moving(150, [trunkAt(5)], seed), .5)), picture(drive))
  }
  assert.ok(all > 80 && thrown / all > .03 && thrown / all < .2, `${thrown} of ${all}`)
})

test('in front of a house he stays in the car, and a mild blow never throws him', () => {
  assert.ok(run(planned(moving(150, [wallAt(6)]), 'throwAhead'), 1).pilot.aboard)
  assert.ok(run(planned(moving(35, [trunkAt(6)]), 'throwAhead'), 1).pilot.aboard)
})

test('a car without a driver answers nothing, and its steering comes back', () => {
  const free = moving(90), full = { throttle: true, brake: false, steer: 1 }
  run(free, .5, full)
  assert.ok(Math.abs(free.steering) > .05)
  free.pilot.aboard = false
  const { speed, gear } = free
  requestShift(free, 2)
  run(free, 2, full)
  assert.ok(Math.abs(free.steering) < .01 && free.speed < speed && free.speed > 5)
  assert.equal(free.gear, gear)
  // The same car without anybody touching a thing does the same.
  const still = moving(90), held = moving(90)
  still.pilot.aboard = held.pilot.aboard = false
  assert.equal(picture(run(still, 2)), picture(run(held, 2, { throttle: true, brake: true, steer: -1 })))
})

test('thrown out he tumbles, never sinks into the ground, keeps clear of the car and sits up', () => {
  const drive = planned(moving(150, [trunkAt(5)], 3), 'throwAhead', 'staySitting'), plain = planned(moving(150, [trunkAt(5)], 3), 'throwAhead', 'staySitting')
  let highest = 0, turned = 0, least = Infinity, last
  shown(drive, 9, { each({ show }) {
    if (drive.pilot.aboard) return
    const { body, cast } = show, { at } = body
    highest = Math.max(highest, at.y)
    turned = Math.max(turned, body.pitch)
    if (drive.pilot.age > .2) least = Math.min(least, body.rig.clearance(() => 0, 0))
    last = { x: at.x, y: at.y, z: at.z, pitch: body.pitch, cast }
  } })
  run(plain, 9)
  assert.equal(picture(drive), picture(plain))
  assert.ok(highest > 1.8 && turned > 6, `${highest} ${turned}`)
  assert.ok(least > -.03, `${least}`)
  assert.equal(driverEvents[drive.pilot.event].id, 'staySitting')
  assert.ok(last.y < .5 && Math.abs(last.pitch - 4 * Math.PI) < .1, JSON.stringify(last))
  assert.ok(last.x > 7 && Math.hypot(last.x - 5, last.z) > 1)
})

test('out of a rolling car he goes through a side window that has burst', () => {
  const roll = moving(100, [], 2)
  roll.flight.plan = 'roof'
  roll.obstacles.add({ kind: 'bollard', at: [4, .55], radius: .11, base: 0, bottom: 0, top: 1 })
  run(planned(roll, 'throwSide'), 4)
  assert.equal(roll.pilot.aboard, false)
  assert.ok(roll.pilot.begun & driverBit.throwSide)
  assert.ok(roll.harm.panes[roll.pilot.side < 0 ? 2 : 4].burst)
})

test('the camera cuts to him, and he comes back when somebody puts him at the wheel', () => {
  const drive = planned(moving(150, [trunkAt(5)], 3), 'throwAhead'), director = createCrashDirector(() => 0), camera = new PerspectiveCamera(60, 16 / 9), spot = new Vector3()
  const jolt = { slide: 0, rise: 0, roll: 0, pan: 0, tilt: 0 }, star = { centre: new Vector3(), nose: new Vector3(1, 0, 0) }
  let filmed = 0, seen = 0
  shown(drive, 5, { each({ show, car, i }) {
    star.centre.copy(car.group.position)
    director.pace(drive, 1 / 60, false)
    camera.position.set(car.group.position.x - 6, 3, 0)
    camera.lookAt(car.group.position)
    director.film(camera, drive, star, jolt, 1 / 60, false, show.cast)
    if (director.angle === 'driver') {
      filmed++
      camera.updateMatrixWorld()
      camera.updateProjectionMatrix()
      spot.copy(show.body.at).project(camera)
      if (Math.abs(spot.x) < .8 && Math.abs(spot.y) < .8) seen++
    }
    if (i === 290) seatPilot(drive)
    if (i === 295) assert.ok(show.group.parent === car.group)
  } })
  assert.ok(filmed > 200 && seen === filmed, `${seen} of ${filmed}`)
  assert.ok(drive.pilot.aboard)
})

// A wreck that lies there, with its driver still in it.
function lying(rest, ...ids) {
  const drive = planned(moving(0), ...ids)
  wreckHere(drive, rest, endingBit.ticking)
  planned(drive, ...ids)
  return drive
}
const did = (drive, id) => (drive.pilot.begun & driverBit[id]) !== 0

test('he gets out of a wreck as it lies, opens what he needs, and never sinks into the ground', () => {
  for (const [rest, exit, opened] of [
    ['wheels', 'stepOut', ({ parts }) => parts.doorLeft.state !== 'fixed'], ['side', 'climbOut', ({ panes }) => panes[2].burst || panes[4].burst],
    ['roof', 'crawlOut', ({ panes }) => panes[2].burst], ['embedded', 'tailgateOut', ({ parts }) => parts.tailgate.state !== 'fixed'],
  ]) {
    const drive = lying(rest, 'wave'), plain = lying(rest, 'wave')
    let least = Infinity, last, inside = 0
    shown(drive, 14, { each({ show }) {
      const { pilot, point, heading } = drive
      if (pilot.aboard) return
      const { body } = show, dx = body.at.x - point[0], dz = body.at.z - point[1]
      last = { up: body.at.y, ahead: dx * Math.cos(heading) + dz * Math.sin(heading), right: dz * Math.cos(heading) - dx * Math.sin(heading) }
      if (body.planted === 1) {
        least = Math.min(least, body.rig.clearance(() => 0, 0))
        if (Math.abs(last.ahead) < 2 && Math.abs(last.right) < .9) inside++
      }
    } })
    run(plain, 14)
    assert.equal(picture(drive), picture(plain), rest)
    assert.ok(did(drive, exit) && did(drive, 'wave'), `${rest}: ${drive.pilot.begun}`)
    assert.ok(opened(drive.harm), rest)
    assert.ok(least > -.05, `${rest}: ${least}`)
    assert.equal(inside, 0, rest)
    assert.ok(last.up > .95 && Math.hypot(last.ahead, last.right) > 2, `${rest}: ${JSON.stringify(last)}`)
  }
})

test('a blocked door sends him out at the other side, and two of them through the tailgate', () => {
  const left = z => ({ kind: 'wall', at: [-6, z], to: [6, z], radius: .15, base: 0, bottom: 0, top: 3 })
  for (const [walls, door] of [[[], 'doorLeft'], [[left(-1.7)], 'doorRight'], [[left(-1.7), left(1.7)], 'tailgate']]) {
    const drive = moving(0, walls)
    wreckHere(drive, 'wheels', endingBit.ticking)
    run(drive, 7)
    assert.equal(drive.pilot.door, door)
  }
})

test('his reactions follow each other and come to an end, and his kick costs the car a part', () => {
  const last = new Set()
  for (let seed = 1; seed <= 40; seed++) {
    const drive = moving(0, [], seed)
    wreckHere(drive, 'wheels', endingBit.ticking)
    const before = Object.values(drive.harm.parts).filter(({ state }) => state === 'gone').length
    run(drive, 34)
    assert.equal(drive.pilot.lasts, Infinity)
    last.add(driverEvents[drive.pilot.event].id)
    if (did(drive, 'kick')) assert.ok(Object.values(drive.harm.parts).filter(({ state }) => state === 'gone').length > before)
  }
  assert.deepEqual([...last].sort(), ['sitOnKerb', 'wave'])
})

test('he sits down on the nearest kerb, and gets his helmet back at the wheel', () => {
  const drive = lying('wheels', 'throwHelmet'), helmet = show => show.figure.bones.helmet.parent
  let seat, thrown = false
  shown(drive, 27, { kerbs: [[[-20, -6], [20, -6]]], each({ show, i }) {
    if (did(drive, 'throwHelmet') && i < 26 * 60) {
      thrown ||= helmet(show) !== show.figure.bones.head
      planned(drive, 'sitOnKerb')
    }
    seat = show.body.at.clone()
    if (i === 26 * 60) seatPilot(drive)
    if (i === 26 * 60 - 1) assert.ok(Math.abs(seat.z + 6) < .5 && seat.y < .5, JSON.stringify(seat))
    if (i > 26 * 60 + 1) assert.ok(helmet(show) === show.figure.bones.head)
  } })
  assert.ok(thrown)
})

test('in a car that struck nothing he stays as long as somebody tries the throttle', () => {
  const drive = moving(0)
  wreckHere(drive, 'roof', endingBit.ticking)
  drive.harm.dead = false
  run(drive, 14, { ...coast, throttle: true })
  assert.ok(drive.pilot.aboard)
  run(drive, 9)
  assert.ok(did(drive, 'crawlOut'))
})

// A wreck whose tank explodes about five seconds after the fuel begins to burn.
function burning(rest, ...ids) {
  const drive = lying(rest, ...ids)
  drive.wreck.plan = endingBit.fuelFire
  return drive
}
const farOf = ({ point }, { at }) => Math.hypot(at.x - point[0], at.z - point[1])

test('from a car that burns he gets out in a hurry and is clear before it goes', () => {
  for (const rest of ['wheels', 'side', 'roof', 'embedded']) {
    const drive = burning(rest, 'runClear', 'wave')
    let far, calm = lying(rest, 'wave'), hurried
    shown(drive, 9, { each({ show }) {
      if (did(drive, 'runClear')) hurried ??= drive.wreck.rested
      if (drive.wreck.blasts && far === undefined) far = farOf(drive, show.body)
    } })
    assert.ok(far > 7, `${rest}: ${far}`)
    let slow = 0
    while (!did(calm, 'wave') && slow < 20) slow += run(calm, .1) && .1
    assert.ok(hurried < 4 && hurried < slow - 2, `${rest}: ${hurried} ${slow}`)
    assert.ok(!did(drive, 'caughtByBlast'))
  }
})

test('one who walks away never looks back at the explosion', () => {
  const drive = burning('wheels', 'walkAway')
  let after = 0, first
  shown(drive, 9, { each({ show }) {
    if (drive.pilot.event !== 15) return
    const { body } = show
    if (drive.pilot.age > 1) first ??= body.yaw
    if (first === undefined || !drive.wreck.blasts) return
    after++
    assert.ok(Math.abs(body.yaw - first) < .1)
    assert.ok(farOf(drive, body) > 4)
  } })
  assert.ok(after > 60)
})

test('one who looks at the fire too long is thrown by the blast, and stands up black and smoking', () => {
  const drive = burning('wheels', 'caughtByBlast'), plain = burning('wheels', 'caughtByBlast')
  let highest = 0, least = Infinity, up = 0, black = 1
  shown(drive, 14, { each({ show }) {
    const { body, figure } = show
    if (!did(drive, 'caughtByBlast')) return
    highest = Math.max(highest, body.at.y)
    least = Math.min(least, body.rig.clearance(() => 0, 0))
    black = Math.min(black, figure.mesh.material.color.r)
    up = body.at.y
  } })
  run(plain, 14)
  assert.equal(picture(drive), picture(plain))
  assert.ok(highest > 1.5 && least > -.06 && up > .95 && black < .3, `${highest} ${least} ${up} ${black}`)
})

test('he goes back for his helmet, and has it on again in the end', () => {
  const drive = burning('wheels', 'backForHelmet')
  let off = 0, last
  shown(drive, 9.4, { each({ show }) {
    const { head, helmet } = show.figure.bones
    if (helmet.parent !== head) off++
    last = helmet.parent === head
    if (off) assert.ok(show.body.at.y > .5)
  } })
  assert.ok(off > 100 && last)
})

test('nobody is ever left in a car that explodes, and what he does then follows the seed', () => {
  const seen = new Map()
  for (let seed = 1; seed <= 60; seed++) for (const plan of [endingBit.fuelFire, endingBit.blowUp]) {
    const make = () => {
      const drive = plan === endingBit.blowUp ? moving(150, [wallAt(5)], seed) : moving(0, [], seed)
      if (plan === endingBit.blowUp) drive.wreck.plan = plan
      else {
        wreckHere(drive, 'roof', plan)
        drive.crashRng = seed
        drive.wreck.seed = Math.imul(seed, 2654435761) >>> 0
      }
      return drive
    }
    const drive = run(make(), 9)
    assert.ok(drive.wreck.blasts > 0 && !drive.pilot.aboard)
    for (const { id, bit } of driverEvents) if (drive.pilot.begun & bit) seen.set(id, (seen.get(id) ?? 0) + 1)
    if (plan === endingBit.blowUp) assert.ok(did(drive, 'caughtByBlast'))
    if (seed < 6) assert.equal(picture(run(make(), 9)), picture(drive))
  }
  for (const id of ['runClear', 'walkAway', 'backForHelmet']) assert.ok(seen.get(id) > 0, `${id} ${JSON.stringify([...seen])}`)
  assert.ok(seen.get('runClear') > 2 * seen.get('walkAway'))
})
