import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, Quaternion, Vector3 } from 'three'
import { driver } from '../src/characters/driver.ts'
import { driverPoses, driverTouches } from '../src/characters/driver-poses.ts'
import { buildFigure } from '../src/characters/figure.ts'
import { createRig } from '../src/characters/rig.ts'
import { createObstacles } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { createDriver } from '../src/game/driver-show.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'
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

// Drive on with the car and its driver on the screen, a frame every other tick.
function shown(drive, seconds, { input = coast, each } = {}) {
  const car = createDrivingCar(() => 0, () => 0), show = createDriver({ car })
  car.takeOver({ position: new Vector3(), quaternion: new Quaternion(), up: new Vector3(0, 1, 0), children: car.group.children })
  const spot = new Vector3()
  for (let i = 0; i < seconds * 60; i++) {
    for (let k = 0; k < 2; k++) {
      stepDrive(course, drive, input, dt)
      show.observe(drive)
    }
    car.group.position.set(drive.point[0], drive.bodyY, drive.point[1])
    car.group.rotation.set(0, -Math.PI / 2 - drive.heading, 0)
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
