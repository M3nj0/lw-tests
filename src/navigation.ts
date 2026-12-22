import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { clamp, Island } from './map.ts'

export type View = { x: number, z: number, heading: number, pitch: number, height: number }
export type Stop = View & { name: string, district: string, icon: string }
export const stops: Stop[] = [
  { name: 'Palacio del Infante Don Luis', district: 'Casco histórico', x: 969, z: -240, heading: 293, height: 57, pitch: -16, icon: 'landmark' },
  { name: 'Playa del Sur', district: 'Playa del Sur', x: 1216, z: 3186, heading: 73, height: 18, pitch: -13, icon: 'waves' },
  { name: 'Avenida Infante Don Luis', district: 'Sector B', x: -940, z: -550, heading: 202, height: 41, pitch: -14, icon: 'buildings' },
  { name: 'Monte de Boadilla', district: 'Monte de Boadilla', x: 2175, z: -406, heading: 217, height: 90, pitch: -16, icon: 'trees' },
  { name: 'Las Lomas', district: 'Las Lomas', x: -678, z: -2786, heading: 324, height: 77, pitch: -22, icon: 'house' },
  { name: 'Ciudad Financiera', district: 'Ciudad Financiera', x: 1410, z: 1306, heading: 70, height: 135, pitch: -29, icon: 'buildings' },
  { name: 'Montepríncipe', district: 'Montepríncipe', x: 3585, z: -323, heading: 174, height: 76, pitch: -20, icon: 'house' },
]
export function islandView(aspect: number): View {
  const height = Math.min(29000, Math.max(9550, 9800 / aspect))
  return { x: -940, z: -1425 + height * Math.tan(Math.PI/36), height, heading: 0, pitch: -85 }
}
export const streetLevel: View = { x: 785, z: -331, height: 1.75, heading: 133, pitch: 3 }

const neighborhoods: [string,number,number][] = [
  ['Valenoso', -2200, -1040], ['El Pastel', -2970, -1650], ['Parque Boadilla',-3100,-3300],
  ['Valdepastores', 40, -1800], ['Bonanza', -1580, -4490], ['Olivar de Mirabal', -1550, -2100],
  ['Viñas Viejas',-1300,-1250], ['Sector S',-260,140], ['Las Eras',370,120],
  ['Romanillos', -4500,-3550], ['Los Fresnos', 1880,-3450], ['Valdecabañas', 450,-3990],
  ...stops.filter(s => s.icon !== 'waves').map(s => [s.district,s.x,s.z] as [string,number,number]),
]

export function district(field: Island, view: View) {
  const {x,z,height} = view
  if (height > 2100) return ''
  const coast = field.beach(x,z)
  if (coast < 0) return 'Mar abierto'
  if (coast < 110) return z > 2000 ? 'Playa del Sur' : x < -2200 ? 'Playa de Poniente' : z < -3800 ? 'Playa del Norte' : 'Playa de Levante'
  if (coast < 270) return 'Costa de Boadilla'
  let nearest = Infinity, name = ''
  for (const [label, px, pz] of neighborhoods) {
    const d = (x - px) ** 2 + (z - pz) ** 2
    if (d < nearest) {
      nearest = d
      name = label
    }
  }
  return name
}

type Axis = 'forward' | 'side' | 'up' | 'turn' | 'tilt'
const moves: Record<string, [Axis, number]> = {
  KeyW: ['forward', 1], KeyS: ['forward', -1], KeyD: ['side', 1], KeyA: ['side', -1],
  ArrowUp: ['forward', 1], ArrowDown: ['forward', -1], ArrowRight: ['side', 1], ArrowLeft: ['side', -1],
  KeyE: ['up', 1], Space: ['up', 1], KeyQ: ['up', -1],
}
const turns: Record<string, [Axis, number]> = {
  ArrowUp: ['tilt', 1], ArrowDown: ['tilt', -1], ArrowRight: ['turn', 1], ArrowLeft: ['turn', -1],
}
// A press acts for at least this many seconds, so every tap is the same step.
const TAP = .2
const TURN = 75, TILT = 50
const EYES = 1.75, CEILING = 29000
// A drag or a tilt in flight stops here. Only zooming in or descending leads to walking.
const HOVER = 3
// Rays closer to the horizon than this do not grab the ground.
const GRAZE = Math.sin(MathUtils.degToRad(5))

type Press = { held: boolean, left: number, fast: boolean, action: [Axis, number] }
type Spot = { x: number, y: number }
type Drag = 'pan' | 'look' | 'orbit' | 'turn' | 'fingers' | 'pinch' | 'tilt' | 'nod'

export class Flight {
  view: View = { ...stops[0] }
  stick = { forward: 0, right: 0 }
  fast = false
  private presses = new Map<string, Press>()
  private canvas: HTMLCanvasElement
  private pointers = new Map<number, Spot>()
  private field: Island
  private camera: PerspectiveCamera
  private zoom = 0
  private target = new Vector3()
  private drag: Drag = 'look'
  private level = 0
  private pivot?: { point: Vector3, offset: Vector3 }
  private touches: Spot[] = []
  private twist = 0

  constructor(canvas: HTMLCanvasElement, field: Island, camera: PerspectiveCamera) {
    this.canvas = canvas
    this.field = field
    this.camera = camera
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.grab(e.button > 0 || e.ctrlKey || e.shiftKey)
    })
    canvas.addEventListener('pointermove', e => this.follow(e))
    canvas.addEventListener('lostpointercapture', e => {
      if (this.pointers.delete(e.pointerId) && this.pointers.size) this.grab(false)
    })
    canvas.addEventListener('wheel', e => {
      e.preventDefault()
      // Browsers report a trackpad pinch as a wheel with Ctrl and much smaller steps.
      const rate = e.deltaMode ? .025 : e.ctrlKey ? .01 : .0018
      this.zoomAt({ x: e.clientX, y: e.clientY }, clamp(e.deltaY * rate, -.6, .6))
    }, { passive: false })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    window.addEventListener('blur', () => this.clear())
    window.addEventListener('keyup', e => {
      this.fast = e.shiftKey
      this.release(e.code)
    })
  }

  press(code: string) {
    const action = this.fast && turns[code] || moves[code]
    if (!action) return
    const left = (this.presses.get(code)?.left ?? 0) + TAP
    this.presses.set(code, { held: true, left, fast: this.fast, action })
  }

  release(code: string) {
    const press = this.presses.get(code)
    if (press) press.held = false
  }

  clear() {
    this.presses.clear()
    this.fast = false
    this.stick.forward = this.stick.right = this.zoom = 0
    this.pointers.clear()
    this.pivot = undefined
  }

  jump(view: View) {
    this.clear()
    this.view = { ...view }
    this.update(0)
  }

  private surface(x: number, z: number) {
    return Math.max(0, this.field.ground(x, z))
  }

  private eye() {
    const { x, z, height } = this.view
    return new Vector3(x, this.surface(x, z) + height, z)
  }

  private place({ x, y, z }: Vector3, floor: number) {
    const v = this.view
    v.x = clamp(x, -8100, 6200)
    v.z = clamp(z, -7800, 5300)
    v.height = clamp(y - this.surface(v.x, v.z), floor, CEILING)
  }

  private facing(pitch = this.view.pitch) {
    return new Quaternion().setFromEuler(
      new Euler(MathUtils.degToRad(pitch), -MathUtils.degToRad(this.view.heading), 0, 'YXZ'))
  }

  private center(): Spot {
    const box = this.canvas.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }

  private ray(spot: Spot) {
    const box = this.canvas.getBoundingClientRect()
    const reach = Math.tan(MathUtils.degToRad(this.camera.fov / 2)) / (box.height / 2)
    const middle = this.center()
    return new Vector3((spot.x - middle.x) * reach, (middle.y - spot.y) * reach, -1).normalize().applyQuaternion(this.facing())
  }

  // The sky and the horizon count as the ground a little below them.
  private groundward(spot: Spot) {
    const ray = this.ray(spot)
    if (ray.y <= -GRAZE) return ray
    const yaw = MathUtils.degToRad(this.view.heading)
    const ahead = new Vector3(Math.sin(yaw), 0, -Math.cos(yaw))
    ray.y = 0
    if (ray.dot(ahead) <= 0) ray.copy(ahead)
    ray.setLength(Math.sqrt(1 - GRAZE ** 2))
    ray.y = -GRAZE
    return ray
  }

  private ground(spot: Spot) {
    const eye = this.eye(), ray = this.groundward(spot)
    const point = new Vector3()
    const gap = (t: number) => {
      point.copy(eye).addScaledVector(ray, t)
      return point.y - this.surface(point.x, point.z)
    }
    let above = 0, below = 0
    for (let space = gap(0); space > 0; space = gap(below)) {
      above = below
      below += Math.max(1, space * .5)
    }
    for (let i = 0; i < 20; i++) {
      const middle = (above + below) / 2
      if (gap(middle) > 0) above = middle
      else below = middle
    }
    gap(above)
    return point
  }

  // On foot, or looking at the horizon, there is no ground ahead to turn around.
  private anchored() {
    return this.view.height > 2 && this.ray(this.center()).y <= -GRAZE
  }

  private grab(turning: boolean) {
    const [spot, second] = this.pointers.values()
    const walking = this.view.height <= 2
    this.pivot = undefined
    if (second) {
      this.drag = 'fingers'
      this.touches = [{ ...spot }, { ...second }]
      this.twist = 0
    } else if (turning) {
      this.drag = this.anchored() ? 'orbit' : 'turn'
    } else if (walking || this.stick.forward || this.stick.right || this.ray(spot).y > -GRAZE) {
      this.drag = 'look'
    } else {
      this.drag = 'pan'
      this.level = this.ground(spot).y
    }
  }

  private rotate(heading: number, pitch: number, around?: Spot) {
    const v = this.view
    if (around && !this.pivot) {
      const point = this.ground(around)
      this.pivot = { point, offset: this.eye().sub(point).applyQuaternion(this.facing().invert()) }
    }
    v.heading = MathUtils.euclideanModulo(v.heading + heading, 360)
    v.pitch = clamp(v.pitch + pitch, -90, 87)
    if (!around || !this.pivot) return
    const { point, offset } = this.pivot
    this.place(offset.clone().applyQuaternion(this.facing(Math.min(v.pitch, 0))).add(point), Math.min(v.height, HOVER))
  }

  private pan(from: Spot, to: Spot) {
    const eye = this.eye()
    const drop = Math.max(1, eye.y - this.level)
    const a = this.groundward(from), b = this.groundward(to)
    a.multiplyScalar(-drop / a.y)
    b.multiplyScalar(-drop / b.y)
    this.place(eye.add(a).sub(b), Math.min(this.view.height, HOVER))
  }

  private zoomAt(spot: Spot, amount: number) {
    this.target = this.ground(spot)
    this.zoom += amount
  }

  private follow(e: PointerEvent) {
    const old = this.pointers.get(e.pointerId)
    if (!old) return
    const spot = { x: e.clientX, y: e.clientY }
    const dx = spot.x - old.x, dy = spot.y - old.y
    const rate = 140 / Math.min(850, this.canvas.clientHeight)
    if (this.pointers.size > 1) this.fingers(old, spot, rate)
    else if (this.drag === 'pan') this.pan(old, spot)
    else if (this.drag === 'look') {
      const grip = this.camera.fov / this.canvas.clientHeight
      this.rotate(-dx * grip, dy * grip)
    } else this.rotate(dx * rate, -dy * rate, this.drag === 'orbit' ? this.center() : undefined)
    old.x = spot.x
    old.y = spot.y
  }

  // Two fingers either slide together to tilt, or pinch and twist. The first movement decides.
  private fingers(old: Spot, spot: Spot, rate: number) {
    const pair = [...this.pointers.values()].slice(0, 2)
    if (!pair.includes(old)) return
    const other = pair.find(p => p !== old)!
    if (this.drag === 'fingers') {
      const now = pair.map(p => p === old ? spot : p)
      const [a, b] = now.map((p, i) => ({ x: p.x - this.touches[i].x, y: p.y - this.touches[i].y }))
      const near = Math.min(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y))
      const far = Math.max(Math.hypot(a.x, a.y), Math.hypot(b.x, b.y))
      if (near < 5 && far < 24) return
      const together = near >= 5 && a.y * b.y > 0 && Math.abs(a.y) > Math.abs(a.x) && Math.abs(b.y) > Math.abs(b.x)
      this.drag = !together ? 'pinch' : this.anchored() ? 'tilt' : 'nod'
    }
    if (this.drag !== 'pinch') {
      this.rotate(0, (old.y - spot.y) / 2 * rate, this.drag === 'tilt' ? this.center() : undefined)
      return
    }
    const before = Math.hypot(old.x - other.x, old.y - other.y)
    const after = Math.hypot(spot.x - other.x, spot.y - other.y)
    if (before <= 5 || after <= 5) return
    const middle = { x: (spot.x + other.x) / 2, y: (spot.y + other.y) / 2 }
    this.zoomAt(middle, Math.log(before / after))
    const angle = (p: Spot) => MathUtils.radToDeg(Math.atan2(p.y - other.y, p.x - other.x))
    const turned = MathUtils.euclideanModulo(angle(spot) - angle(old) + 180, 360) - 180
    this.twist += turned
    if (Math.abs(this.twist) > 8) this.rotate(-turned, 0, this.view.height <= 2 ? undefined : middle)
  }

  private approach(change: number) {
    const v = this.view, eye = this.eye(), { target } = this
    const slope = (p: Vector3) => MathUtils.radToDeg(Math.atan2(p.y - target.y, Math.hypot(p.x - target.x, p.z - target.z)))
    const distance = Math.max(.1, eye.distanceTo(target))
    let scale = Math.max(2, (distance + 8) * Math.exp(change) - 8) / distance
    if (change > 0) scale = Math.min(scale, Math.max(1, (CEILING - target.y) / Math.max(1, eye.y - target.y)))
    else scale = Math.min(1, scale)
    const next = eye.clone().sub(target).multiplyScalar(scale).add(target)
    this.place(next, EYES)
    // At the edge of the map the camera can only rise, so it tilts to keep the target in place.
    if (change > 0 && (v.x !== next.x || v.z !== next.z)) v.pitch += slope(eye) - slope(this.eye())
  }

  update(elapsed: number) {
    // The first animation frame can carry a time earlier than the start.
    const dt = Math.max(0, elapsed)
    const v = this.view, cam = this.camera
    const time: Record<Axis, number> = { forward: this.stick.forward * dt, side: this.stick.right * dt, up: 0, turn: 0, tilt: 0 }
    let boost = 1
    for (const [code, press] of this.presses) {
      if (press.held) press.fast = this.fast
      const [axis, sign] = press.action
      time[axis] += sign * (press.held ? dt : Math.min(dt, press.left))
      if (press.fast && axis !== 'turn' && axis !== 'tilt') boost = 4.5
      press.left = Math.max(0, press.left - dt)
      if (!press.held && !press.left) this.presses.delete(code)
    }
    for (const axis in time) time[axis as Axis] = clamp(time[axis as Axis], -dt, dt)
    const { forward, side, up, turn, tilt } = time
    v.heading = MathUtils.euclideanModulo(v.heading + turn * TURN, 360)
    v.pitch += tilt * TILT
    const yaw = MathUtils.degToRad(v.heading)
    const pace = Math.min(810, (v.height <= 2 ? 3.8 : 10) + v.height * .55)
    const distance = pace * boost / Math.max(1, Math.hypot(forward, side) / (dt || 1))
    v.x = clamp(v.x + (Math.sin(yaw) * forward + Math.cos(yaw) * side) * distance, -8100, 6200)
    v.z = clamp(v.z + (-Math.cos(yaw) * forward + Math.sin(yaw) * side) * distance, -7800, 5300)
    v.height = clamp(v.height + up * Math.max(7, pace * .73) * boost, EYES, CEILING)
    const change = this.zoom * (1 - Math.exp(-dt * 16))
    this.zoom -= change
    if (Math.abs(change) > 1e-5) this.approach(change)
    else this.zoom = dt ? 0 : this.zoom
    v.pitch = clamp(v.pitch, -90, 87)
    // A turn in progress finds its center again after the camera moves by other means.
    if (forward || side || up || turn || tilt || change) this.pivot = undefined
    cam.position.copy(this.eye())
    cam.rotation.set(MathUtils.degToRad(v.pitch), -MathUtils.degToRad(v.heading), 0, 'YXZ')
    const near = clamp(v.height * .008, .09, 20)
    if (near !== cam.near) {
      cam.near = near
      cam.updateProjectionMatrix()
    }
  }
}
