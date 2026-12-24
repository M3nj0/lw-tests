import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three'
import type { LineOfSight } from './collision.ts'

export function introOrbit() {
  const duration = 5.8
  const fastForwardSeconds = 1
  let age = 0
  let rate = 1

  return {
    advance(seconds: number) {
      age = Math.min(duration, age + seconds * rate)
    },
    fastForward() {
      rate = Math.max(rate, (duration - age) / fastForwardSeconds)
      return (duration - age) / rate
    },
    finish() { age = duration },
    get angle() { return MathUtils.smoothstep(age, 0, duration) * Math.PI * 2 },
    get finished() { return age >= duration },
  }
}

export function angleBetween(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

// A camera move that dramatises an event. Every amount is optional.
export type Beat = {
  shake?: number     // trauma added, up to 1.3 in all
  shakeHold?: number // seconds before the shake starts to fade
  push?: number      // metres towards the car, or away from it when negative
  rise?: number      // metres up
  slide?: number     // metres to the camera's right
  yaw?: number       // radians of orbit round the car
  roll?: number      // radians of tilt about the view axis
  look?: number      // metres the aim point rises
  fov?: number       // degrees added to the lens
  attack?: number    // seconds to ease in
  hold?: number      // seconds from the beat until the release starts, above 0
  release?: number   // seconds to ease out
  faint?: boolean    // gives way to any larger move, even one that is easing out
}

const limits = {
  push: [-2.5, 1.5], rise: [-1.2, 1.2], slide: [-1.5, 1.5], yaw: [-.6, .6], roll: [-.14, .14], look: [0, 2.5], fov: [-6, 8],
} as const
type ChannelName = keyof typeof limits
const channelNames = Object.keys(limits) as ChannelName[]

function cameraDirector() {
  const still = () => ({ value: 0, target: 0, hold: 0, attack: .08, release: .6 })
  const channels = Object.fromEntries(channelNames.map(name => [name, still()])) as Record<ChannelName, ReturnType<typeof still>>
  let trauma = 0, shakeHold = 0, time = 0, hum = 0
  const wave = (x: number) => Math.sin(x) * .6 + Math.sin(2.3 * x + 1.7) * .4

  return {
    clear() {
      for (const name of channelNames) channels[name] = still()
      trauma = shakeHold = time = hum = 0
    },
    tremble(level: number) { hum = level },
    // While a move holds, only an equal or stronger one replaces it.
    direct(beat: Beat, scale: number) {
      trauma = Math.min(1.3, trauma + (beat.shake ?? 0) * scale)
      shakeHold = Math.max(shakeHold, beat.shakeHold ?? 0)
      const { attack = .08, hold = .4, release = .6 } = beat
      for (const name of channelNames) {
        const amount = beat[name]
        if (amount === undefined) continue
        const target = MathUtils.clamp(amount * scale, limits[name][0], limits[name][1])
        const channel = channels[name]
        if (channel.hold > 0 && Math.abs(target) < Math.abs(channel.target)) continue
        if (beat.faint && Math.abs(channel.value) > Math.abs(target)) continue
        Object.assign(channel, { target, hold, attack, release })
      }
    },
    advance(seconds: number) {
      time += seconds
      if (shakeHold > 0) shakeHold -= seconds
      else trauma = Math.max(0, trauma - 1.2 * seconds)
      for (const name of channelNames) {
        const channel = channels[name]
        // The hold can end inside a frame. The rest of the frame belongs to the release.
        const held = Math.min(seconds, channel.hold)
        if (held > 0) {
          channel.value += (channel.target - channel.value) * (1 - Math.exp(-held / channel.attack))
          channel.hold -= held
        }
        if (seconds > held) {
          channel.value *= Math.exp(-(seconds - held) / channel.release)
          if (Math.abs(channel.value) < 1e-4) channel.value = 0
        }
      }
    },
    // The offsets of this frame. The shake is part of the slide, the rise and the roll, and turns the lens by `pan` and `tilt`.
    get pose() {
      const k = trauma ** 1.5
      return {
        push: channels.push.value,
        yaw: channels.yaw.value,
        look: channels.look.value,
        fov: channels.fov.value,
        slide: channels.slide.value + .5 * k * wave(26 * time),
        rise: channels.rise.value + .4 * k * wave(34 * time + 5) + .011 * hum * wave(97 * time),
        roll: channels.roll.value + .06 * k * wave(29 * time + 9),
        pan: .07 * k * wave(31 * time + 2),
        tilt: .06 * k * wave(37 * time + 4) + .0016 * hum * wave(113 * time + 3),
      }
    },
  }
}

const plain = { push: 0, rise: 0, slide: 0, yaw: 0, roll: 0, look: 0, fov: 0, pan: 0, tilt: 0 }

// A car off its wheels, for the camera: from the road under its tyres to the point it turns about, and how high it is.
export type Aloft = { flying: boolean; x: number; y: number; z: number; altitude: number }

export function chaseCamera(camera: PerspectiveCamera, ground: (x: number, z: number) => number, sight?: LineOfSight) {
  let heading = 0, speed = 0
  let baseY: number | undefined
  // The share of its distance that the walls leave the camera.
  let room = 1
  // How far the camera has gone over to a car in the air, 0 to 1, and how high it follows it.
  let air = 0, high = 0
  const director = cameraDirector()

  function lens(fov: number) {
    if (camera.fov === fov) return
    camera.fov = fov
    camera.updateProjectionMatrix()
  }

  return {
    start(angle: number) {
      heading = angle
      speed = 0
      baseY = undefined
      air = high = 0
      room = 1
      director.clear()
      lens(60)
    },
    direct(beat: Beat, scale = 1) { director.direct(beat, scale) },
    // A fine, lasting vibration from the ground, 0 to 1. It holds until the next call.
    tremble: director.tremble,
    // The moves and the shake of this moment, for another camera that takes its place.
    get jolt() { return director.pose },
    // `directed` lets a move run out over a chase that stands still.
    follow(position: Vector3, yaw: number, vx: number, vz: number, seconds: number, reduced: boolean, directed = seconds, aloft?: Aloft) {
      const mps = Math.hypot(vx, vz)
      // Off its wheels it follows the middle of the car, so that a roll does not swing the picture, and it backs off to show the flight.
      // Back on the road it takes its time to come in and to line up again.
      air = MathUtils.damp(air, aloft?.flying ? 1 : 0, aloft?.flying ? 5 : 1.6, seconds)
      high = MathUtils.damp(high, aloft?.flying ? Math.min(6, aloft.altitude) : 0, aloft?.flying ? 4 : 1.8, seconds)
      if (air < .001) air = 0
      const px = position.x + air * (aloft?.x ?? 0), py = position.y + air * (aloft?.y ?? 0), pz = position.z + air * (aloft?.z ?? 0)
      const forward = vx * Math.cos(yaw) + vz * Math.sin(yaw)
      const slip = forward > 1 ? angleBetween(yaw, Math.atan2(vz, vx)) : 0
      // In a slide far beyond the handbrake's, keep looking down the road, so the car shows its flank.
      const hold = MathUtils.smoothstep(Math.abs(slip), .75, 1)
      const aim = yaw + MathUtils.lerp(MathUtils.clamp(slip * .35, -Math.PI / 15, Math.PI / 15), slip, hold)
      heading += angleBetween(heading, aim) * (1 - Math.exp(-seconds / (.12 + .38 * air)))
      speed = MathUtils.damp(speed, Math.min(220, mps * 3.6), 3.4, seconds)
      const low = Math.min(1, speed / 100), fast = Math.max(0, (speed - 100) / 120)
      director.advance(directed)
      const move = reduced ? plain : director.pose
      const distance = Math.max(3.5, 6.15 + 1.05 * low + 1.4 * fast + 1.3 * air + .55 * high - move.push)
      const height = 2.6 + 2.4 * MathUtils.smoothstep(speed, 0, 220) + .1 * air + .3 * high
      const ahead = (2.9 + 2.3 * low + 2.8 * fast) * (1 - .45 * air)
      lens(reduced ? 60 : 60 + 5 * low + 6 * fast + move.fov)

      baseY = MathUtils.damp(baseY ?? py, py, 11, seconds)
      const dx = Math.cos(heading), dz = Math.sin(heading)
      const backX = Math.cos(heading + move.yaw), backZ = Math.sin(heading + move.yaw)
      const y = baseY + height + move.rise
      let radius = distance
      for (let r = 2.5; r < distance; r += .75) {
        const floor = ground(px - backX * r, pz - backZ * r)
        if (floor + .85 > baseY + 1 + (height - 1) * r / distance) {
          radius = Math.max(2.5, r - .75)
          break
        }
      }
      if (sight) {
        // A wall between the car and the eye pushes the eye in at once. It backs off again slowly, so a corner that flits past does not pump the picture.
        const clear = sight(px, baseY + 1.2, pz, px - backX * radius - backZ * move.slide, y, pz - backZ * radius + backX * move.slide)
        room = clear < room ? clear : Math.min(clear, MathUtils.damp(room, 1, 2.5, seconds))
        radius = Math.max(1.2, radius * room)
      }
      const x = px - backX * radius - backZ * move.slide * room
      const z = pz - backZ * radius + backX * move.slide * room
      const floor = ground(x, z)
      camera.position.set(x, Number.isFinite(floor) ? Math.max(floor + .85, y) : y, z)
      camera.lookAt(px + dx * ahead, baseY + .87 + move.look, pz + dz * ahead)
      if (move.pan) camera.rotateY(move.pan)
      if (move.tilt) camera.rotateX(move.tilt)
      if (move.roll) camera.rotateZ(move.roll)
    },
  }
}
