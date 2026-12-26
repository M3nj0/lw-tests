import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { drivingClock, tickSeconds } from '../src/game/clock.ts'
import { blowEngine, createDrive, requestShift, stepDrive } from '../src/game/course.ts'
import { canDriveReport, drivingControls } from '../src/game/controls.ts'
import { stepMotion } from '../src/game/dynamics.ts'
import { nobody } from '../src/game/pilot.ts'
import { afterRace, raceControl } from '../src/game/race-control.ts'
import { chaseCamera, introOrbit } from '../src/game/chase.ts'
import { createDrivingCar, capturePose } from '../src/game/vehicle.ts'
import { bit } from '../src/game/failure.ts'
import { audioLevels, boomLevels, drivingSound, louderBang, misfireLevels, popLevels } from '../src/game/sound.ts'

const gas = { throttle: true, brake: false, steer: 0 }

test('the visible engine report accepts real steering and braking while its result stays frozen', () => {
  const gate = x => ({ point: [x, 0], direction: [1, 0] })
  const course = { start: gate(4), checkpoints: [], finish: gate(1000) }
  const drive = createDrive(course)
  Object.assign(drive, { signalAt: 3, startedAt: 3, activeTime: 9, speed: 20, forwardSpeed: 20, vx: 20, gear: 3 })
  blowEngine(drive, bit.puff, 1)
  assert.ok(drive.engineFailed)
  drive.failureAge = 3
  const race = raceControl(drive, [60])
  race.observe(80)
  const result = structuredClone(race.result)
  const ending = afterRace(race.result.outcome)
  let action = ending.step(drive, 2.99)
  assert.equal(action, 'watch')

  const original = { window: globalThis.window, document: globalThis.document }
  const window = new EventTarget(), document = new EventTarget(), abort = new AbortController()
  Object.assign(globalThis, { window, document })
  try {
    let escaped = false
    const acceptsKeys = () => canDriveReport(race.result.outcome, action === 'report')
    const controls = drivingControls(new EventTarget(), abort.signal, { acceptsKeys, escape: () => { escaped = true } })
    const key = (type, code) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }))
    key('keydown', 'KeyA')
    assert.equal(controls.read().steer, 0)
    action = ending.step(drive, .01)
    assert.equal(action, 'report')
    key('keydown', 'KeyA')
    key('keydown', 'KeyW')
    for (let i = 0; i < 36; i++) stepMotion(drive, acceptsKeys() ? controls.read() : nobody, tickSeconds)
    assert.ok(drive.heading < -.03 && drive.point[0] > 4)
    assert.ok(drive.engineFailed && drive.rpm === 0 && drive.throttle === 0 && drive.speed < 20)
    key('keyup', 'KeyA')
    key('keydown', 'KeyS')
    const rolling = drive.speed
    for (let i = 0; i < 60; i++) stepMotion(drive, acceptsKeys() ? controls.read() : nobody, tickSeconds)
    assert.ok(drive.speed < rolling - 4)
    assert.deepEqual(race.result, result)
    assert.equal(ending.step(drive, 9.99), 'report')
    assert.equal(ending.step(drive, .01), 'reset')
    key('keydown', 'Escape')
    assert.ok(escaped)
  } finally {
    abort.abort()
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  }
})

test('engine controls are specific to its visible report and leave the other endings alone', () => {
  assert.equal(canDriveReport('engine', true), true)
  assert.equal(canDriveReport('engine', false), false)
  for (const outcome of ['wreck', 'finish', 'timeout', 'falseStart', undefined]) {
    assert.equal(canDriveReport(outcome, true), false)
  }
})

test('fast-forward completes the remaining intro orbit in one second without restarting it', () => {
  const intro = introOrbit()
  intro.advance(2)
  const angle = intro.angle
  assert.equal(intro.fastForward(), 1)
  assert.equal(intro.angle, angle)
  intro.advance(.5)
  assert.ok(intro.angle > angle && intro.angle < Math.PI * 2)
  assert.equal(intro.fastForward(), .5)
  intro.advance(.49)
  assert.equal(intro.finished, false)
  intro.advance(.02)
  assert.equal(intro.finished, true)
  assert.equal(intro.angle, Math.PI * 2)
})

test('the intro keeps its usual duration unless a click can finish it sooner', () => {
  const intro = introOrbit()
  intro.advance(5.5)
  assert.equal(intro.finished, false)
  assert.ok(Math.abs(intro.fastForward() - .3) < 1e-8)
  intro.advance(.29)
  assert.equal(intro.finished, false)
  intro.advance(.02)
  assert.equal(intro.finished, true)
})

test('the intro can finish at its click deadline while rendering is behind', () => {
  const intro = introOrbit()
  intro.fastForward()
  intro.finish()
  assert.equal(intro.finished, true)
  assert.equal(intro.angle, Math.PI * 2)
})

test('slow renders retain debt, interleaved timer pumps never double count or backdate commands', () => {
  function replay(hz) {
    const clock = drivingClock()
    let ticks = 0, gasTicks = 0
    const shifts = []
    function tick(input, gear) {
      if (gear !== undefined) shifts.push([ticks, gear])
      if (input.throttle) gasTicks++
      ticks++
    }
    clock.start(0)
    clock.queue(250, gas)
    clock.queue(1300, 2)
    clock.queue(1350, 0)
    clock.queue(2550, { ...gas, throttle: false })
    for (let frame = 1; frame <= 30 * hz; frame++) {
      const time = frame * 1000 / hz
      if (time > 1000 && time < 1350) continue
      const now = time === 1000 || time === 1500 ? time : Math.min(30000, time + Math.sin(frame) * 2)
      const before = ticks
      clock.pump(now, tick)
      assert.ok(ticks - before <= 12)
      while (clock.behind) clock.pump(now, tick)
      clock.pump(now, tick)
    }
    clock.pump(30000, tick)
    return { ticks, gasTicks, shifts }
  }
  for (const hz of [4, 15, 30, 60, 120]) {
    assert.deepEqual(replay(hz), { ticks: 3600, gasTicks: 276, shifts: [[156, 2], [162, 0]] })
  }
})

test('a two-second stall discards elapsed time, held pedals and pending shifts', () => {
  const clock = drivingClock()
  clock.start(0, gas)
  let ticks = 0
  clock.pump(10, input => { assert.ok(input.throttle); ticks++ })
  clock.queue(20, 2)
  assert.equal(clock.pump(2010, () => ticks++), 'paused')
  assert.equal(clock.behind, false)
  clock.pump(2020, (input, gear) => {
    assert.equal(input.throttle, false)
    assert.equal(gear, undefined)
    ticks++
  })
  assert.equal(ticks, 2)
})

test('real drive positions and crossing times replay identically through a 350 ms gap', () => {
  const gate = x => ({ point: [x, 0], direction: [1, 0] })
  const course = { start: gate(0), checkpoints: [gate(30), gate(100)], finish: gate(1200) }
  function replay(hz) {
    const drive = createDrive(course)
    const clock = drivingClock()
    clock.start(0, gas)
    for (const [t, gear] of [[0, 1], [1500, 2], [2600, 3], [4300, 4], [7100, 5]]) clock.queue(t, gear)
    const points = []
    let ticks = 0
    function tick(input, gear) {
      if (gear !== undefined) requestShift(drive, gear)
      stepDrive(course, drive, input, tickSeconds)
      if (++ticks % 120 === 0) points.push(drive.point)
    }
    let now = 0
    while (now < 30000) {
      now = now === 1400 ? 1750 : Math.min(now < 1400 ? 1400 : 30000, now + 1000 / hz + Math.sin(now))
      do {
        assert.notEqual(clock.pump(now, tick), 'paused')
      } while (clock.behind)
    }
    assert.equal(ticks, 3600)
    assert.equal(drive.checkpoint, 2)
    assert.ok(drive.finishedAt > drive.startedAt)
    return { points, start: drive.startedAt, finish: drive.finishedAt, activeTime: drive.activeTime }
  }
  const expected = replay(120)
  for (const hz of [4, 15, 30, 60]) assert.deepEqual(replay(hz), expected)
})

test('chase widens smoothly at speed, respects reduced motion and terrain clearance', () => {
  const camera = new THREE.PerspectiveCamera(60)
  const car = new THREE.Vector3()
  const chase = chaseCamera(camera, () => 0)
  chase.start(0)
  for (const [speed, distance, height, fov] of [[0, 6.15, 2.6, 60], [100, 7.2, 3.64, 65], [220, 8.6, 5, 71]]) {
    for (let i = 0; i < 180; i++) chase.follow(car, 0, speed / 3.6, 0, 1 / 60, false)
    assert.ok(camera.position.distanceTo(new THREE.Vector3(-distance, height, 0)) < .15)
    assert.ok(Math.abs(camera.fov - fov) < 1)
  }
  chase.follow(car, 0, 60, 0, .1, true)
  assert.equal(camera.fov, 60)
  const hill = chaseCamera(camera, x => x < -4 ? 5 : 0)
  hill.start(0)
  hill.follow(car, 0, 0, 0, .1, false)
  assert.ok(camera.position.x >= -4 || camera.position.y >= 5.85)
})

test('the chase camera rises progressively with speed and returns to its rest pose', () => {
  const camera = new THREE.PerspectiveCamera(60), car = new THREE.Vector3()
  const chase = chaseCamera(camera, () => 0)
  const drive = (kmh, seconds, reduced = false, check) => {
    for (let i = 0; i < seconds * 60; i++) {
      chase.follow(car, 0, kmh / 3.6, 0, 1 / 60, reduced)
      check?.()
    }
  }
  const elevation = () => Math.atan2(camera.position.y - .87, -camera.position.x) * 180 / Math.PI
  chase.start(0)
  const angles = []
  for (const [speed, height] of [[0, 2.6], [50, 2.9156], [100, 3.6368], [150, 4.4257], [220, 5], [300, 5]]) {
    drive(speed, 4)
    assert.ok(Math.abs(camera.position.y - height) < 1e-3, `${speed} km/h: ${camera.position.y}`)
    angles.push(elevation())
  }
  // The camera looks down on the car from a steeper angle as it rises. The pull back alone made it shallower.
  assert.ok(angles[2] - angles[0] > 4 && angles[4] - angles[0] > 8 && angles[4] < 27, angles.join(' '))

  chase.start(0)
  let last = 2.6
  for (let speed = 10; speed <= 220; speed += 10) {
    drive(speed, 4)
    const step = camera.position.y - last
    assert.ok(step > 0 && step < .18, `${speed} km/h: ${step}`)
    last = camera.position.y
  }
  // A dead stop from top speed: the camera only sinks, never faster than 8 m/s, and ends where it rests.
  drive(0, 3, false, () => {
    const fall = (last - camera.position.y) * 60
    assert.ok(fall >= 0 && fall < 8, `${fall} m/s`)
    last = camera.position.y
  })
  assert.ok(camera.position.distanceTo(new THREE.Vector3(-6.15, 2.6, 0)) < 1e-3)

  // Reduced motion keeps the rise and the fixed lens.
  drive(220, 4, true)
  assert.ok(camera.position.distanceTo(new THREE.Vector3(-8.6, 5, 0)) < 1e-3)
  assert.equal(camera.fov, 60)
})

test('bangs that start together keep the loudest of each part', () => {
  const blast = { crack: 1.1, thump: .9, decay: .12, hold: .03 }, pop = { crack: .2, thump: .3, decay: .05 }
  assert.deepEqual(louderBang(blast, pop), blast)
  assert.deepEqual(louderBang(pop, blast), blast)
  assert.deepEqual(louderBang({ crack: .9, thump: .8, decay: .1 }, { crack: .3, thump: 1, decay: .1 }), { crack: .9, thump: 1, decay: .1, hold: 0 })
})

test('a camera move ends alike at any frame rate, runs out over a still chase and is gone on a new start', () => {
  const pose = (fps, follow) => {
    const camera = new THREE.PerspectiveCamera(60), chase = chaseCamera(camera, () => 0)
    chase.start(0)
    const still = camera.position.clone()
    for (let i = 0; i < 60; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / 60, false)
    still.copy(camera.position)
    chase.direct({ push: 1, hold: .31, release: .5 })
    follow(chase, fps)
    return { camera, chase, still }
  }
  const run = seconds => (chase, fps) => {
    for (let i = 0; i < seconds * fps; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / fps, false)
  }
  assert.ok(pose(30, run(.5)).camera.position.distanceTo(pose(120, run(.5)).camera.position) < 1e-3)
  const frozen = (chase, fps) => { for (let i = 0; i < 8 * fps; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 0, false, 1 / fps) }
  const done = pose(60, frozen)
  assert.ok(done.camera.position.distanceTo(done.still) < 1e-3)
  const { camera, chase, still } = pose(60, run(.2))
  assert.ok(camera.position.distanceTo(still) > .5)
  chase.start(0)
  for (let i = 0; i < 60; i++) chase.follow(new THREE.Vector3(), 0, 0, 0, 1 / 60, false)
  assert.ok(camera.position.distanceTo(still) < 1e-3)
})

test('the camera keeps looking down the road when the car is thrown sideways, but not in a handbrake slide', () => {
  function settle(slip) {
    const camera = new THREE.PerspectiveCamera(60), chase = chaseCamera(camera, () => 0)
    chase.start(0)
    for (let i = 0; i < 240; i++) chase.follow(new THREE.Vector3(), 0, 30 * Math.cos(slip), 30 * Math.sin(slip), 1 / 60, false)
    return Math.atan2(-camera.position.z, -camera.position.x)
  }
  assert.ok(Math.abs(settle(1.2) - 1.2) < 5 * Math.PI / 180)
  assert.ok(Math.abs(settle(.6) - Math.PI / 15) < 1e-3)
})

// Two chase cameras behind the same car. Only `moved` takes the beats.
function film(ground = () => 0, reduced = false) {
  const plain = new THREE.PerspectiveCamera(60), moved = new THREE.PerspectiveCamera(60)
  const chases = [chaseCamera(plain, ground), chaseCamera(moved, ground)]
  const car = new THREE.Vector3()
  function play(seconds, check) {
    for (let i = 0; i < Math.round(seconds * 120); i++) {
      for (const chase of chases) chase.follow(car, 0, 0, 0, 1 / 120, reduced)
      check?.()
    }
  }
  for (const chase of chases) chase.start(0)
  play(1)
  return {
    plain, moved, play, chase: chases[1],
    settled() {
      assert.deepEqual(moved.position.toArray(), plain.position.toArray())
      assert.deepEqual(moved.quaternion.toArray(), plain.quaternion.toArray())
      assert.equal(moved.fov, plain.fov)
    },
  }
}

const orbit = camera => Math.atan2(-camera.position.z, -camera.position.x)
const tilt = camera => new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y
const aim = camera => camera.getWorldDirection(new THREE.Vector3()).y

test('each camera move goes its own way, stays within its amount and returns to the plain pose', () => {
  // The car faces +X, so the camera sits at -X and its right is +Z.
  for (const [beat, measure, amount] of [
    [{ push: 1 }, camera => camera.position.x, 1],
    [{ push: -1 }, camera => camera.position.x, -1],
    [{ rise: .8 }, camera => camera.position.y, .8],
    [{ slide: 1 }, camera => camera.position.z, 1],
    [{ yaw: .4 }, orbit, .4],
    [{ roll: .1 }, tilt, .1],
    [{ look: 1 }, aim, .2],
    [{ fov: -5 }, camera => camera.fov, -5],
  ]) {
    const { plain, moved, play, chase, settled } = film()
    settled()
    chase.direct(beat)
    play(.4)
    const share = (measure(moved) - measure(plain)) / amount
    assert.ok(share > .5 && share <= 1 + 1e-9, `${JSON.stringify(beat)}: ${share}`)
    play(.6 * 12)
    settled()
  }
})

test('camera moves are limited, scaled and won by the stronger beat', () => {
  const wild = film()
  wild.chase.direct({ push: 10, roll: 3, yaw: 3, fov: 90, hold: 1 })
  wild.play(1, () => {
    const { x, z } = wild.moved.position
    assert.ok(Math.hypot(x, z) >= 3.5 && Math.hypot(x, z) >= 6.15 - 1.5 - 1e-9)
    assert.ok(orbit(wild.moved) <= .6 && Math.abs(tilt(wild.moved)) <= .14 && wild.moved.fov <= 68)
  })
  for (const [beats, reach] of [
    [[[{ push: 1 }], [{ push: .3 }]], 1], [[[{ push: .3 }], [{ push: 1 }]], 1], [[[{ push: 1 }, .5]], .5],
  ]) {
    const { plain, moved, play, chase } = film()
    for (const beat of beats) chase.direct(...beat)
    play(.4)
    assert.ok(Math.abs(moved.position.x - plain.position.x - reach) < .02)
  }
})

test('a camera shake is strong, short and leaves nothing behind', () => {
  const { plain, moved, play, chase, settled } = film()
  let peak = 0
  chase.direct({ shake: 1 })
  play(1, () => { peak = Math.max(peak, moved.position.distanceTo(plain.position)) })
  assert.ok(peak > .25 && peak < .6, `${peak} m`)
  settled()
})

test('camera moves stay above the ground, stop with reduced motion and end at the start', () => {
  const hill = film(x => x < -4 ? 1.9 : 0)
  hill.chase.direct({ rise: -1.2, slide: 1, hold: 1 })
  hill.play(1, () => assert.ok(hill.moved.position.y >= (hill.moved.position.x < -4 ? 1.9 : 0) + .85 - 1e-9))
  const strong = { shake: 1, push: 1, rise: 1, slide: 1, yaw: .5, roll: .1, look: 1, fov: 5, hold: 2 }
  const calm = film(undefined, true)
  calm.chase.direct(strong)
  calm.play(1, calm.settled)
  const again = film()
  again.chase.direct(strong)
  again.play(.3)
  again.chase.start(0)
  again.play(1)
  again.settled()
})

test('reversing straight keeps the camera centered behind the hatch', () => {
  const camera = new THREE.PerspectiveCamera(60)
  const chase = chaseCamera(camera, () => 0)
  chase.start(0)
  chase.follow(new THREE.Vector3(), 0, -6, 0, .1, false)
  assert.ok(Math.abs(camera.position.z) < .001 && camera.position.x < 0)
})

test('folded front wheels lean out by 70 degrees and stand up again on restore', () => {
  const car = createDrivingCar(() => 0, () => 0)
  const drive = {
    point: [0, 0], bodyY: 0, heading: 0, pitch: 0, roll: 0, steering: 0, frontDrop: .113,
    wheels: Array.from({ length: 4 }, () => ({ offset: 0, spin: 0 })),
  }
  const fronts = () => car.group.children.filter(({ children, position }) => children.length && position.y < .4 && position.z < 0)
  const before = fronts().map(({ position }) => position.x)
  assert.equal(before.length, 2)
  car.render(capturePose(drive), drive, 1)
  fronts().forEach(({ position, rotation }, i) => {
    const side = Math.sign(before[i])
    assert.ok(Math.abs(rotation.z - side * 1.22) < 1e-9)
    assert.ok(Math.abs(position.x - before[i] - side * .7) < 1e-9)
  })
  car.restore()
  fronts().forEach(({ position, rotation }, i) => assert.ok(position.x === before[i] && rotation.z === 0))
})

test('airborne transforms interpolate shortest heading, droop, wheel spin and shadow on the road', () => {
  const car = createDrivingCar(() => 0, () => 0)
  const drive = {
    point: [0, 0], bodyY: 0, heading: Math.PI - .1, pitch: 0, roll: 0, steering: 0,
    wheels: Array.from({ length: 4 }, () => ({ offset: 0, spin: 0 })),
  }
  const before = capturePose(drive)
  drive.bodyY = 2
  drive.heading = -Math.PI + .1
  drive.wheels[0].offset = -.12
  drive.wheels[0].spin = -1
  const heading = car.render(before, drive, .5)
  assert.ok(Math.abs(Math.cos(heading) + 1) < 1e-6)
  assert.equal(car.group.position.y, 1)
  const [left, right] = car.group.children.filter(child => child.isGroup)
  assert.ok(Math.abs(right.position.y - left.position.y - .06) < 1e-6)
  assert.equal(left.children[0].rotation.x, -.5)
  const shadow = car.group.children.at(-1)
  assert.ok(shadow.material.opacity < 1)
  assert.ok(Math.abs(shadow.geometry.attributes.position.getY(0) + 1 - .012) < 1e-6)
  car.dispose()
})

test('engine follows firing order, skid requires contact and combustion stops after failure', () => {
  const drive = { rpm: 900, throttle: 1, skid: 1, airborne: false, engineFailed: false, limiterCut: false }
  for (const [rpm, hz] of [[900, 30], [6000, 200], [7178, 239.27], [5310, 177]]) {
    assert.ok(Math.abs(audioLevels({ ...drive, rpm }).frequency - hz) < .01)
  }
  assert.ok(audioLevels(drive).skid > 0)
  assert.equal(audioLevels({ ...drive, airborne: true }).skid, 0)
  assert.equal(audioLevels({ ...drive, limiterCut: true }).engine, 0)
  assert.equal(audioLevels({ ...drive, engineFailed: true }).engine, 0)
})

test('a stronger explosion is louder, deeper and longer, and quiets everything else more', () => {
  const small = boomLevels(.45), big = boomLevels(1)
  for (const key of ['sub', 'blast', 'debris', 'echo', 'body', 'tail']) assert.ok(big[key] > small[key], key)
  assert.ok(big.pitch < small.pitch && big.duck < small.duck && big.duck > 0)
  assert.equal(boomLevels(0).duck, 1)
})

test('a dropped exhaust makes a running engine louder and raspier', () => {
  const drive = { rpm: 3000, throttle: 1, skid: 0, airborne: false, engineFailed: false, limiterCut: false }
  const whole = audioLevels(drive), open = audioLevels({ ...drive, failures: bit.exhaustDrop })
  assert.ok(Math.abs(open.engine / whole.engine - 1.35) < 1e-9)
  assert.ok(open.rasp > whole.rasp)
  assert.equal(audioLevels({ ...drive, failures: bit.exhaustDrop, engineFailed: true }).engine, 0)
})

test('above strength 1 an explosion gets deeper and longer, not louder, and has a second report', () => {
  const one = boomLevels(1), two = boomLevels(2)
  const { floor, drop, roll, ring, lull, second } = one
  assert.deepEqual([floor, drop, roll, ring, lull, second], [28, .7, 1.6, 1.2, .25, 0])
  for (const key of ['sub', 'blast', 'debris', 'echo', 'duck']) assert.equal(two[key], one[key], key)
  for (const key of ['drop', 'body', 'tail', 'roll', 'ring', 'lull', 'second']) assert.ok(two[key] > one[key], key)
  for (const key of ['pitch', 'floor']) assert.ok(two[key] < one[key], key)
  assert.deepEqual(boomLevels(3), two)
  for (let i = 1; i <= 20; i++) {
    const [less, more] = [boomLevels((i - 1) / 10), boomLevels(i / 10)]
    assert.ok(more.tail >= less.tail && more.body >= less.body && more.pitch <= less.pitch)
  }
})

test('the hardest shake is capped, holds and then stops', () => {
  const { plain, moved, play, chase, settled } = film()
  let peak = 0
  chase.direct({ shake: 5, shakeHold: .25 })
  const watch = () => { peak = Math.max(peak, moved.position.distanceTo(plain.position)) }
  play(.25, watch)
  play(1, watch)
  assert.ok(peak > .5 && peak < .9, `${peak} m`)
  play(.2)
  settled()
})

test('a seized engine grinds louder with road speed', () => {
  const drive = { rpm: 0, throttle: 0, skid: 1, airborne: false, engineFailed: true, limiterCut: false }
  const grind = (seized, speed) => audioLevels({ ...drive, seized, speed }).grind
  assert.equal(grind(false, 20), 0)
  assert.equal(grind(true, 0), 0)
  assert.ok(grind(true, 20) > grind(true, 5) && grind(true, 5) > 0)
})

test('lugging pulses the engine and rocks the body without shaking the camera or lifting wheels', () => {
  const drive = createDrive({ start: { point: [4, 0], direction: [1, 0] } })
  const car = createDrivingCar(() => 0, () => 0)
  const front = car.group.children.find(child => child.isGroup)
  const mountHeight = front.position.y
  const volume = []
  for (const shudder of [-1, 1]) {
    drive.shudder = shudder
    volume.push(audioLevels(drive).engine)
    const pose = capturePose(drive)
    car.render(pose, drive, 1)
    assert.ok(car.group.rotation.x * shudder > .005)
    assert.equal(car.group.position.y, 0)
    assert.ok(Math.abs(front.getWorldPosition(new THREE.Vector3()).y - mountHeight) < .001)
    car.render(pose, drive, 1, true)
    assert.equal(car.group.rotation.x, 0)
  }
  assert.ok(volume[1] > volume[0] * 1.5)
  car.dispose()
})

test('each lost cylinder weakens the engine note and deepens its missing beat', () => {
  const [four, three, two] = [4, 3, 2].map(misfireLevels)
  assert.equal(four.depth, 0)
  assert.ok(two.depth > three.depth && three.depth > 0)
  assert.equal(three.divisor, 2 * two.divisor)
  const drive = { rpm: 3000, throttle: 1, skid: 0, airborne: false, engineFailed: false, limiterCut: false }
  const [full, weak, weaker] = [undefined, 3, 2].map(cylinders => audioLevels({ ...drive, cylinders }).engine)
  assert.ok(full > weak && weak > weaker && weaker > 0)
})

test('a backfire cracks louder and rings longer with its strength', () => {
  const soft = popLevels(.3), hard = popLevels(1)
  assert.ok(hard.crack > soft.crack && hard.thump > soft.thump && hard.decay > soft.decay)
  assert.equal(popLevels(0).crack, 0)
  assert.equal(popLevels(0).thump, 0)
})

test('a dropped exhaust hangs just above the road and its outlets go with it', () => {
  const car = createDrivingCar(() => 0, () => 0)
  const pipes = car.group.getObjectByName('Exhausts')
  car.setExhaustDrop(.43)
  car.group.updateMatrixWorld(true)
  const { min } = new THREE.Box3().setFromObject(pipes, true)
  assert.ok(min.y > -.03 && min.y < .06, `${min.y}`)
  const outlet = new THREE.Vector3(), backward = new THREE.Vector3()
  car.tailpipe(0, outlet, backward)
  assert.ok(outlet.y < .06 && outlet.y > 0 && Math.abs(outlet.z - 2.1) < .02)
  assert.ok(backward.y < -.4 && backward.z > .9)
  car.dispose()
})

test('the tailpipe outlets follow the turned and pitched car', () => {
  const car = createDrivingCar(() => 0, () => 0)
  const drive = createDrive({ start: { point: [4, 0], direction: [1, 0] } })
  car.render(capturePose(drive), drive, 1)
  const outlet = new THREE.Vector3(), backward = new THREE.Vector3()
  car.tailpipe(0, outlet, backward)
  const [x, z] = drive.point
  assert.ok(x - outlet.x > 2.1 && Math.abs(outlet.z - z) > .4)
  assert.ok(backward.distanceTo(new THREE.Vector3(-1, 0, 0)) < 1e-6)
  const left = outlet.z
  car.tailpipe(1, outlet, backward)
  assert.ok(Math.abs(outlet.z - z + left - z) < 1e-6)
  drive.heading = Math.PI / 2
  drive.pitch = .2
  car.render(capturePose(drive), drive, 1)
  car.tailpipe(0, outlet, backward)
  assert.ok(z - outlet.z > 2 && backward.y < -.1)
  assert.ok(Math.abs(backward.length() - 1) < 1e-6)
  car.dispose()
})

test('denied audio stays silent, retries only on trusted interaction and stops on teardown', () => {
  const original = globalThis.AudioContext
  let attempts = 0
  globalThis.AudioContext = class {
    constructor() {
      attempts++
      throw new Error('Audio unavailable')
    }
  }
  const owner = new AbortController()
  try {
    const sound = drivingSound(owner.signal)
    sound.play({}, false)
    assert.equal(attempts, 0)
    sound.play({}, true)
    sound.update({})
    sound.pop(1)
    sound.clang(1)
    sound.steam(1)
    sound.tick(1)
    sound.whistle(1)
    sound.knock(1)
    sound.thud(1)
    sound.grate(1)
    sound.screech(1)
    sound.beep('go')
    sound.tally('count')
    sound.tally('done')
    sound.quietRoad()
    sound.pause()
    sound.play({}, false)
    assert.equal(attempts, 1)
    sound.play({}, true)
    owner.abort()
    sound.play({}, true)
    assert.equal(attempts, 2)
  } finally {
    owner.abort()
    if (original === undefined) delete globalThis.AudioContext
    else globalThis.AudioContext = original
  }
})
