// What a wall and the car do to each other for as long as they rub: the line on the wall, the scratch along the flank,
// the sparks and the grinding. Presentation only. It watches the drive and never writes it.
import type { Footprint } from '../editor/corridor-profile.ts'
import type { Scratch } from '../rally-car.ts'
import { footprint, kinds, type Contact, type Kind, type Obstacle } from './collision.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import type { Particles } from './particles.ts'
import type { Spot, WallMarks } from './wall-marks.ts'

// How a wall is drawn: its colour, and how far its face stands out from the line of the obstacle, above its foot and at it.
export type Skin = Pick<Footprint, 'front' | 'plinth' | 'color'>
export type WallSound = { grate(level: number, seconds?: number): void; screech(level: number): void }

export const isSolid = ({ kind }: Pick<Contact, 'kind'>) => Boolean((kinds[kind] as Kind).solid)

const tick = 1 / 120
const clamp = (value: number) => Math.max(0, Math.min(1, value))
// The part of a flank that a wall reaches, in metres above the wheels: from the sill to the belt line.
const flank = { low: .2, high: .76 }
// A car that rubs along a wall touches it again and again. After this many seconds without a touch it has left.
const lapse = .12
// Metres rubbed after which the flank gets another, deeper layer of scratches.
const layers = [1, 6, 20, 50]

export function createWallEffects({ marks, skins, car, particles, debris, sound, random = Math.random }: {
  marks: Pick<WallMarks, 'strokes'>
  skins: ReadonlyMap<number, Skin>        // by obstacle
  car: { scratch(mark: Scratch): unknown }
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: WallSound
  random?: () => number
}) {
  const plain: Skin = { front: NaN, plinth: { top: -Infinity, front: 0 }, color: '#a7967f' }
  const spot: Spot = { x: 0, y: 0, z: 0, outX: 0, outZ: 0, color: '#fff' }
  let stroke = 0, reached = 0, onward = 0, penX = 0, penZ = 0 // the wall under the pen, how far along it the line goes, and which way
  let serial = 0, layer = 0, from = 0, to = 0 // of the scratch on the car
  let pressed = 0, press = 0, idle = Infinity, since = tick, // seconds between the last two touches
     sparks = 0, dust = 0, sounding = false
  const spread = (reach: number) => (random() * 2 - 1) * reach

  // The spot on the drawn face of a wall, `along` metres from its start.
  function place(drive: Drive, wall: Obstacle, along: number, faceX: number, faceZ: number, up: number) {
    const dx = wall.bx - wall.ax, dz = wall.bz - wall.az, long = Math.hypot(dx, dz) || 1, side = -dz * faceX + dx * faceZ < 0 ? -1 : 1
    const { front, plinth, color } = skins.get(wall.id) ?? plain
    spot.outX = -dz / long * side
    spot.outZ = dx / long * side
    const x = wall.ax + dx / long * along, z = wall.az + dz / long * along, ground = drive.ground(x + spot.outX * .4, z + spot.outZ * .4)
    spot.y = (Number.isFinite(ground) ? ground : drive.bodyY) + up
    const out = spot.y < plinth.top ? plinth.front : Number.isNaN(front) ? wall.radius : front
    spot.x = x + out * spot.outX
    spot.z = z + out * spot.outZ
    spot.color = color
    return spot
  }

  function draw(drive: Drive, contact: Contact, depth: number) {
    const wall = drive.obstacles.get(contact.against)
    if (!wall) return
    const dx = wall.bx - wall.ax, dz = wall.bz - wall.az, long = Math.hypot(dx, dz)
    if (long < .05) return
    // A low wall stands in pieces, and the car leans on the one behind while its nose is already at the next.
    const next = drive.obstacles.get(wall.id + 1)?.run === wall.run || drive.obstacles.get(wall.id - 1)?.run === wall.run, over = next && !skins.has(wall.id) ? 2 * footprint.length : 0
    const cos = Math.cos(drive.heading), sin = Math.sin(drive.heading), way = drive.vx * dx + drive.vz * dz >= 0 ? 1 : -1
    // The front end of whatever lies against the wall draws the line.
    let x = contact.x, z = contact.z
    if (Math.abs(cos * contact.faceX + sin * contact.faceZ) < .05 && Math.abs(contact.toRight) > .8) {
      const lead = Math.sign(cos * dx + sin * dz) * way * footprint.length
      x = drive.point[0] + lead * cos - contact.toRight * sin
      z = drive.point[1] + lead * sin + contact.toRight * cos
    }
    const along = Math.max(-over, Math.min(long + over, ((x - wall.ax) * dx + (z - wall.az) * dz) / long)), up = (flank.low + flank.high) / 2 + .06
    if (stroke !== wall.id) {
      // On to the next piece of the same face the line goes on. Round a corner a new one begins at the edge.
      const px = penX - wall.ax, pz = penZ - wall.az, before = (px * dx + pz * dz) / long
      const same = stroke && onward === way && since < lapse && Math.abs(px * dz - pz * dx) / long < .1 && Math.abs(along - before) < 5
      if (same) reached = before
      else begin(stroke && onward === way && since < lapse && over === 0 && Math.min(along, long - along) < 1 ? (way > 0 ? 0 : long) : along)
    } else if (onward !== way || since > lapse || Math.abs(along - reached) > 5) begin(along)
    function begin(at: number) {
      stroke = wall!.id
      onward = way
      reached = at
      marks.strokes.begin(place(drive, wall!, at, contact.faceX, contact.faceZ, up), depth, contact.seed + wall!.id)
    }
    if (way * (along - reached) < .06) return
    reached = along
    penX = wall.ax + dx / long * along
    penZ = wall.az + dz / long * along
    stroke = wall.id
    marks.strokes.extend(place(drive, wall, along, contact.faceX, contact.faceZ, up), depth, flank.high - flank.low + .06)
  }

  // Whatever part of the flank has lain against the wall is scratched from end to end, and deeper the further it rubs.
  function wear(contact: Contact, depth: number) {
    const { normalRight, spanFrom, spanTo, rubbed, seed } = contact
    if (Math.abs(normalRight) < .7) return
    const wider = spanFrom < from - .08 || spanTo > to + .08, deeper = rubbed > layers[layer]
    if (!wider && !deeper || spanTo - spanFrom < .1) return
    if (deeper) layer++
    from = spanFrom
    to = spanTo
    const side = Math.sign(normalRight)
    car.scratch({
      x: side * footprint.width, z: 0, normalX: side, normalZ: 0, from: -side * spanFrom, to: -side * spanTo,
      low: flank.low, high: flank.high, spread: .06, depth: Math.min(.7, .12 + .1 * layer + .2 * depth), seed: (seed + 31 * layer) % 997,
    })
  }

  function shed(drive: Drive, { x, z, faceX, faceZ, sliding, toRight }: Contact) {
    const lasted = Math.min(since, lapse), hard = clamp((sliding - 2) / 22), cos = Math.cos(drive.heading), sin = Math.sin(drive.heading)
    sparks = Math.min(10, sparks + 420 * hard * hard * (.6 + .4 * press) * lasted)
    dust = Math.min(4, dust + (10 + 26 * press) * hard * lasted)
    const flat = Math.abs(cos * faceX + sin * faceZ) < .05 && Math.abs(toRight) > .8
    const at = () => flat ? spread(footprint.length * .9) : 0, y = drive.bodyY
    for (; sparks >= 1; sparks--) {
      const along = at(), keep = .45 + .5 * random(), out = 1.2 + 4.5 * random()
      particles.emit({
        x: x + along * cos + .05 * faceX, y: y + .3 + .45 * random(), z: z + along * sin + .05 * faceZ,
        vx: keep * drive.vx + out * faceX + spread(1), vy: .8 + 4 * random(), vz: keep * drive.vz + out * faceZ + spread(1),
        shape: 1, glow: 1, r: 1, g: .5, b: .12, alpha: 1, size: .2, grow: .05, life: .3 + .5 * random(), drag: .5, lift: -9.8,
      })
    }
    for (; dust >= 1; dust--) {
      const along = at(), keep = .25 + .35 * random()
      particles.emit({
        x: x + along * cos + .1 * faceX, y: y + .3 + .5 * random(), z: z + along * sin + .1 * faceZ,
        vx: keep * drive.vx + .8 * faceX, vy: .3 + .7 * random(), vz: keep * drive.vz + .8 * faceZ,
        r: .88, g: .77, b: .62, alpha: .55, size: .3, grow: 1.4 + .8 * random(), life: .9 + .9 * random(), drag: 1.8, lift: -.1,
      })
    }
    if (random() < 5 * hard * press * lasted) debris.throw({
      x: x + .1 * faceX, y: y + .6, z: z + .1 * faceZ, vx: .5 * drive.vx + 1.5 * faceX, vy: 1.5 + 1.5 * random(), vz: .5 * drive.vz + 1.5 * faceZ,
      part: 'graniteChip', spin: 6 + 8 * random(), life: 9 + 4 * random(),
    })
  }

  return {
    // Once a tick, after a new contact has been shown.
    observe(drive: Drive) {
      idle += tick
      const contact = drive.contacts[drive.contacts.length - 1]
      if (!contact || drive.touchAge > 0 || !isSolid(contact)) {
        press *= Math.exp(-tick / .12)
        return
      }
      since = idle
      idle = 0
      if (contact.serial !== serial) {
        serial = contact.serial
        layer = 0
        from = to = contact.ahead
        pressed = 0
      }
      const push = clamp((contact.pressed - pressed) / tick / 25)
      press += (push - press) * (1 - Math.exp(-tick / .12))
      pressed = contact.pressed
      if (contact.tier === 'tap' || contact.aloft) return
      const depth = .5 + .5 * clamp(contact.closing / 9 + .4 * press)
      draw(drive, contact, depth)
      wear(contact, depth)
      if (contact.sliding > 2) shed(drive, contact)
    },
    // Whether it holds the sound of rubbing in this frame.
    render(drive: Drive, seconds: number) {
      idle += seconds
      const contact = drive.contacts[drive.contacts.length - 1]
      const pace = idle < .08 && contact && isSolid(contact) ? clamp((contact.sliding - .3) / 24) : 0
      if (!pace && !sounding) return false
      // At walking pace it only murmurs. The scream of the metal needs speed.
      sound.grate(pace * (.4 + .6 * press))
      if (!drive.flight.flying) sound.screech(.5 * clamp(2 * pace - .5) * (.45 + .55 * press))
      sounding = pace > 0
      return true
    },
    reset() {
      stroke = reached = onward = serial = layer = from = to = pressed = press = sparks = dust = 0
      idle = Infinity
      if (sounding) {
        sound.grate(0)
        sound.screech(0)
      }
      sounding = false
    },
  }
}
