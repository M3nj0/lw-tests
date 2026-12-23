import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three'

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

export function chaseCamera(camera: PerspectiveCamera, ground: (x: number, z: number) => number) {
  let heading = 0, speed = 0
  let baseY: number | undefined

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
      lens(60)
    },
    follow(position: Vector3, yaw: number, vx: number, vz: number, seconds: number, reduced: boolean) {
      const mps = Math.hypot(vx, vz)
      const forward = vx * Math.cos(yaw) + vz * Math.sin(yaw)
      const slip = forward > 1 ? angleBetween(yaw, Math.atan2(vz, vx)) : 0
      const aim = yaw + MathUtils.clamp(slip * .35, -Math.PI / 15, Math.PI / 15)
      heading += angleBetween(heading, aim) * (1 - Math.exp(-seconds / .12))
      speed = MathUtils.damp(speed, Math.min(220, mps * 3.6), 3.4, seconds)
      const low = Math.min(1, speed / 100), high = Math.max(0, (speed - 100) / 120)
      const distance = 6.15 + 1.05 * low + 1.4 * high
      const height = 2.6 + .25 * low + .25 * high
      const ahead = 2.9 + 2.3 * low + 2.8 * high
      lens(reduced ? 60 : 60 + 5 * low + 6 * high)

      baseY = MathUtils.damp(baseY ?? position.y, position.y, 11, seconds)
      const dx = Math.cos(heading), dz = Math.sin(heading)
      const y = baseY + height
      let radius = distance
      for (let r = 2.5; r < distance; r += .75) {
        const floor = ground(position.x - dx * r, position.z - dz * r)
        if (floor + .85 > baseY + 1 + (height - 1) * r / distance) {
          radius = Math.max(2.5, r - .75)
          break
        }
      }
      const x = position.x - dx * radius, z = position.z - dz * radius
      const floor = ground(x, z)
      camera.position.set(x, Number.isFinite(floor) ? Math.max(floor + .85, y) : y, z)
      camera.lookAt(position.x + dx * ahead, baseY + .87, position.z + dz * ahead)
    },
  }
}
