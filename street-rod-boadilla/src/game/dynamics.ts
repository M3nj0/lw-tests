import type { Elevation } from '../editor/corridor-profile.ts'
import type { TrackPoint } from '../track.ts'
import type { DriveInput, Gear } from './course.ts'
import { carPhysics, crestDownforce, lockedRpm, wheelRadius as radius, type CarModel } from './car-physics.ts'
import { collide, createCrashState, fly, gyration, setVelocity, stepLoose, type Obstacles } from './collision.ts'
import { createFlight, landed, stepFlight, stumble, takeOff } from './chassis.ts'
import { coughing, createHarm, suffer } from './damage.ts'
import { comboBit, cryWolf, pickCombos, returnMoment, silence } from './combos.ts'
import { pickExtras } from './extras.ts'
import { bit, broadsideSlip, drawFailure, dyingFraction, endingMask, engineLife, failureParam, failureSeverity, nextRandom, outcomesIn, seizedMask, failureMoment, type FailureCause } from './failure.ts'
import { createCrashCombos } from './crash-combos.ts'
import { createCrashTouches } from './crash-touches.ts'
import { createPilot, nobody } from './pilot.ts'
import { createWreck, stepWreck } from './wreck.ts'
import { createSuspension, gravity, halfBase, stepSuspension } from './suspension.ts'
import { surfaces, type TerrainMap } from './surfaces.ts'

export { lockedRpm } from './car-physics.ts'

const steering = [[0, 32], [30, 25], [60, 14]]
const radians = Math.PI / 180
// Rolling resistance on asphalt, in times the weight on the wheels. A car left to roll gains the coasting share as it slows down
// from `below`, in m/s. At a standstill that is .18 m/s² more.
const rolling = { base: .015, coasting: .18 / gravity, below: 8 }
// m/s² that a hard turn asks of the tyres. A surface with less hold gives its share of it and no more.
const cornering = 22
// How much of the push that a wheel loses to its surface, and of the extra drag, turns the car towards that side.
const pull = { push: 1, drag: 3 }
// How much lower the centre of a front wheel sits once it lies out at 70 degrees.
export const foldedDrop = .113
// How far it also moves outward, so the chase camera sees it beside the car.
export const foldedReach = .7
// From this many metres off the ground the springs hand over a car that still climbs, in m/s, or that hangs askew, in radians.
const jump = { height: .35, climb: 2, lean: .4 }
// The tyres gather the car within a tenth of a second, so the turn from a kerb has to be sharper than its lever to show.
const kerbKick = 3.6

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value))
}

function curve(points: readonly (readonly number[])[], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [end, b] = points[i]
    if (x > end) continue
    const [start, a] = points[i - 1]
    return a + (b - a) * clamp((x - start) / (end - start))
  }
  return points[points.length - 1][1]
}

export function createMotion(point: TrackPoint, heading: number, ground: Elevation, seed = 1, obstacles?: Obstacles,
  terrain?: TerrainMap, model: CarModel = 'hatch') {
  return {
    ...createSuspension(point, heading, ground, terrain, model),
    model,
    point, heading, steering: 0, speed: 0, forwardSpeed: 0, vx: 0, vz: 0, yawRate: 0, sideslip: 0,
    rearSlide: 0, skid: 0, gear: 0 as Gear, rpm: 900, throttle: 0, clutch: 0, shiftTime: 0,
    shudder: 0, firingPhase: 0,
    engagementPending: false, limiterCut: false, limiterExposure: 0, damage: 0, engineFailed: false,
    seed: seed >>> 0, rng: seed >>> 0,
    // The trigger stays available if the failure shuts down the engine later.
    failureCause: undefined as FailureCause | undefined,
    failures: 0, failureSeverity: 0, failureSeed: 0, failureAge: 0, failurePlan: 0, combos: 0, comboPlan: 0, held: 0, heldFor: 0, extras: 0, extraPlan: 0, cylinders: 4, missPhase: 0,
    seized: false,
    ...createCrashState(seed, obstacles),
    flight: createFlight(), harm: createHarm(), wreck: createWreck(), pilot: createPilot(), crashCombos: createCrashCombos(), crashTouches: createCrashTouches(),
  }
}

export type Motion = ReturnType<typeof createMotion>

export function canShift(car: Motion, gear: Gear) {
  // Match the direction of travel even when the previous gear was neutral.
  return gear === 0 || car.speed < .5 || (gear < 0) === (car.forwardSpeed < 0)
}

export function requestShift(car: Motion, gear: Gear) {
  if (!car.pilot.aboard) return
  if (gear === car.gear || !canShift(car, gear)) return
  car.gear = gear
  car.shiftTime = gear === 0 ? 0 : .16
  car.engagementPending = gear !== 0
}

function stopEngine(car: Motion) {
  car.engineFailed = true
  car.throttle = car.clutch = 0
  car.limiterCut = false
}

export function blowEngine(car: Motion, mask: number, severity: number, cause?: FailureCause) {
  car.failurePlan = 0
  car.failureCause = cause
  car.failureSeverity = severity
  car.damage = 1
  // A false alarm: the engine dies with a puff, and the real failure comes after a silence.
  if (car.comboPlan & comboBit.falseAlarm) {
    car.combos |= comboBit.falseAlarm
    car.comboPlan &= ~comboBit.falseAlarm
    car.held = mask
    car.heldFor = silence
    stopEngine(car)
    return
  }
  car.held = 0
  car.failures |= mask
  car.failureSeed = (nextRandom(car) * 4294967296) >>> 0
  car.failureAge = 0
  car.combos |= car.comboPlan || pickCombos(car.failures, mask, car.failureSeed, severity)
  car.comboPlan = 0
  car.extras = car.extraPlan || pickExtras(car.failures, car.failureSeed)
  car.extraPlan = 0
  car.engineFailed ||= outcomesIn(mask).some(outcome => outcome.ends === 'now')
  if (mask & bit.limp) {
    const two = car.cylinders < 4 || failureParam(car.failureSeed, 1, 0) < clamp((severity - .12) / .5)
    car.cylinders = two ? 2 : 3
    car.damage = two ? .8 : .6
    car.limiterExposure = 0
  }
  if (!car.engineFailed) return
  stopEngine(car)
  if (mask & seizedMask) car.rpm = 0
}

function powertrain(car: Motion, input: DriveInput, forward: number, loaded: boolean, dt: number) {
  const { ratios, finalDrive, torque, maxRpm, mechanicalRpm, topSpeed, mass } = carPhysics[car.model]
  const pedal = input.throttle && !input.brake && !coughing(car.harm)
  car.shiftTime = input.clutch && car.gear !== 0 ? .16 : Math.max(0, car.shiftTime - dt)
  car.shudder = 0
  if (car.harm.dead) {
    car.throttle = car.clutch = 0
    car.limiterCut = false
  }
  if (car.engineFailed || car.harm.dead) {
    car.rpm = Math.max(0, car.rpm - dt * 9500)
    // An engine that a crash has stopped holds the car back through the gearbox, until the driver lets it roll.
    return !car.engineFailed && loaded && car.gear !== 0 && !input.clutch ? -1.2 : 0
  }
  const bite = clamp(1 - car.shiftTime / .1)
  const disengaged = car.gear === 0 || input.clutch
  const roadCoupled = loaded && !disengaged && bite > 0
  const shaft = lockedRpm(forward, car.gear, car.model)
  const forced = roadCoupled && shaft > mechanicalRpm
  if (car.engagementPending && roadCoupled) {
    car.engagementPending = false
    if (forced) {
      car.damage += clamp((shaft - mechanicalRpm) / 2500)
      car.rpm = shaft
      for (const wheel of car.wheels) wheel.slip = -.23
    }
  }
  if (forced) car.damage += .2 * dt
  if (pedal && (car.limiterCut || (car.limiterExposure > 0 && car.rpm >= maxRpm - 400))) {
    car.limiterExposure += dt
    if (car.limiterExposure > 1.25) car.damage += .12 * dt
  } else car.limiterExposure = Math.max(0, car.limiterExposure - dt * 2)

  if (car.damage >= 1) {
    car.damage = 1
    // A dying engine does not fail again, except once more by a gear forced past twice its maximum revs.
    const extreme = forced && shaft > 2 * maxRpm && car.failureSeverity < .7
    if (!(car.failures & endingMask) || extreme) {
      const cause = forced ? 'forced' : 'limiter'
      const severity = failureSeverity(cause, forced ? shaft : car.rpm, car.speed, car.model)
      const mask = car.failurePlan || drawFailure(car, severity)
      if (!car.comboPlan && cryWolf(car.rng, mask, car.failures, severity)) car.comboPlan = comboBit.falseAlarm
      blowEngine(car, mask, severity, cause)
      if (car.engineFailed) return 0
    }
  }

  car.throttle = pedal ? (disengaged || !loaded ? 1 : bite) : 0
  car.clutch = 0
  const ratio = ratios[car.gear]
  let torqueFactor = 1
  if (disengaged || !loaded) {
    // A jump removes road torque, but the crank still spins the transmission
    // and wheels. Reflect wheel inertia through the square of the gear ratio.
    car.clutch = disengaged ? 0 : bite
    const inertia = disengaged ? 1 : 1 + bite * (2 + 3 / ratio ** 2)
    const freeRev = car.throttle && !car.limiterCut ? 9000 : -5000
    car.rpm = Math.max(900, car.rpm + freeRev * dt / inertia)
  } else if (roadCoupled) {
    // The rear handbrake can lock both back wheels while the engine is pulling.
    const slip = (car.wheels[0].slip + car.wheels[1].slip) / 2
    const wheelRpm = shaft * (1 + slip)
    // The automatic launch clutch can slip more in the short ratios. In a
    // tall gear the engine bogs close to idle until road speed catches up.
    const leverage = clamp((ratio - ratios[5]) / (ratios[1] - ratios[5]))
    const launch = 900 + 1900 * leverage * car.throttle
    const revReserve = clamp((car.rpm - launch) / 4000)
    car.clutch = bite * clamp(wheelRpm / launch + car.throttle * (.4 + .6 * revReserve))
    const load = car.throttle * clamp((ratios[2] - ratio) / (ratios[2] - ratios[5]))
      * clamp((2200 - wheelRpm) / 1100)
    // Alternate strong and weak combustion cycles. Use the same oscillation
    // for the crank, wheel torque, sound and body, independent of render FPS.
    car.firingPhase = (car.firingPhase + dt * car.rpm / 240) % 1
    car.shudder = load * Math.sin(2 * Math.PI * car.firingPhase)
    torqueFactor = 1 - .6 * load + 1.25 * car.shudder
    const target = Math.max(launch - 150 * load, wheelRpm) + 230 * car.shudder
    // Spare revs drain slowly into the clutch while the car gets away. Near the
    // launch speed the crank answers fast enough to flare from idle and to pulse
    // in a tall gear, and a change on the move still matches the new ratio.
    const launching = pedal && revReserve > .05 && (wheelRpm < launch || forward < 14 && car.rpm > wheelRpm + 500)
    const response = launching ? .8 : wheelRpm < launch || bite < 1 ? .055 : .012
    car.rpm += (target - car.rpm) * (1 - Math.exp(-dt / response))
  } else car.rpm = Math.max(900, car.rpm - dt * 3500)

  if (car.rpm >= maxRpm) car.limiterCut = true
  else if (car.rpm < maxRpm - 150) car.limiterCut = false
  if (!roadCoupled) return 0
  if (forced) return -5
  if (car.limiterCut || !pedal) return -(.4 + 1.6 * car.rpm / maxRpm) * car.clutch
  // A limping engine starts from the damage of its lost cylinders. Only further abuse costs more.
  const worn = car.cylinders === 4 ? .5 : car.cylinders === 3 ? .6 : .8
  const health = 1 - .6 * Math.max(0, car.damage - worn)
  // Meter torque in the short reverse gear so keyboard taps permit parking.
  const throttleLimit = car.gear === -1 ? .3 : 1
  // Lost cylinders cost power and top speed. The pull fades out below the limit and never brakes.
  const power = car.cylinders === 4 ? 1 : car.cylinders === 3 ? .5 : .2
  const taper = car.cylinders === 4 ? 1 : clamp((topSpeed * power - Math.abs(forward)) / 2)
  const output = curve(torque, car.rpm) * torqueFactor * throttleLimit * health * car.clutch * power * taper
  const fade = engineLife(car.failures, car.failureSeed) === Infinity ? 1 : .6 * (1 - dyingFraction(car))
  return fade * output * ratio * finalDrive * .9 / (mass * radius)
}

// The missing beat rocks the body and colours the sound. The torque already lost its share.
function misfire(car: Motion, dt: number) {
  car.missPhase = (car.missPhase + dt * car.rpm / 120) % 1
  const depth = (car.cylinders === 3 ? .3 : .5) * clamp((3000 - car.rpm) / 2000)
  car.shudder = clamp(car.shudder + depth * Math.sin(2 * Math.PI * car.missPhase), -1, 1)
}

// Whether the blow of an outcome lands on this tick. A moment of 0 is the tick after the failure.
function struck(car: Motion, id: 'hollywood' | 'bonnetBlast' | 'engineEject' | 'tankBlast', dt: number) {
  return (car.failures & bit[id]) !== 0 && landsOn(car, failureMoment(car.failures, car.failureSeed, id), dt)
}

function landsOn({ failureAge }: Motion, moment: number, dt: number) {
  return Math.round(failureAge / dt) === Math.round(moment / dt) + 1
}

// How far the driven tyres spin on a surface that cannot take the push. Loose ground lets them spin a little under any power.
function wheelspin(effort: number, loose: boolean, speed: number) {
  return effort > 0 ? .35 * clamp(effort - 1) * clamp((40 - speed) / 20) + (loose ? .12 * clamp(2 * effort) * clamp((30 - speed) / 15) : 0) : 0
}

// The edge of a kerb holds the car back, turns it and unsettles the tyres. Met at a shallow angle, most of that goes into the turn.
function mountKerb(car: Motion, dt: number) {
  const { mass } = carPhysics[car.model]
  const push = Math.hypot(car.kerbX, car.kerbZ), nx = car.kerbX / push, nz = car.kerbZ / push
  // It can stop the car, and it never throws it back.
  const change = Math.min(push * dt / mass, Math.max(0, -(car.vx * nx + car.vz * nz)))
  setVelocity(car, car.vx + change * nx, car.vz + change * nz, car.speed, 0)
  car.yawRate = clamp(car.yawRate + kerbKick * car.kerbTurn * dt / (mass * gyration), -3, 3)
  car.grip = Math.min(car.grip, 1 - .5 * clamp(push / 40000))
}

// How fast a wheel without a load turns: with the engine, or on by itself.
function idle(car: Motion, input: DriveInput, forward: number) {
  return car.gear === 0 || input.clutch ? forward : (car.gear < 0 ? -1 : 1) * car.rpm / lockedRpm(1, car.gear, car.model)
}

function uprightOnRoad(car: Motion) {
  return !car.failures && !car.wreck.live && car.touchAge > .25
    && Math.abs(car.roll) < jump.lean && Math.abs(car.rollRate) < 1
}

// A tick off the wheels. The pedals reach the engine and nothing else.
function soar(car: Motion, input: DriveInput, dt: number) {
  const [fromX, fromZ] = car.point
  powertrain(car, input, 0, false, dt)
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  car.steering += (-input.steer * radians * steering[0][1] - car.steering) * (1 - Math.exp(-dt / .12))
  car.rearSlide *= Math.exp(-dt / .16)
  // The wheels of a wreck that lies still run down by themselves, unless the driver revs the engine.
  const turned = car.wreck.rest && !input.throttle ? 0 : idle(car, input, car.forwardSpeed) * dt / radius
  for (const wheel of car.wheels) if (!(input.handbrake && wheel.ahead < 0)) wheel.spin -= turned
  car.skid = 0
  if (car.flight.roadJump && (!uprightOnRoad(car) || car.flight.stunt || car.flight.rears)) car.flight.roadJump = false
  if (car.collisionGrace > 0) stepFlight(car, dt)
  else fly(car, dt)
  if (car.loose.length) stepLoose(car, dt)
  return Math.hypot(car.point[0] - fromX, car.point[1] - fromZ)
}

// Stuck in a wall. The driven wheels spin and take the car nowhere. The revs stay below the limiter, so the engine survives it.
function struggle(car: Motion, input: DriveInput, dt: number) {
  car.pinned += dt
  car.touchAge += dt
  powertrain(car, { ...input, throttle: input.throttle && car.rpm < 6200 }, 0, false, dt)
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  car.steering += (-input.steer * radians * steering[0][1] - car.steering) * (1 - Math.exp(-dt / .12))
  car.speed = car.forwardSpeed = car.vx = car.vz = car.yawRate = car.sideslip = car.stun = 0
  stepSuspension(car, car.point, car.heading, 0, 0, 0, dt)
  const turned = Math.min(26, Math.abs(idle(car, input, 0))) * Math.sign(car.gear)
  const pulls = !car.engineFailed && !car.harm.dead && car.gear !== 0 && !input.clutch && input.throttle && !input.brake
  car.skid = 0
  for (const wheel of car.wheels) {
    const driven = wheel.ahead > 0 && pulls
    if (driven) wheel.spin -= turned * dt / radius
    wheel.slip = driven ? .4 : 0
    wheel.skid = driven && wheel.contact ? .8 : 0
    if (!surfaces[wheel.surface].loose) car.skid = Math.max(car.skid, wheel.skid)
  }
  if (car.loose.length) stepLoose(car, dt)
  return 0
}

export function stepMotion(car: Motion, input: DriveInput, dt: number) {
  const travel = move(car, car.pilot.aboard ? input : nobody, dt)
  suffer(car, dt)
  stepWreck(car, dt)
  if (car.collisionGrace > 0) {
    const remaining = car.collisionGrace - dt
    car.collisionGrace = remaining > 1e-9 ? remaining : 0
  }
  return travel
}

function move(car: Motion, input: DriveInput, dt: number) {
  if (car.held && (car.heldFor -= dt) <= 0) blowEngine(car, car.held, car.failureSeverity, car.failureCause)
  if (car.failures) car.failureAge += dt
  // The blast throws the car up. From there the suspension handles the flight and the landing.
  if (struck(car, 'hollywood', dt)) {
    car.verticalSpeed += 5 + 2.5 * failureParam(car.failureSeed, 10, 0)
    car.pitchRate += .5
    car.rollRate += failureParam(car.failureSeed, 10, 1) < .5 ? -.3 : .3
    car.speed *= .9
  }
  if (car.failures & bit.bonnetBlast) {
    // The front wheels fold outward over a quarter of a second, so the springs get no step.
    car.frontDrop = foldedDrop * clamp(car.failureAge / .25)
    if (struck(car, 'bonnetBlast', dt)) {
      car.verticalSpeed += 1.5
      car.pitchRate += .4
    }
  }
  if (struck(car, 'engineEject', dt)) {
    car.pitchRate -= .8
    car.speed = Math.max(0, car.speed - 1.5)
  }
  // The engine comes down on the roof and the car sags under it.
  if (car.combos & comboBit.returnToSender && landsOn(car, returnMoment(car.failures, car.failureSeed), dt)) {
    car.verticalSpeed -= 1.6
    car.pitchRate += .35
    car.speed *= .92
  }
  // The blast at the rear kicks the tail up.
  if (struck(car, 'tankBlast', dt)) {
    car.verticalSpeed += 3.5 + 1.5 * failureParam(car.failureSeed, 15, 1)
    car.pitchRate -= .8
    car.speed += 2
  }
  const splayed = car.frontDrop > 0
  if (!car.engineFailed && car.failures & endingMask && car.failureAge >= engineLife(car.failures, car.failureSeed)) {
    car.engineFailed = true
    car.throttle = car.clutch = 0
    car.limiterCut = false
  }
  if (car.flight.flying && !landed(car)) return soar(car, input, dt)
  if (car.pinned) return struggle(car, input, dt)
  const { speed, heading, sideslip } = car
  const { mass, brake, topSpeed, capSpeed } = carPhysics[car.model]
  // Integrate speed along the current path. A direction change has to pass
  // through zero, even when the opposite gear engages at a crawl.
  const sign = (speed > 0 ? car.forwardSpeed : car.gear) < 0 ? -1 : 1
  const gearSign = car.gear < 0 ? -1 : 1
  const forward = speed * Math.cos(sideslip), side = speed * Math.sin(sideslip)
  const load = car.wheels.reduce((sum, w) => sum + w.load, 0)
  const torqueDemand = powertrain(car, input, forward, load > 0, dt)
  // A seized engine holds the driven wheels through the gearbox. The clutch
  // pedal, neutral, or a clutch that has not bitten yet lets them roll.
  car.seized = (car.failures & seizedMask) !== 0 && car.gear !== 0 && !input.clutch && car.shiftTime < .1
  if (car.cylinders < 4 && !car.engineFailed && !car.harm.dead) misfire(car, dt)
  const drive = sign === gearSign ? torqueDemand : -Math.abs(torqueDemand)
  const support = clamp(load / (mass * gravity))
  const grip = support * car.grip
  const kmh = speed * 3.6
  // The Mini has more steering lock and a quicker rack in town. Blend back to the common response by 75 km/h.
  const citySteering = car.model === 'mini' ? clamp((75 - kmh) / 40) : 0
  // Limit keyboard lock by both the rack and a 22 m/s² lateral acceleration
  // budget, with some extra room for the Mini in slow corners.
  const rack = radians * curve(steering, kmh) * (1 + .3 * citySteering)
  const cornerLock = Math.atan2(2 * halfBase * cornering * (1 + .18 * citySteering), speed ** 2)
  const lock = Math.min(rack, cornerLock)
  const response = (input.steer ? .075 : .055) * (1 - .32 * citySteering)
  car.steering += (-input.steer * lock - car.steering) * (1 - Math.exp(-dt / response))
  const { harm } = car
  // A bent steering is off by the same share of the lock, whatever the driver does. Folded or locked front wheels barely steer.
  const steer = clamp(-car.steering / lock + (harm.lame ? harm.bias + harm.toe : 0), -1, 1) * (splayed ? .3 : car.seized ? .35 : 1)
  const sliding = input.handbrake && car.wheels.some(w => w.ahead < 0 && w.load > 0)
  // A thrown rod sprays oil on the rear tyres. The tail steps out under steering until it wears off.
  const oiled = (car.failures & bit.rodThrow) !== 0 && car.failureAge < 2.5 + 1.5 * failureParam(car.failureSeed, 7, 0)
  const forcedSlip = broadsideSlip(car, speed)
  const slide = sliding || forcedSlip ? 1 : oiled ? .55 : 0
  car.rearSlide += (slide - car.rearSlide) * (1 - Math.exp(-dt / (slide ? .085 : .16)))
  // Reserve grip for steering instead of letting full power saturate the tyres.
  const effort = drive > 0 ? Math.min(11.6, drive) * harm.push * (1 - .72 * steer ** 2) : drive

  let longitudinal = 0
  // What the surfaces under the wheels change, as the mean over the loaded wheels. On asphalt none of it changes a number.
  let hold = 1, answer = 1, tailOut = 0, resistance = 1, tug = 0
  const skidScale = clamp((speed - 2) / 4)
  for (let i = 0; i < 4; i++) {
    const wheel = car.wheels[i], limb = harm.limbs[i]
    if (!wheel.load) {
      wheel.spin -= idle(car, input, sign * forward) * dt / radius
      wheel.slip = wheel.skid = 0
      continue
    }
    const front = wheel.ahead > 0, under = surfaces[wheel.surface], share = wheel.load / load
    const locked = front ? car.seized : input.handbrake
    const folded = front && splayed
    const full = 1.55 * gravity * grip * wheel.load / load * (folded ? .45 : 1), traction = full * under.grip * limb.hold
    const demand = locked ? -traction : (input.brake ? -brake : effort) * wheel.load / load
    const push = clamp(demand, -traction, traction)
    const angle = (front ? -car.steering : 0) - Math.atan2(side + sign * car.yawRate * wheel.ahead, Math.max(4, forward))
    longitudinal += push
    if (under.grip < 1) {
      hold -= share * (1 - under.grip)
      answer -= share * (1 - under.answer)
      tailOut += share * under.slip
      resistance += share * (under.drag - 1)
      // The side with less hold holds the car back.
      const lost = pull.push * Math.abs(clamp(demand, -full, full) - push) + pull.drag * (under.drag - 1) * rolling.base * gravity * share * support
      tug += Math.sign(wheel.right) * lost
    }
    if (limb.hold < 1) {
      // Less grip on that side, and something that rubs or drags. Both pull the car towards it.
      const drag = limb.drag * (1 + speed / 25) * support * clamp(speed)
      hold -= share * (1 - limb.hold)
      longitudinal -= drag
      tug += Math.sign(wheel.right) * drag
    }
    const excess = locked ? -1 : folded ? -.6 : input.brake ? -.15 * clamp(-demand / traction) ** 4
      : .3 * clamp((drive - 11.6) / 3) * clamp((14 - speed) / 6) * (1 - steer ** 2)
        + (under.grip < 1 ? wheelspin(demand / traction, under.loose, speed) : 0)
    wheel.slip += (excess - wheel.slip) * (1 - Math.exp(-dt / .065))
    wheel.spin -= sign * forward * (1 + wheel.slip) * dt / radius
    const scrub = clamp((Math.abs(wheel.slip) - .08) / .17)
    const squeal = clamp((Math.abs(angle) / radians - 5) / 13)
    wheel.skid = Math.max(scrub, squeal, folded ? .7 : 0) * skidScale
  }
  // The nose drags along the road.
  if (splayed && speed > .3) longitudinal -= 3.5 * support
  // When the rear steps out the nose leads the path. On release the tyres
  // pull the path back towards the nose, with little rotation in reverse.
  const rollingSlip = input.brake ? 15 : 4
  const slipAngle = rollingSlip + (28 - rollingSlip) * car.rearSlide + tailOut * (1 - car.rearSlide)
  const targetSlip = forcedSlip || -sign * steer * clamp((speed - 3) / 10) * radians * slipAngle + (harm.lame ? harm.crab * clamp((speed - 3) / 10) : 0)
  const correction = clamp((sideslip - targetSlip) / .16, -1.6, 1.6)
  const steerRate = sign * speed * Math.tan(steer * lock) / (2 * halfBase) * (1 + .15 * car.rearSlide)
  const catchUp = correction * sideslip > 0 ? .8 * correction : 0
  const maxRate = 30 / Math.max(1, speed)
  let pathRate = clamp(steerRate - catchUp, -maxRate, maxRate), noseRate = pathRate
  if (hold < 1) {
    const enough = cornering * hold / Math.max(1, speed)
    const drift = sign * tug * clamp(speed / 6) / Math.max(6, speed)
    pathRate = clamp(pathRate, -enough, enough) + drift
    noseRate = clamp(noseRate, -1.15 * enough, 1.15 * enough) + drift
  }
  const bendRate = pathRate * grip
  car.yawRate += (noseRate + correction - car.yawRate) * grip * (1 - Math.exp(-dt * answer / .055))
  // A car that another blast throws up in mid-slide, or that something solid spins, has no grip to stop its spin. Stop it before it travels backwards.
  if ((car.failures & bit.broadside || car.contactCount && !car.stun) && car.yawRate * sideslip < 0) car.yawRate *= 1 - clamp((Math.abs(sideslip) - 1.1) / .3) * (1 - grip)
  const lateral = sign * speed * bendRate
  const drag = .47 * speed * speed / mass
  // The throttle drives nothing in neutral, so revving the engine there still lets the car roll out.
  const coasting = !input.brake && (!input.throttle || car.gear === 0)
  const roll = rolling.base + (coasting ? rolling.coasting * clamp(1 - speed / rolling.below) : 0)
  const [fl, fr, rl, rr] = car.wheels
  const grade = (fl.height + fr.height - rl.height - rr.height) / (4 * halfBase)
  const slope = gravity * grade / Math.hypot(1, grade)
  let acceleration = longitudinal - drag - support * (roll * gravity * resistance + sign * slope) - .55 * Math.abs(lateral * sideslip)
  if (load && speed > capSpeed) {
    acceleration = Math.min(acceleration, Math.max(-3, (topSpeed - speed) * 2.8))
  }
  if (drive <= 0 && speed < .1) acceleration = Math.min(0, acceleration)
  car.speed = Math.max(0, speed + acceleration * dt)

  const yaw = car.yawRate * dt
  const direction = heading + sideslip
  car.heading += yaw
  car.sideslip += bendRate * dt - yaw
  const next = car.heading + car.sideslip
  car.vx = sign * car.speed * Math.cos(next)
  car.vz = sign * car.speed * Math.sin(next)
  car.forwardSpeed = sign * car.speed * Math.cos(car.sideslip)
  const x = (Math.cos(direction) * sign * speed + car.vx) * dt / 2
  const z = (Math.sin(direction) * sign * speed + car.vz) * dt / 2
  const [fromX, fromZ] = car.point, gained = car.speed - speed
  car.point = [fromX + x, fromZ + z]
  if (car.collisionGrace <= 0) collide(car, fromX, fromZ, heading, dt)
  if (car.loose.length) stepLoose(car, dt)
  const travel = Math.hypot(car.point[0] - fromX, car.point[1] - fromZ)
  // A blow has thrown it off its wheels.
  if (car.flight.flying) return travel
  const kerbs = car.kerbCount
  const downforce = carPhysics[car.model].crestDownforce && uprightOnRoad(car) ? crestDownforce(car.model, car.speed) : 0
  // Keep the arcade cornering boost out of the body's roll torque.
  stepSuspension(car, car.point, car.heading, travel, sign * gained / dt, clamp(lateral, -14, 14), dt, downforce)
  stumble(car, kerbs, dt)
  if (car.flight.flying) return travel
  // A real jump, off a crest or a kerb. An engine that blows up under the car keeps its own flight.
  if (car.airborne && !car.failures) {
    let below = 0
    for (const wheel of car.wheels) below += wheel.height / 4
    if (car.bodyY - below > jump.height && (car.verticalSpeed > jump.climb || Math.max(Math.abs(car.pitch), Math.abs(car.roll)) > jump.lean)) {
      const roadJump = downforce > 0 && car.wheels.every(wheel => !wheel.kerb && !wheel.recovering && !surfaces[wheel.surface].loose)
      takeOff(car, roadJump)
    }
  }
  if (car.kerbX || car.kerbZ) mountKerb(car, dt)
  car.skid = 0
  for (const wheel of car.wheels) {
    if (!wheel.contact || !wheel.load || wheel.recovering) wheel.skid = 0
    // Tyres only squeal where the ground is firm.
    if (!surfaces[wheel.surface].loose) car.skid = Math.max(car.skid, wheel.skid)
  }
  return travel
}
