// Shows the driver of the car. Presentation only: it reads the drive and never writes it.
import * as THREE from 'three'
import { cockpit } from '../rally-car.ts'
import { pieceIndex, type Piece } from '../car-parts.ts'
import { driver } from '../characters/driver.ts'
import type { Kerb } from '../editor/corridor-profile.ts'
import { buildFigure } from '../characters/figure.ts'
import type { Drive } from './course.ts'
import { createActs } from './driver-acts.ts'
import { createBody, poses } from './driver-body.ts'
import type { FallShadows } from './fall-shadows.ts'
import type { Particles } from './particles.ts'
import type { drivingSound } from './sound.ts'

export type DriverSound = Pick<ReturnType<typeof drivingSound>, 'thud' | 'knock' | 'brush' | 'clang'>
export type DrivenCar = { group: THREE.Object3D; skin: { poses: THREE.Matrix4[] } }

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
// The car is small next to the people of this world, so he sits in it a little smaller.
const seated = .87
// Radians that the steering wheel turns for each one of the front wheels, and the places of his hands on it from the top.
const rack = 2.7, grips = 1.25
// How his body answers a push: a spring per s², its damping per s, and the furthest that he goes, in radians.
const belt = { stiff: 95, damp: 8.5, ahead: .62, back: .2, side: .5 }

// Where he is while he is on the screen by himself. `way` is where he is thrown or goes, as a unit vector, and the camera cuts to him when `scenes` changes.
export type Cast = { x: number; y: number; z: number; wayX: number; wayZ: number; scenes: number; busy: boolean }

export function createDriver({ car, scene, ground, view, kerbs, particles, shadows, sound }: {
  car: DrivenCar
  scene: THREE.Object3D
  ground(x: number, z: number): number
  view: THREE.Vector3                     // where the camera is
  kerbs: readonly Kerb[]
  particles: Pick<Particles, 'emit'>
  shadows: Pick<FallShadows, 'cast'>
  sound: DriverSound
}) {
  const figure = buildFigure(driver), body = createBody(figure, ground), { rig } = body, { group } = figure
  // The driver can leave the car. His stunts still need its moving coordinate frame.
  const frame = new THREE.Group()
  const acts = createActs({ body, car: frame, scene, view, kerbs, particles, sound })
  const cast: Cast = { x: 0, y: 0, z: 0, wayX: 1, wayZ: 0, scenes: 0, busy: false }
  car.group.add(frame, group)
  const { at: [wheelX, wheelY, wheelZ], radius, tilt } = cockpit.wheel
  const axis = new THREE.Vector3(0, Math.cos(tilt), Math.sin(tilt)), step = new THREE.Matrix4()
  const hand = new THREE.Vector3(), pole = new THREE.Vector3(), down = new THREE.Vector3(), turn = new THREE.Quaternion()
  // How far he leans ahead and to the right, in radians, and how fast that changes.
  const lean = { ahead: 0, side: 0, aheadRate: 0, sideRate: 0 }
  let before = 0, contacts = 0, slams = 0, push = 0, steer = 0, hidden = false

  function sit() {
    if (frame.parent !== car.group) car.group.add(frame)
    if (group.parent !== car.group) car.group.add(group)
    group.position.set(...cockpit.hips)
    group.rotation.set(0, Math.PI, 0)
    group.scale.setScalar(seated)
  }

  // Back at the wheel, as if nothing had happened.
  function comeBack() {
    cast.busy = false
    acts.reset()
    figure.setFace('helmet')
    sit()
  }

  function reset() {
    Object.assign(lean, { ahead: 0, side: 0, aheadRate: 0, sideRate: 0 })
    before = contacts = slams = push = steer = 0
    comeBack()
  }
  reset()

  // Held by his belt he sways against every push, and a blow throws him about. Without the glass there is less to hold on to.
  function sway(drive: Drive, seconds: number) {
    const { harm, flight } = drive, loose = harm.panes.some(({ burst }) => burst) ? 1.45 : 1
    // What he weighs in the car, whichever way up it is.
    down.set(0, -1, 0).applyQuaternion(turn.copy(car.group.quaternion).invert())
    const pushed = clamp((drive.forwardSpeed - before) / seconds, -22, 22)
    before = drive.forwardSpeed
    push += (pushed - push) * (1 - Math.exp(-seconds / .07))
    const across = flight.flying ? 0 : clamp(drive.yawRate * drive.forwardSpeed, -16, 16)
    const ahead = -.011 * push * loose + .16 * -down.z, side = -.0125 * across * loose + .3 * down.x
    for (let left = Math.min(seconds, .1); left > 1e-6; left -= .01) {
      const dt = Math.min(.01, left)
      lean.aheadRate += (belt.stiff * (ahead - lean.ahead) - belt.damp * lean.aheadRate) * dt
      lean.sideRate += (belt.stiff * (side - lean.side) - belt.damp * lean.sideRate) * dt
      lean.ahead = clamp(lean.ahead + lean.aheadRate * dt, -belt.back, belt.ahead * (loose > 1 ? 1.25 : 1))
      lean.side = clamp(lean.side + lean.sideRate * dt, -belt.side, belt.side)
    }
  }

  function hold(steering: number) {
    const wheel = car.skin.poses[pieceIndex['steeringWheel' as Piece]]
    wheel.makeTranslation(wheelX, wheelY, wheelZ).multiply(step.makeRotationAxis(axis, steering * rack)).multiply(step.makeTranslation(-wheelX, -wheelY, -wheelZ))
    for (const side of [-1, 1] as const) {
      const angle = side * grips - clamp(steering * rack, -1.7, 1.7), up = radius * Math.cos(angle), right = radius * Math.sin(angle)
      // The wrist stays behind the rim, on the side of the driver.
      hand.set(wheelX + right + side * .02, wheelY + up * Math.sin(tilt) - .03, wheelZ - up * Math.cos(tilt) + .1)
      pole.set(side * .75, -1, .35).transformDirection(car.group.matrixWorld)
      rig.reach(side < 0 ? 'armL' : 'armR', car.group.localToWorld(hand), pole)
    }
  }

  function ride(drive: Drive, seconds: number) {
    if (seconds > 0) sway(drive, seconds)
    steer = drive.steering
    const { ahead, side } = lean, { roofLeft, roofRight } = drive.harm
    rig.pose(poses.seat)
    rig.turn('hips', .25 * ahead, 0, .2 * side)
    rig.turn('spine', .35 * ahead, 0, .25 * side)
    rig.turn('chest', .3 * ahead, .1 * steer, .25 * side)
    // The head goes further than the trunk, and looks where the car is going.
    rig.turn('neck', .5 * ahead + 1.6 * roofLeft + 1.6 * roofRight, .25 * steer, .35 * side)
    rig.turn('head', .5 * ahead, .45 * steer, .4 * side)
    rig.write()
    hold(steer)
  }

  return {
    group, figure, body, reset,
    // The lab can take him out of the picture.
    set hidden(on: boolean) { hidden = on },
    // Once per tick. A blow throws him towards what the car struck.
    observe(drive: Drive) {
      if (drive.contactCount < contacts) reset()
      if (drive.contactCount !== contacts) {
        for (const { serial, tier, closing, normalAhead, normalRight } of drive.contacts) {
          if (serial <= contacts || tier === 'tap') continue
          const force = Math.min(9, .42 * closing) * (tier === 'scrape' ? .4 : 1)
          lean.aheadRate += force * normalAhead
          lean.sideRate += .9 * force * normalRight
        }
        contacts = drive.contactCount
      }
      if (drive.flight.slams !== slams) {
        const { slam, slamX, slamZ } = drive.flight
        slams = drive.flight.slams
        lean.sideRate += clamp(.7 * slam, 0, 5) * Math.sign(slamX)
        lean.aheadRate += clamp(.5 * slam, 0, 4) * (slamZ < 0 ? 1 : -1)
      }
    },
    // Where the camera finds him outside the car, or nothing.
    get cast() { return cast.busy && !hidden ? cast : undefined },
    render(drive: Drive, seconds: number) {
      const { pilot } = drive
      group.visible = !hidden
      if (pilot.aboard) {
        if (group.parent !== car.group) comeBack()
        return ride(drive, seconds)
      }
      if (group.parent !== scene) {
        // His hands let go of the wheel.
        car.group.updateMatrixWorld(true)
        ride(drive, 0)
      }
      acts.play(drive, seconds)
      const { x, y, z } = body.at
      cast.x = x
      cast.y = y
      cast.z = z
      cast.wayX = acts.way.x
      cast.wayZ = acts.way.z
      cast.scenes = acts.scenes
      cast.busy = !acts.over
      if (!hidden) shadows.cast(x, y - .75 * body.planted, z, Math.PI / 2 - body.yaw, .42 + .2 * (1 - body.planted), .34)
    },
    dispose() {
      frame.removeFromParent()
      figure.dispose()
    },
  }
}
export type DriverShow = ReturnType<typeof createDriver>
