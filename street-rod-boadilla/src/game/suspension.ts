import type { Elevation } from '../editor/corridor-profile.ts'
import type { TrackPoint } from '../track.ts'
import { softness, surfaces, type TerrainMap } from './surfaces.ts'

export const gravity = 9.81
export const mass = 1100
export const halfBase = 1.22
const halfTrack = .754
const staticLoad = mass * gravity / 4
const bump = .09
const droop = .12

export type Wheel = {
  ahead: number
  right: number
  height: number
  offset: number
  contact: boolean
  load: number
  spin: number
  slip: number
  skid: number
  recovering: boolean
  surface: number                         // its row in `surfaces`
  sink: number                            // metres that the ground may give way here. It changes over the distance rolled, without a step
}

function heightAt(ground: Elevation, [x, z]: TrackPoint, dx: number, dz: number, ahead: number, right: number) {
  return ground(x + ahead * dx - right * dz, z + ahead * dz + right * dx)
}

function valid(height: number) {
  return Number.isFinite(height) && height !== -50
}

export function createSuspension(point: TrackPoint, heading: number, ground: Elevation, terrain?: TerrainMap) {
  const dx = Math.cos(heading), dz = Math.sin(heading)
  const center = ground(...point)
  const wheels: Wheel[] = [halfBase, -halfBase].flatMap(ahead => [-halfTrack, halfTrack].map(right => {
    const height = heightAt(ground, point, dx, dz, ahead, right)
    return {
      ahead, right, height: valid(height) ? height : valid(center) ? center : 0,
      offset: 0, contact: true, load: staticLoad, spin: 0, slip: 0, skid: 0, recovering: !valid(height),
      surface: terrain ? terrain.surfaceAt(point[0] + ahead * dx - right * dz, point[1] + ahead * dz + right * dx) : 0, sink: 0,
    }
  }))
  const [fl, fr, rl, rr] = wheels.map(wheel => wheel.height)
  const bodyY = (fl + fr + rl + rr) / 4
  const pitch = Math.atan((fl + fr - rl - rr) / (4 * halfBase))
  const roll = Math.atan((fr + rr - fl - rl) / (4 * halfTrack))
  for (const w of wheels) w.offset = w.height - bodyY - Math.tan(pitch) * w.ahead - Math.tan(roll) * w.right
  return {
    ground, terrain, wheels, bodyY, pitch, roll, verticalSpeed: 0, pitchRate: 0, rollRate: 0,
    airborne: false, flightTime: 0, landingSpeed: 0, landingCount: 0, grip: 1,
    // Metres that a broken front end sits lower. The front wheels then reach the road later.
    frontDrop: 0,
  }
}

type Suspension = ReturnType<typeof createSuspension>

// What the ground under a wheel adds to the height of the map.
function relief(terrain: TerrainMap, wheel: Wheel, x: number, z: number, travel: number) {
  wheel.surface = terrain.surfaceAt(x, z)
  const { sink } = surfaces[wheel.surface]
  if (!sink && !wheel.sink) return 0
  wheel.sink += (sink - wheel.sink) * (1 - Math.exp(-travel / .5))
  if (wheel.sink < 1e-5) wheel.sink = 0
  return -wheel.sink * softness(x, z)
}

export function stepSuspension(car: Suspension, point: TrackPoint, heading: number, travel: number,
  acceleration: number, lateral: number, dt: number) {
  const dx = Math.cos(heading), dz = Math.sin(heading)
  let force = 0, pitchTorque = 0, rollTorque = 0, impact = 0
  let grounded = false
  let penetration = 0
  const slope = Math.tan(car.pitch), bank = Math.tan(car.roll)
  for (const wheel of car.wheels) {
    const { ahead, right, height } = wheel
    let next = heightAt(car.ground, point, dx, dz, ahead, right)
    if (car.terrain) next += relief(car.terrain, wheel, point[0] + ahead * dx - right * dz, point[1] + ahead * dz + right * dx, travel)
    // Keep the last support over holes. Rejoin a new surface gradually, without
    // passing an elevation discontinuity into the damper as an impact.
    const delta = next - height
    const smooth = .008 + travel * .033
    if (!valid(next)) wheel.recovering = true
    else if (wheel.recovering || Math.abs(delta) > .14 + travel * .8) {
      wheel.height += Math.max(-smooth, Math.min(smooth, delta))
      wheel.recovering = Math.abs(delta) > smooth
    } else wheel.height = next

    const relative = car.verticalSpeed + car.pitchRate * ahead + car.rollRate * right
    const compression = wheel.height - (ahead > 0 ? car.frontDrop : 0) - car.bodyY - slope * ahead - bank * right
    const rate = (wheel.height - height) / dt - relative
    const predicted = compression - relative * dt
    wheel.offset = Math.max(-droop, Math.min(bump, predicted))
    wheel.contact = predicted >= -droop
    wheel.load = 0
    if (!wheel.contact) continue
    grounded = true
    // A tyre meeting the surface mid-tick supports the car for the remainder.
    const fraction = rate > 0 ? Math.min(1, (predicted + droop) / (rate * dt)) : 1
    impact = Math.max(impact, rate)
    const stop = Math.max(0, predicted - .06)
    const spring = staticLoad + 40000 * predicted + 1500000 * stop * stop
    const load = Math.max(0, spring + 4500 * Math.min(7, rate)) * fraction
    wheel.load = Math.min(load, staticLoad * 15)
    force += wheel.load
    pitchTorque += wheel.load * ahead
    rollTorque += wheel.load * right
    penetration = Math.max(penetration, predicted - bump)
  }

  if (!grounded) {
    car.flightTime += dt
    car.grip = 0
  } else {
    if (car.flightTime > .05) {
      car.landingCount++
      car.landingSpeed = impact
    }
    car.flightTime = 0
    car.grip = Math.min(1, car.grip + dt / .12)
  }
  car.airborne = !grounded
  car.verticalSpeed += (force / mass - gravity) * dt
  car.bodyY += car.verticalSpeed * dt + penetration
  const lever = grounded ? mass * .34 : 0
  car.pitchRate += ((pitchTorque + acceleration * lever) / 1500 - car.pitchRate) * dt
  car.rollRate += ((rollTorque + lateral * lever) / 650 - car.rollRate) * dt
  car.pitch = Math.max(-.55, Math.min(.55, car.pitch + car.pitchRate * dt))
  car.roll = Math.max(-.55, Math.min(.55, car.roll + car.rollRate * dt))
}
