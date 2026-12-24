// What a wall and the car do to each other for as long as they rub: the line on the wall, the scratch along the flank,
// the sparks and the grinding. Presentation only. It watches the drive and never writes it.
import type { Footprint } from '../editor/corridor-profile.ts'
import type { Scratch } from '../rally-car.ts'
import { footprint, kinds, outcomeOf, type Contact, type Kind, type Obstacle, type OutcomeId } from './collision.ts'
import type { Drive } from './course.ts'
import type { Debris } from './debris.ts'
import { toWorld, type Place } from './chassis.ts'
import type { Particles } from './particles.ts'
import type { StonePart } from './stone-parts.ts'
import type { Harm, Spot, WallMarks } from './wall-marks.ts'

// How a wall is drawn: its colour, and how far its face stands out from the line of the obstacle, above its foot and at it.
export type Skin = Pick<Footprint, 'front' | 'plinth' | 'color'>
export type Piece = { x: number; z: number; angle: number; long: number; wide: number }
export type WallSound = { grate(level: number, seconds?: number): void; screech(level: number): void; brush?(level: number): void }

// Walls. A post is as hard, but the car cannot rub along it.
export const isSolid = ({ kind }: Pick<Contact, 'kind'>) => Boolean((kinds[kind] as Kind).solid && !(kinds[kind] as Kind).post)

const reach: Place = { x: 0, y: 0, z: 0 }
const tick = 1 / 120
const clamp = (value: number) => Math.max(0, Math.min(1, value))
// The part of a flank that a wall reaches, in metres above the wheels: from the sill to the belt line.
const flank = { low: .2, high: .76 }
// A car that rubs along a wall touches it again and again. After this many seconds without a touch it has left.
const lapse = .12
// Metres rubbed after which the flank gets another, deeper layer of scratches.
const layers = [1, 6, 20, 50]

// What each kind of damage looks like: metres round the blow at the least and the most, and what flies off at once.
type Look = { harm: Harm; from: number; more: number; bricks: number; slabs: number; chips: number; dust: number }
const looks: Partial<Record<OutcomeId, Look>> = {
  scuff: { harm: 'scuff', from: .14, more: .3, bricks: 0, slabs: 0, chips: 2, dust: 2 },
  chip: { harm: 'chip', from: .24, more: .34, bricks: 1, slabs: 5, chips: 10, dust: 8 },
  crack: { harm: 'crack', from: .52, more: .36, bricks: 9, slabs: 9, chips: 12, dust: 18 },
  breach: { harm: 'breach', from: 1.05, more: .5, bricks: 16, slabs: 9, chips: 10, dust: 26 },
}
looks.cornice = looks.embed = looks.breach
// m/s at which each of them has reached its most.
const fullest: Record<Harm, number> = { scuff: 6, chip: 17, crack: 33, breach: 58 }

// Bricks that keep coming out of a hole for a while, on to a heap that grows.
type Slide = { spot: Spot; ground: number; hole: number; wide: number; age: number; owed: number }
const sliding = { bricks: 26, seconds: 1.3, dust: 16 }

export function createWallEffects({ marks, skins, car, particles, debris, sound, breakOff = () => [], random = Math.random }: {
  marks: Pick<WallMarks, 'strokes' | 'harm' | 'heap' | 'leave'>
  skins: ReadonlyMap<number, Skin>        // by obstacle
  car: { scratch(mark: Scratch): unknown }
  particles: Pick<Particles, 'emit'>
  debris: Pick<Debris, 'throw'>
  sound: WallSound
  // Break the drawn pieces of a low wall or a hedge off next to a point, `reach` more on each side.
  breakOff?: (obstacle: number, x: number, z: number, reach: number) => readonly Piece[]
  random?: () => number
}) {
  const plain: Skin = { front: NaN, plinth: { top: -Infinity, front: 0 }, color: '#a7967f' }
  const spot: Spot = { x: 0, y: 0, z: 0, outX: 0, outZ: 0, color: '#fff' }
  const slides: Slide[] = []
  let flattened = 0, brushed = 0          // pieces of hedge seen so far
  let stroke = 0, reached = 0, onward = 0, penX = 0, penZ = 0 // the wall under the pen, how far along it the line goes, and which way
  let serial = 0, layer = 0, from = 0, to = 0 // of the scratch on the car
  let pressed = 0, press = 0, idle = Infinity, since = tick, // seconds between the last two touches
     sparks = 0, dust = 0, sounding = false
  const spread = (reach: number) => (random() * 2 - 1) * reach

  // The spot on the drawn face of a wall, `along` metres from its start. The answer is reused.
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
    const along = Math.max(-over, Math.min(long + over, ((x - wall.ax) * dx + (z - wall.az) * dz) / long)), top = Math.min(flank.high + .09, wall.top - .02), up = (flank.low + top) / 2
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
    marks.strokes.extend(place(drive, wall, along, contact.faceX, contact.faceZ, up), depth, top - flank.low)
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

  function cloud(at: Spot, count: number, wide: number, vx: number, vz: number, size: number, life: number) {
    for (let i = 0; i < count; i++) {
      const out = (.4 + 2.6 * random()) * wide, across = spread(1.6 * wide)
      particles.emit({
        x: at.x + .2 * at.outX - spread(.5 * wide) * at.outZ, y: at.y + spread(.5 * wide), z: at.z + .2 * at.outZ + spread(.5 * wide) * at.outX,
        vx: vx + out * at.outX - across * at.outZ, vy: .3 + 1.5 * random() * wide, vz: vz + out * at.outZ + across * at.outX,
        r: .62, g: .52, b: .41, alpha: .6, size: .5 * size, grow: (1.6 + 1.4 * random()) * size, life: life * (.7 + .6 * random()), drag: 2.4, lift: -.06,
      })
    }
  }

  // Masonry that leaves the wall, `force` 0 to 1.
  function shower(at: Spot, part: StonePart, count: number, wide: number, force: number, vx: number, vz: number) {
    for (let i = 0; i < count; i++) {
      const out = (.6 + 1.5 * random()) * (1 + 2.6 * force), across = spread(1 + 3 * force), aside = spread(.6 * wide)
      debris.throw({
        x: at.x + .2 * at.outX - aside * at.outZ, y: at.y + spread(.55 * wide), z: at.z + .2 * at.outZ + aside * at.outX,
        vx: vx + out * at.outX - across * at.outZ, vy: (.4 + 1.6 * random()) * (1 + 1.6 * force), vz: vz + out * at.outZ + across * at.outX,
        part, spin: 4 + 9 * random(), life: 16 + 8 * random(),
      })
    }
  }

  // The mark of a blow, and what flies off.
  function strike(drive: Drive, contact: Contact) {
    const outcome = outcomeOf(contact)
    if (outcome === 'chunk' || outcome === 'vault') return shatter(drive, contact)
    const look = looks[outcome], wall = drive.obstacles.get(contact.obstacle)
    if (!look || !wall) return
    const dx = wall.bx - wall.ax, dz = wall.bz - wall.az, long = Math.hypot(dx, dz) || 1, { harm, from, more, bricks, slabs, chips, dust } = look
    const force = clamp(contact.closing / fullest[harm]), along = ((contact.x - wall.ax) * dx + (contact.z - wall.az) * dz) / long
    const radius = Math.min(from + more * force, .55 * long), edge = Math.min(.7 * radius, long / 2)
    const up = Math.min((contact.aloft ? Math.max(.2, toWorld(drive, contact.right, contact.up, -contact.ahead, reach).y - wall.base) : harm === 'breach' ? .82 : harm === 'crack' ? .66 : .5), wall.top - .1)
    const spot = { ...place(drive, wall, Math.max(edge, Math.min(long - edge, along)), contact.faceX, contact.faceZ, up) }
    const hole = marks.harm(harm, spot, radius, wall.base + wall.top - spot.y, contact.seed)
    // What comes off the wall is swept along with the car, and thrown back at it.
    const vx = .35 * drive.vx, vz = .35 * drive.vz
    shower(spot, 'brick', Math.ceil(.6 * bricks), radius, force, vx, vz)
    shower(spot, 'halfBrick', Math.floor(.4 * bricks), radius, force, vx, vz)
    shower(spot, 'plasterSlab', slabs, radius, force, vx, vz)
    shower(spot, 'plasterChip', chips, radius, force, vx, vz)
    cloud(spot, dust, .5 + radius, vx, vz, harm === 'breach' ? 1.5 : .8 + .4 * radius, harm === 'breach' ? 3.4 : harm === 'crack' ? 2 : 1.3)
    if (hole < 0) return
    const ground = drive.ground(spot.x + .5 * spot.outX, spot.z + .5 * spot.outZ)
    slides.push({ spot, ground: Number.isFinite(ground) ? ground : wall.base, hole, wide: radius, age: 0, owed: 0 })
  }

  // The top of a low wall comes off in blocks, which the car pushes on ahead.
  function shatter(drive: Drive, contact: Contact) {
    const { closing, x, z, faceX, faceZ, obstacle } = contact, force = clamp(closing / 40)
    const wall = drive.obstacles.get(obstacle)!
    const pieces = breakOff(obstacle, x, z, closing > 25 ? 1 : 0)
    for (const piece of pieces) marks.leave('stub', piece.x, wall.base, piece.z, piece.angle, piece.long, piece.wide / .43)
    const count = Math.max(2, 2 * pieces.length)
    for (let i = 0; i < 3 * count; i++) {
      const on = (.2 + .35 * random()) * closing, aside = spread(1.2), part = i < count ? 'masonryBlock' : i % 3 ? 'halfBrick' : 'plasterSlab'
      debris.throw({
        x: x - .3 * faceX - aside * faceZ, y: wall.base + .45 + .4 * random(), z: z - .3 * faceZ + aside * faceX,
        vx: -on * faceX - aside * 2 * faceZ, vy: (1.4 + 2.4 * random()) * (.7 + force), vz: -on * faceZ + aside * 2 * faceX, part, spin: 3 + 6 * random(), life: 18 + 8 * random(),
      })
    }
    Object.assign(spot, { x, y: wall.base + .6, z, outX: faceX, outZ: faceZ })
    cloud(spot, 22, 1, .2 * drive.vx, .2 * drive.vz, 1.1, 2.2)
  }

  // Leaves in the air, and a gap that stays.
  function rustle(drive: Drive, id: number, first: boolean) {
    const bush = drive.obstacles.get(id)
    if (!bush || bush.kind !== 'hedge') return
    const x = (bush.ax + bush.bx) / 2, z = (bush.az + bush.bz) / 2, pace = Math.hypot(drive.vx, drive.vz), force = clamp(pace / 22)
    for (const piece of breakOff(id, x, z, 0)) marks.leave('litter', piece.x, bush.base, piece.z, piece.angle, piece.long, piece.wide)
    for (let i = 0; i < 9 + 20 * force; i++) {
      const keep = .25 + .7 * random(), dark = random()
      particles.emit({
        x: x + spread(.35), y: bush.base + .25 + .5 * random(), z: z + spread(.35), vx: keep * drive.vx + spread(2.2), vy: 1.2 + (2 + 3 * force) * random(), vz: keep * drive.vz + spread(2.2),
        r: .16 + .1 * dark, g: .26 + .12 * dark, b: .08 + .05 * dark, alpha: 1, size: .18 + .14 * random(), grow: .2, life: .9 + 1.1 * random(), drag: 1.6, lift: -3.4,
      })
    }
    for (let i = 0; i < 1 + 2 * force; i++) debris.throw({
      x, y: bush.base + .45, z, vx: (.35 + .5 * random()) * drive.vx + spread(1.6), vy: 1.5 + 2.5 * random(), vz: (.35 + .5 * random()) * drive.vz + spread(1.6),
      part: random() < .55 ? 'leafClump' : 'twig', spin: 5 + 8 * random(), life: 12 + 6 * random(),
    })
    if (first) sound.brush?.(.25 + .75 * force)
    // Twigs draw fine lines along both flanks.
    if (brushed++ % 4 || brushed > 24) return
    for (const side of [-1, 1]) car.scratch({
      x: side * footprint.width, z: 0, normalX: side, normalZ: 0, from: -side * 1.95, to: side * 1.95, low: .3, high: .64, spread: .05, depth: .13 + .012 * brushed, seed: (id * 7 + side + 1) % 997,
    })
  }

  // The wall above a hole goes on crumbling.
  function crumble(slide: Slide, seconds: number) {
    const { spot, wide } = slide, before = slide.age / sliding.seconds
    slide.age += seconds
    const share = Math.min(1, slide.age / sliding.seconds)
    slide.owed += (share - before) * sliding.bricks
    for (; slide.owed >= 1; slide.owed--) {
      shower(spot, random() < .3 ? 'plasterSlab' : random() < .5 ? 'halfBrick' : 'brick', 1, 1.3 * wide, .08, 0, 0)
      if (random() < sliding.dust / sliding.bricks) cloud(spot, 1, wide, 0, 0, 1.5, 3.2)
    }
    marks.heap(slide.hole, spot, slide.ground - .03, .8 * wide, share * (2 - share))
    return share < 1
  }

  return {
    strike,
    // Once a tick, after a new contact has been shown.
    observe(drive: Drive) {
      for (let first = true; flattened < drive.gone.length; flattened++, first = false) rustle(drive, drive.gone[flattened], first)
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
      for (let i = slides.length - 1; i >= 0; i--) if (!crumble(slides[i], seconds)) slides.splice(i, 1)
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
      slides.length = flattened = brushed = 0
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
