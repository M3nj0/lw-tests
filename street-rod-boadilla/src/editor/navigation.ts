export type CameraPosition = { x: number; y: number; z: number; yaw: number; pitch: number }
type Ground = (x: number, z: number) => number
type Bounds = { min: number; max: number }

const eyeHeight = 1.7
const maximumPitch = Math.PI / 2 - .01
export const speedLevels = { min: 0, max: 10, initial: 4, reference: 2 } as const
const controls = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight',
])

export class Navigation {
  readonly position: CameraPosition
  flying: boolean
  private readonly ground: Ground
  private readonly bounds: Bounds
  private readonly keys = new Set<string>()
  private speedLevel: number = speedLevels.initial
  private lastSpace = -Infinity
  private verticalSpeed = 0

  constructor(position: CameraPosition, flying: boolean, ground: Ground, bounds: Bounds) {
    this.position = { ...position }
    this.flying = flying
    this.ground = ground
    this.bounds = bounds
  }

  press(code: string, time: number) {
    if (!controls.has(code)) return false
    if (this.keys.has(code)) return true
    this.keys.add(code)
    if (code !== 'Space') return true
    if (time - this.lastSpace <= 300) {
      this.flying = !this.flying
      this.verticalSpeed = 0
      this.lastSpace = -Infinity
    } else {
      this.lastSpace = time
      const { x, y, z } = this.position
      if (!this.flying && y <= this.floor(x, z) + .001) this.verticalSpeed = 5.4
    }
    return true
  }

  release(code: string) {
    this.keys.delete(code)
  }

  clear() {
    this.keys.clear()
    this.lastSpace = -Infinity
  }

  setSpeedLevel(level: number) {
    this.speedLevel = Math.max(speedLevels.min, Math.min(speedLevels.max, level))
  }

  look(dx: number, dy: number) {
    this.position.yaw -= dx * .002
    this.position.pitch = Math.max(-maximumPitch, Math.min(maximumPitch, this.position.pitch - dy * .002))
  }

  dolly(amount: number) {
    const distance = amount * this.speedLevel / speedLevels.reference
    if (distance === 0) return
    const { x, y, z, yaw, pitch } = this.position
    const horizontal = Math.cos(pitch) * distance
    const nextX = this.clampCoordinate(x - Math.sin(yaw) * horizontal)
    const nextZ = this.clampCoordinate(z - Math.cos(yaw) * horizontal)
    const nextFloor = this.floor(nextX, nextZ)
    this.position.x = nextX
    this.position.z = nextZ
    this.position.y = this.flying
      ? Math.max(nextFloor, Math.min(11000, y + Math.sin(pitch) * distance))
      : nextFloor + Math.max(0, y - this.floor(x, z))
  }

  goTo(x: number, z: number, bearing: number) {
    this.clear()
    this.verticalSpeed = 0
    this.position.x = this.clampCoordinate(x)
    this.position.z = this.clampCoordinate(z)
    this.position.y = this.floor(this.position.x, this.position.z) + (this.flying ? 30 : 0)
    this.position.yaw = -bearing * Math.PI / 180
    this.position.pitch = this.flying ? -Math.PI / 7 : 0
  }

  private floor(x: number, z: number) {
    return Math.max(0, this.ground(x, z)) + eyeHeight
  }

  private clampCoordinate(value: number) {
    return Math.max(this.bounds.min, Math.min(this.bounds.max, value))
  }

  update(dt: number) {
    const keys = this.keys
    const boost = keys.has('ShiftLeft') || keys.has('ShiftRight')
    const slowWalk = keys.has('ControlLeft') || keys.has('ControlRight')
    const baseSpeed = this.flying ? (boost ? 112 : 32) : (slowWalk ? 2 : boost ? 9 : 5)
    const speed = baseSpeed * this.speedLevel / speedLevels.reference
    const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
    const right = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
    const step = dt * speed / Math.max(1, Math.hypot(forward, right))
    const { x, z, yaw } = this.position
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    const nextX = this.clampCoordinate(x + (right * cos - forward * sin) * step)
    const nextZ = this.clampCoordinate(z - (forward * cos + right * sin) * step)
    const previousFloor = this.floor(x, z)
    const nextFloor = this.floor(nextX, nextZ)
    this.position.x = nextX
    this.position.z = nextZ

    if (this.flying) {
      const climb = Number(keys.has('KeyQ')) - Number(keys.has('KeyE'))
      this.position.y = Math.max(nextFloor, Math.min(11000, this.position.y + climb * speed * dt))
    } else if (this.position.y <= previousFloor + .001 && this.verticalSpeed <= 0) {
      this.position.y = nextFloor
    } else {
      this.verticalSpeed -= 14 * dt
      this.position.y = Math.max(nextFloor, this.position.y + this.verticalSpeed * dt)
      if (this.position.y === nextFloor) this.verticalSpeed = 0
    }
  }
}
