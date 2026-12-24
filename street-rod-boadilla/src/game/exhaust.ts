import type { Drive } from './course.ts'
import type { Particle, Particles } from './particles.ts'

type Vec = { x: number; y: number; z: number }
type Pop = { delay: number; strength: number; both: boolean }
export type ExhaustFrame = Pick<Drive, 'rpm' | 'throttle' | 'limiterCut' | 'engineFailed' | 'damage' | 'shudder' | 'gear' | 'speed'>

const smokeCap = 12
const popCap = 4
const queueCap = 8
const puff = 5
// Keep the light flashes below three per second.
const flashGap = .34

function clamp(value: number) {
  return Math.max(0, Math.min(1, value))
}

// Smoke leaving each pipe. The look is the mean of its sources, weighted by their rates.
export function exhaustLevels({ rpm, throttle, engineFailed, damage = 0, shudder = 0, speed }: ExhaustFrame) {
  const levels = { rate: 0, shade: 0, blue: 0, alpha: 0, oil: 0 }
  if (engineFailed) return levels
  const oil = levels.oil = clamp((damage - .15) / .85)
  function add(rate: number, shade: number, blue: number, alpha: number) {
    levels.rate += rate
    levels.shade += rate * shade
    levels.blue += rate * blue
    levels.alpha += rate * alpha
  }
  add(5 * clamp(1 - speed / 4) * clamp((1600 - rpm) / 500), .78, 0, .16)
  add(16 * clamp((Math.abs(shudder) - .15) / .5), .02, 0, .6)
  if (throttle > 0 && rpm > 6200) add(3, .5, 0, .1)
  add(34 * oil, .42, .08, .4 + .5 * oil)
  if (levels.rate) {
    levels.shade /= levels.rate
    levels.blue /= levels.rate
    levels.alpha /= levels.rate
  }
  return levels
}

export function emitSparks(particles: Pick<Particles, 'emit'>, random: () => number, { x, y, z }: Vec, backward: Vec,
  vx: number, vz: number, count: number) {
  for (let i = 0; i < count; i++) {
    const push = 4 + 7 * random(), side = (random() * 2 - 1) * 2
    particles.emit({
      x, y, z,
      vx: vx + backward.x * push - backward.z * side, vy: backward.y * push + .5 + 2 * random(),
      vz: vz + backward.z * push + backward.x * side,
      shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: 1, size: .025, grow: .025, life: .3 + .4 * random(), drag: .6, lift: -9.8,
    })
  }
}

// Presentation only. It reads the drive once per tick and draws once per frame.
export function createExhaust(particles: Pick<Particles, 'emit'>, hooks: { pop(strength: number): void }, random: () => number = Math.random) {
  const queue: Pop[] = []
  const fired: { strength: number; left: boolean; right: boolean }[] = []
  const trail = [0, 1].map(() => ({ x: 0, y: 0, z: 0 }))
  const particle: Particle = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, age: 0, size: 1, grow: 1,
    r: 1, g: 1, b: 1, alpha: 1, drag: 0, lift: 0, shape: 0, glow: 0,
  }
  let levels = { rate: 0, shade: 0, blue: 0, alpha: 0, oil: 0 }
  let debt = 0, puffs = 0, cooldown = 0, flash = 0
  let previous: { throttle: number; gear: number; rpm: number } | undefined
  let placed = false, right = false

  function silence() {
    queue.length = fired.length = 0
    debt = puffs = 0
  }

  function fire(strength: number, both = false) {
    hooks.pop(strength)
    if (fired.length === popCap) return
    if (both || strength >= .75) fired.push({ strength, left: true, right: true })
    else {
      fired.push({ strength, left: !right, right })
      right = !right
    }
  }

  function schedule(delay: number, strength: number, both = false) {
    if (queue.length < queueCap) queue.push({ delay, strength, both })
  }

  function spread(amount: number) {
    return (random() * 2 - 1) * amount
  }

  function place({ x, y, z }: Vec, vx: number, vy: number, vz: number) {
    particle.x = x
    particle.y = y
    particle.z = z
    particle.vx = vx
    particle.vy = vy
    particle.vz = vz
    particle.age = 0
  }

  function look(shape: 0 | 2, glow: number, r: number, g: number, b: number, alpha: number) {
    particle.shape = shape
    particle.glow = glow
    particle.r = r
    particle.g = g
    particle.b = b
    particle.alpha = alpha
  }

  function send(size: number, grow: number, life: number, drag = 0, lift = 0) {
    particle.size = size
    particle.grow = grow
    particle.life = life
    particle.drag = drag
    particle.lift = lift
    particles.emit(particle)
  }

  function smoke(from: Vec, to: Vec, backward: Vec, vx: number, vz: number, seconds: number, tipIn: boolean) {
    const u = random()
    const push = 1.5 + 2 * random()
    place(to, .2 * vx + backward.x * push + spread(.3), backward.y * push + .3 + spread(.3),
      .2 * vz + backward.z * push + spread(.3))
    // Spread the births over the frame so the trail has no gaps at speed.
    particle.x = from.x + (to.x - from.x) * u
    particle.y = from.y + (to.y - from.y) * u
    particle.z = from.z + (to.z - from.z) * u
    particle.age = (1 - u) * seconds
    const { oil } = levels
    const shade = tipIn ? .03 : levels.shade
    look(0, 0, shade, shade, shade + (tipIn ? 0 : levels.blue), tipIn ? .6 : levels.alpha)
    send(.14 + .26 * oil, .7 + .9 * random() + .6 * oil, 1.6 + 1.2 * random() + .8 * oil, 3, .35)
  }

  function backfire(outlet: Vec, backward: Vec, vx: number, vz: number, s: number, reduced: boolean) {
    for (let i = Math.round(4 + 6 * s); i > 0; i--) {
      const push = (6 + 8 * random()) * (.6 + .6 * s)
      place(outlet, vx + backward.x * push + spread(.8), backward.y * push + spread(.8), vz + backward.z * push + spread(.8))
      look(0, 1, 1, .5 + .3 * random(), .12, 1)
      send(.09 + .07 * s, .26 + .3 * s, .07 + .11 * random() + .05 * s)
    }
    place(outlet, vx + backward.x * 4, backward.y * 4, vz + backward.z * 4)
    look(0, 1, 1, .9, .6, 1)
    send(.1, .18, .06)
    if (s >= .6) emitSparks(particles, random, outlet, backward, vx, vz, Math.floor(6 * s * random()))
    for (let i = 0; i < 2; i++) {
      place(outlet, .2 * vx + backward.x * 2, backward.y * 2, .2 * vz + backward.z * 2)
      look(0, 0, .03, .03, .03, .5)
      send(.15, .8, .9 + .5 * random(), 3, .35)
    }
    if (reduced || flash > 0) return
    flash = flashGap
    place(outlet, vx, 0, vz)
    look(2, 1, 1, .6, .25, .3 * s)
    send(1 + .8 * s, 1 + .8 * s, .07)
  }

  return {
    observe(frame: ExhaustFrame, seconds: number) {
      const { throttle, gear, rpm, damage = 0 } = frame
      const before = previous ?? { throttle, gear, rpm }
      previous = { throttle, gear, rpm }
      levels = exhaustLevels(frame)
      if (frame.engineFailed) return silence()

      debt += levels.rate * seconds
      if (throttle > 0 && before.throttle === 0 && rpm < 4000) puffs += puff
      cooldown -= seconds
      for (let i = queue.length - 1; i >= 0; i--) {
        const pop = queue[i]
        pop.delay -= seconds
        if (pop.delay > 0) continue
        queue.splice(i, 1)
        fire(pop.strength, pop.both)
      }
      if (rpm > 8000 && cooldown <= 0) {
        fire(.8 + .2 * random())
        cooldown = .06 + .05 * random()
      } else if (frame.limiterCut && cooldown <= 0) {
        fire(.45 + .25 * random())
        cooldown = .11 + .08 * random()
      }
      // Engaging a gear also closes the throttle for a moment. Only a lift in the same gear crackles.
      if (throttle === 0 && before.throttle > 0 && gear === before.gear && rpm > 5200) {
        const pops = 1 + Math.floor(3 * random()) + (rpm > 6500 ? 1 : 0)
        for (let i = 0; i < pops; i++) schedule(.08 + .62 * random(), .25 + .25 * random())
      }
      if (before.gear > 0 && gear > before.gear && before.rpm > 6300 && before.throttle > 0) schedule(.05, .8, true)
      if (damage > .5 && throttle > 0 && random() < seconds * (.5 + 3 * (damage - .5))) fire(.3 + .3 * random())
    },
    emit(outlets: readonly Vec[], backward: Vec, vx: number, vz: number, seconds: number, reduced: boolean) {
      const count = Math.min(smokeCap, Math.floor(debt) + puffs)
      const tipIn = Math.min(puffs, count)
      flash -= seconds
      for (let i = 0; i < trail.length; i++) {
        const from = trail[i], to = outlets[i]
        if (!placed || Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) > 5) {
          from.x = to.x
          from.y = to.y
          from.z = to.z
        }
        for (let j = 0; j < count; j++) smoke(from, to, backward, vx, vz, seconds, j < tipIn)
        from.x = to.x
        from.y = to.y
        from.z = to.z
      }
      placed = true
      // A stalled frame drops the smoke above its cap instead of saving it up.
      debt %= 1
      puffs = 0
      for (const { strength, left, right } of fired) {
        if (left) backfire(outlets[0], backward, vx, vz, strength, reduced)
        if (right) backfire(outlets[1], backward, vx, vz, strength, reduced)
      }
      fired.length = 0
    },
    reset() {
      silence()
      previous = undefined
      placed = right = false
      cooldown = flash = 0
    },
  }
}
