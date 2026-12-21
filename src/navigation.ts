import { PerspectiveCamera, MathUtils } from 'three'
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

export class Flight {
  view: View = { ...stops[0] }
  keys = new Set<string>()
  stick = { forward: 0, right: 0 }
  private canvas: HTMLCanvasElement
  private pointers = new Map<number, {x: number, y: number}>()
  private field: Island
  private camera: PerspectiveCamera
  private zoom = 0

  constructor(canvas: HTMLCanvasElement, field: Island, camera: PerspectiveCamera) {
    this.canvas = canvas
    this.field = field
    this.camera = camera
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId)
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    })
    canvas.addEventListener('pointermove', e => this.look(e))
    canvas.addEventListener('lostpointercapture', e => this.pointers.delete(e.pointerId))
    canvas.addEventListener('wheel', e => {
      e.preventDefault()
      this.zoom += clamp(e.deltaY * (e.deltaMode ? .025 : .0018), -.6, .6)
    }, { passive: false })
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    window.addEventListener('blur', () => this.clear())
    window.addEventListener('keyup', e => this.keys.delete(e.code))
  }

  clear() {
    this.keys.clear()
    this.stick.forward = this.stick.right = this.zoom = 0
    this.pointers.clear()
  }

  jump(view: View) {
    this.clear()
    this.view = { ...view }
    this.update(0)
  }

  private look(e: PointerEvent) {
    const old = this.pointers.get(e.pointerId)
    if (!old) return
    const px = e.clientX, py = e.clientY
    if (this.pointers.size > 1) {
      const other = [...this.pointers.values()].find(p => p !== old)!
      const d = Math.hypot(px - other.x, py - other.y)
      const before = Math.hypot(old.x - other.x, old.y - other.y)
      if (d > 5 && before > 5) this.zoom += Math.log(before / d)
    } else {
      const rate = 140 / Math.min(850, this.canvas.clientHeight)
      this.view.heading += (px - old.x) * rate
      this.view.pitch -= (py - old.y) * rate
    }
    old.x = px
    old.y = py
  }

  update(dt: number) {
    const v = this.view, cam = this.camera
    const down = (...codes: string[]) => Number(codes.some(code => this.keys.has(code)))
    const boost = down('ShiftLeft', 'ShiftRight') ? 4.5 : 1
    v.heading += (down('ArrowRight') - down('ArrowLeft')) * 80 * dt
    v.pitch += (down('ArrowUp') - down('ArrowDown')) * 66 * dt
    v.heading = MathUtils.euclideanModulo(v.heading, 360)
    v.pitch = clamp(v.pitch, -89.9, 87)
    const yaw = MathUtils.degToRad(v.heading), pitch = MathUtils.degToRad(v.pitch)
    const forward = down('KeyW') - down('KeyS') + this.stick.forward
    const side = down('KeyD') - down('KeyA') + this.stick.right
    const up = down('KeyE','Space') - down('KeyQ','ControlLeft')
    const pace = Math.min(810, (v.height <= 2 ? 3.8 : 10) + v.height * .55)
    const distance = pace * boost * dt / Math.max(1, Math.hypot(forward, side))
    v.x = clamp(v.x + (Math.sin(yaw) * forward + Math.cos(yaw) * side) * distance, -8100, 6200)
    v.z = clamp(v.z + (-Math.cos(yaw) * forward + Math.sin(yaw) * side) * distance, -7800, 5300)
    const change = this.zoom * (1 - Math.exp(-dt * 16))
    this.zoom -= change
    v.height = clamp((v.height + up * Math.max(7, pace * .73) * boost * dt + 4) * Math.exp(change) - 4, 1.75, 29000)
    const base = Math.max(0, this.field.ground(v.x,v.z))
    cam.position.set(v.x, base + v.height, v.z)
    cam.rotation.set(pitch, -yaw, 0, 'YXZ')
    const near = clamp(v.height * .008, .09, 20)
    if (near !== cam.near) {
      cam.near = near
      cam.updateProjectionMatrix()
    }
  }
}
