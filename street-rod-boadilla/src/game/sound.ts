import type { Drive } from './course.ts'
import { bit, dyingFraction } from './failure.ts'

type Motor = Pick<Drive, 'rpm' | 'throttle' | 'limiterCut' | 'engineFailed' | 'skid' | 'airborne' | 'shudder'>
  & Partial<Pick<Drive, 'cylinders' | 'seized' | 'speed' | 'failures' | 'failureSeed' | 'failureAge'>> & { harm?: Pick<Drive['harm'], 'dead'> }
type SoundFrame = Motor & Pick<Drive, 'speed' | 'landingCount' | 'landingSpeed'>

// One beat in four goes missing on three cylinders, and two in four on two.
export function misfireLevels(cylinders = 4) {
  return cylinders === 3 ? { depth: .45, divisor: 120, level: .85 }
    : cylinders === 2 ? { depth: .7, divisor: 60, level: .7 }
    : { depth: 0, divisor: 120, level: 1 }
}

// Blown up, or stopped by a crash.
const stopped = ({ engineFailed, harm }: Motor) => engineFailed || harm?.dead === true

export function audioLevels(frame: Motor) {
  const { engineFailed, failures = 0, failureSeed = 0, failureAge = 0 } = frame
  const open = Boolean(failures & bit.exhaustDrop)
  return {
    // Two firings per revolution in a four-stroke inline four.
    frequency: frame.rpm / 30,
    engine: stopped(frame) || frame.limiterCut ? 0 : (.125 + .15 * frame.throttle) * (1 + .55 * (frame.shudder ?? 0))
      * misfireLevels(frame.cylinders).level * (open ? 1.35 : 1),
    // Without its silencer the engine rasps.
    rasp: open ? 1.8 : 1,
    skid: frame.airborne ? 0 : frame.skid,
    // A dying engine stumbles more and more.
    miss: Math.max(misfireLevels(frame.cylinders).depth, .5 * dyingFraction({ engineFailed, failures, failureSeed, failureAge })),
    // Metal dragging inside a locked engine and gearbox.
    grind: frame.seized ? .12 * Math.min(1, (frame.speed ?? 0) / 20) : 0,
  }
}

export function tyreLevels(skid: number, speed: number) {
  const slip = Math.min(1, speed * skid / 25)
  return {
    slip,
    scrub: .17 * skid * Math.sqrt(Math.min(1, speed / 12)),
    squeal: .76 * skid * Math.sqrt(slip),
  }
}

export type BangLevels = { crack: number; thump: number; decay: number; hold?: number }

export function popLevels(strength: number): BangLevels {
  return { crack: .5 * strength, thump: .35 * strength, decay: .028 + .03 * strength }
}

// A bigger explosion starts lower and rolls on for longer. Above 1 it does not get louder:
// it gets deeper and longer, and a second report follows the first.
// The louder of each part of two bangs that start together.
export function louderBang(one: BangLevels, other: BangLevels): Required<BangLevels> {
  return {
    crack: Math.max(one.crack, other.crack), thump: Math.max(one.thump, other.thump),
    decay: Math.max(one.decay, other.decay), hold: Math.max(one.hold ?? 0, other.hold ?? 0),
  }
}

export function boomLevels(strength: number) {
  const level = Math.max(0, Math.min(1, strength)), over = Math.max(0, Math.min(1, strength - 1))
  return { sub: 1.1 * level, blast: 1.2 * level, debris: .9 * level, echo: .55 * level,
    pitch: 95 - 25 * level - 14 * over, floor: 28 - 6 * over, drop: .7 + .6 * over,
    body: .16 + .16 * level + .3 * over, tail: .25 + .35 * level + .7 * over, roll: 1.6 + 1.2 * over,
    ring: 1.2 + over, duck: 1 - .75 * level, lull: .25 + .5 * over, second: over ? .55 + .3 * over : 0 }
}

// How far slow motion pulls every pitch down, and the frequency above which it swallows the sound, at a share of the normal speed.
export function slowLevels(rate: number) {
  return { cents: Math.round(540 * Math.log2(rate)), open: rate >= 1 ? Infinity : 700 * 24 ** Math.max(0, (rate - .15) / .85) }
}

// Two low notes count her in. The third is an octave higher and long: the jacket comes down and the clock starts.
export const beepNotes = { ready: { pitch: 523.25, seconds: .35 }, go: { pitch: 1046.5, seconds: .95 } }

// How loud each lasting voice of a damaged car is at its full level.
const lastingLevels = { rasp: .3, howl: 1.3, rim: .5, jet: .16 }
export type LastingVoice = keyof typeof lastingLevels

// All sources run continuously. This also lets an OfflineAudioContext render the
// exact same graph as the client, including fast changes between video frames.
export function createVoices(ctx: BaseAudioContext) {
  function gain(output: AudioNode) {
    const node = ctx.createGain()
    node.gain.value = 0
    node.connect(output)
    return node
  }

  const filters: BiquadFilterNode[] = []
  function filter(type: BiquadFilterType, frequency: number, output: AudioNode) {
    const node = ctx.createBiquadFilter()
    filters.push(node)
    node.type = type
    node.frequency.value = frequency
    node.Q.value = .7
    node.connect(output)
    return node
  }

  const master = ctx.createDynamicsCompressor()
  master.threshold.value = -10
  master.knee.value = 8
  master.ratio.value = 3
  master.attack.value = .003
  master.release.value = .1
  // Leave headroom for the compressor's automatic makeup gain.
  const output = gain(ctx.destination)
  output.gain.value = .58
  // Closed in slow motion. Fully open it lets everything pass.
  const veil = filter('lowpass', ctx.sampleRate / 2, output)
  veil.Q.value = 0
  master.connect(veil)
  const volume = gain(master)
  let outputLevel = 1
  // Everything but the explosions. It ducks under each one, as ears do.
  const bed = gain(volume)
  bed.gain.value = 1
  const motor = gain(bed), mechanical = gain(bed), intake = gain(bed)
  const scrub = gain(bed), squeal = gain(bed), impact = gain(bed)
  const crack = gain(bed), thump = gain(bed), grind = gain(bed)
  const clang = gain(bed), hot = gain(bed), tick = gain(bed), whistle = gain(bed)
  const knock = gain(bed), thud = gain(bed), grate = gain(bed), screech = gain(bed)
  const cobbles = gain(bed), crunch = gain(bed), turf = gain(bed), kerb = gain(bed), leaves = gain(bed), tube = gain(bed), iron = gain(bed), glass = gain(bed), tinkle = gain(bed), wood = gain(bed)
  // What lasts as long as the car is in that state. rasp: a loose part on the road. howl: a wing on a tyre. rim: a wheel without its tyre. jet: steam from the radiator.
  const lasting = { rasp: gain(bed), howl: gain(bed), rim: gain(bed), jet: gain(bed) }
  const drag = gain(bed), fire = gain(bed), beep = gain(volume)
  const miss = gain(motor)
  miss.gain.value = 1
  const exhaust = filter('lowpass', 240, miss)
  const pulse = ctx.createOscillator(), rumble = ctx.createOscillator(), skip = ctx.createOscillator()
  const missDepth = ctx.createGain()
  missDepth.gain.value = 0
  missDepth.connect(miss.gain)
  const harmonics = new Float32Array([0, 1, .52, .31, .19, .11, .13, .07, .04, .06, .02, .03, .02])
  pulse.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(harmonics.length), harmonics))
  pulse.connect(exhaust)
  rumble.connect(mechanical)
  skip.connect(missDepth)

  const noise = ctx.createBufferSource()
  noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const samples = noise.buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  noise.loop = true
  // Broad road friction feeds two tyre resonances. Let them wander with
  // low-frequency noise so even a sustained lock has no fixed pitch.
  const hiss = filter('bandpass', 620, scrub)
  noise.connect(hiss)
  const lower = filter('bandpass', 690, squeal), upper = filter('bandpass', 1170, squeal)
  lower.Q.value = 16
  upper.Q.value = 23
  noise.connect(lower)
  noise.connect(upper)
  const flutter = ctx.createGain()
  flutter.gain.value = 2600
  noise.connect(filter('lowpass', 16, flutter))
  flutter.connect(lower.frequency)
  flutter.connect(upper.frequency)
  noise.connect(filter('bandpass', 540, intake))
  noise.connect(filter('lowpass', 160, impact))
  const snap = filter('bandpass', 1400, crack)
  snap.Q.value = 1.1
  noise.connect(snap)
  noise.connect(filter('lowpass', 220, thump))
  const scrape = filter('bandpass', 2200, grind)
  scrape.Q.value = 3
  noise.connect(scrape)
  noise.connect(filter('highpass', 3500, hot))
  const tap = filter('bandpass', 4200, tick)
  tap.Q.value = 6
  noise.connect(tap)
  const spout = filter('bandpass', 2600, whistle)
  spout.Q.value = 18
  noise.connect(spout)
  const metal = filter('bandpass', 3100, drag)
  metal.Q.value = 4
  noise.connect(metal)
  const body = filter('bandpass', 1500, lasting.rasp), edge = filter('bandpass', 3600, lasting.rasp)
  body.Q.value = 2
  edge.Q.value = 5
  noise.connect(body)
  noise.connect(edge)
  noise.connect(filter('highpass', 2400, lasting.jet))
  // Rubber on sheet metal moans low, and its pitch wanders.
  for (const [frequency, q] of [[330, 14], [505, 18]]) {
    const moan = filter('bandpass', frequency, lasting.howl)
    moan.Q.value = q
    noise.connect(moan)
    const drift = ctx.createGain()
    drift.gain.value = .16
    flutter.connect(drift)
    drift.connect(moan.frequency)
  }
  for (const [frequency, q] of [[240, 3], [1250, 7], [2900, 9]]) {
    const ring = filter('bandpass', frequency, lasting.rim)
    ring.Q.value = q
    noise.connect(ring)
  }
  // The level of the flames wanders with slow noise, so they flutter.
  const flames = ctx.createGain(), flicker = ctx.createGain()
  flames.connect(fire)
  noise.connect(filter('lowpass', 380, flames))
  flicker.gain.value = 9
  noise.connect(filter('lowpass', 16, flicker))
  flicker.connect(flames.gain)
  // Three partials that do not line up ring like sheet metal.
  const sheet = [410, 1132, 2214].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(clang)
    return partial
  })
  // Stone against bodywork: low partials that die at once, over a dull burst of noise.
  const stone = [172, 407, 731].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(knock)
    return partial
  })
  noise.connect(filter('bandpass', 520, knock))
  // A heavy stone falling on the ground.
  const weight = ctx.createOscillator()
  weight.frequency.value = 58
  weight.connect(thud)
  noise.connect(filter('lowpass', 130, thud))
  // Bodywork scraping along stone.
  noise.connect(filter('bandpass', 1050, grate))
  const shriek = filter('bandpass', 2750, grate)
  shriek.Q.value = 5
  noise.connect(shriek)
  // A whole car sliding over the road on its bodywork: a tearing roar with a scream on top that wanders and flutters.
  const steel = ctx.createGain(), wander = ctx.createOscillator(), roam = ctx.createGain(), chatter = ctx.createGain()
  steel.gain.value = .8
  steel.connect(screech)
  noise.connect(filter('bandpass', 620, steel))
  for (const [pitch, sharp] of [[1720, 9], [2380, 13], [3650, 11]]) {
    const cry = filter('bandpass', pitch, steel)
    cry.Q.value = sharp
    noise.connect(cry)
    roam.connect(cry.detune)
  }
  wander.frequency.value = 3.1
  wander.connect(roam)
  roam.gain.value = 190
  chatter.gain.value = 3
  noise.connect(filter('lowpass', 24, chatter))
  chatter.connect(steel.gain)
  // Tyres on paving stones: a low drone whose level flutters with the stones.
  const stones = ctx.createGain(), patter = ctx.createGain()
  stones.gain.value = .5
  stones.connect(cobbles)
  noise.connect(filter('lowpass', 170, stones))
  noise.connect(filter('bandpass', 310, stones))
  patter.gain.value = 5
  noise.connect(filter('lowpass', 34, patter))
  patter.connect(stones.gain)
  // Tyres pressing through grass and soil.
  noise.connect(filter('lowpass', 290, turf))
  noise.connect(filter('bandpass', 1900, turf))
  // Rubber over the edge of a kerb: a low, muffled tap with no note in it.
  noise.connect(filter('lowpass', 110, kerb))
  noise.connect(filter('lowpass', 230, kerb))
  // Leaves and twigs whipping along the car: a dry rush.
  noise.connect(filter('bandpass', 2600, leaves))
  noise.connect(filter('highpass', 4200, leaves))
  // A hollow steel pole: higher, longer partials than a panel has.
  const pipes = [623, 1716, 3364], pipe = pipes.map((frequency, i) => {
    const partial = ctx.createOscillator(), share = ctx.createGain()
    partial.frequency.value = frequency
    share.gain.value = [1, .6, .35][i]
    partial.connect(share)
    share.connect(tube)
    return partial
  })
  // Cast iron: a low toll that dies slowly, with a harsh edge.
  const toll = [146, 391, 803, 1370].map((frequency, i) => {
    const partial = ctx.createOscillator(), share = ctx.createGain()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    share.gain.value = [1, .8, .45, .25][i]
    partial.connect(share)
    share.connect(iron)
    return partial
  })
  // Wood that splits: a hollow knock under a tearing crack.
  const trunk = [118, 263, 512].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(wood)
    return partial
  })
  noise.connect(filter('bandpass', 1500, wood))
  // The start signal: a clear note with its octave.
  const tones = [[1, 1], [2, .35]].map(([octave, level]) => {
    const tone = ctx.createOscillator(), share = ctx.createGain()
    tone.frequency.value = beepNotes.go.pitch * octave
    share.gain.value = level
    tone.connect(share)
    share.connect(beep)
    return tone
  })
  // The horn of a small car: two reeds a third apart, sharp and nasal.
  const horn = gain(bed), reeds = [415, 522].map(frequency => {
    const reed = ctx.createOscillator()
    reed.type = 'sawtooth'
    reed.frequency.value = frequency
    reed.connect(filter('bandpass', 1150, horn))
    return reed
  })
  // An explosion: a falling sub, a blast of noise that closes down, crackling
  // debris, and echoes from the buildings on both sides. Soft clipping makes it dense.
  const explosion = ctx.createWaveShaper()
  explosion.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(2.4 * (i / 512 - 1)))
  const loud = gain(volume)
  loud.gain.value = 1.4
  explosion.connect(loud)
  const subGain = gain(explosion), blast = gain(explosion), debris = gain(explosion), echo = gain(volume)
  const sub = ctx.createOscillator()
  sub.frequency.value = 70
  sub.connect(subGain)
  const roar = filter('lowpass', 180, blast)
  noise.connect(roar)
  const crackle = ctx.createBufferSource()
  crackle.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const grains = crackle.buffer.getChannelData(0)
  for (let i = 0; i < grains.length; i++) {
    // About 90 grains a second, each a click that dies within a millisecond or two.
    const born = Math.random() < 90 / ctx.sampleRate
    grains[i] = born ? (Math.random() < .5 ? -1 : 1) * (.4 + .6 * Math.random()) : (grains[i - 1] ?? 0) * -.94
  }
  crackle.loop = true
  crackle.connect(filter('lowpass', 5200, debris))
  // A pane that breaks: bright grains over a high ring.
  const splinters = filter('highpass', 4600, glass)
  crackle.connect(splinters)
  const pane = filter('bandpass', 6800, glass)
  pane.Q.value = 9
  noise.connect(pane)
  // Lumps of glass that rain on the road, each with a note of its own.
  for (const [pitch, sharp] of [[3900, 26], [5300, 34], [7400, 38]]) {
    const note = filter('bandpass', pitch, tinkle)
    note.Q.value = sharp
    crackle.connect(note)
  }
  // Gravel is the same grains, denser, over a hiss.
  const grit = ctx.createGain()
  grit.gain.value = 1.5
  grit.connect(crunch)
  crackle.connect(filter('bandpass', 2400, grit))
  noise.connect(filter('bandpass', 1300, crunch))
  for (const [seconds, side] of [[.17, -.8], [.29, .8]]) {
    const delay = ctx.createDelay(.5), again = ctx.createGain(), pan = ctx.createStereoPanner()
    delay.delayTime.value = seconds
    again.gain.value = .42
    pan.pan.value = side
    pan.connect(echo)
    const wall = filter('lowpass', 900, pan)
    explosion.connect(delay)
    delay.connect(again)
    again.connect(delay)
    delay.connect(wall)
  }
  const sources = [pulse, rumble, skip, noise, sub, crackle, ...sheet, ...stone, ...pipe, ...toll, ...trunk, ...reeds, weight, wander, ...tones]
  for (const source of sources) source.start()
  // What slow motion pulls down. The scream of the bodywork keeps its own wandering on top.
  const pitches = [...sources, ...filters.filter(node => node !== veil)].map(({ detune }) => detune)
  const parameters = [pulse.frequency, rumble.frequency, lower.frequency, upper.frequency, exhaust.frequency, hiss.frequency,
    motor.gain, mechanical.gain, intake.gain, scrub.gain, squeal.gain, impact.gain, crack.gain, thump.gain, grind.gain,
    clang.gain, hot.gain, tick.gain, whistle.gain, spout.frequency, drag.gain, fire.gain, beep.gain, knock.gain, thud.gain, grate.gain, screech.gain, cobbles.gain, crunch.gain, turf.gain, kerb.gain, leaves.gain, tube.gain, iron.gain, glass.gain, tinkle.gain, wood.gain, ...tones.map(tone => tone.frequency),
    skip.frequency, missDepth.gain,
    sub.frequency, roar.frequency, subGain.gain, blast.gain, debris.gain, echo.gain, bed.gain]
  let ringing: Required<BangLevels> & { at: number } = { at: -1, crack: 0, thump: 0, decay: 0, hold: 0 }
  let landings = 0, last = 0, boomed = { at: -1, strength: 0 }

  function bang(levels: BangLevels, time = ctx.currentTime) {
    const at = Math.max(time, last)
    // Bangs that start together share the two gains.
    const together = at === ringing.at
    const loudest = together ? louderBang(ringing, levels) : { hold: 0, ...levels }
    if (together) for (const { gain: param } of [crack, thump]) param.cancelScheduledValues(at)
    ringing = { ...loudest, at }
    const { decay, hold } = loudest
    crack.gain.setTargetAtTime(loudest.crack, at, .001)
    crack.gain.setTargetAtTime(0, at + .004 + hold, decay)
    thump.gain.setTargetAtTime(loudest.thump, at, .002)
    thump.gain.setTargetAtTime(0, at + .012 + hold, .05 + decay)
  }

  return {
    start(count: number, rpm = 900) {
      last = ctx.currentTime
      landings = count
      for (const param of parameters) param.cancelScheduledValues(last)
      pulse.frequency.setValueAtTime(rpm / 30, last)
      rumble.frequency.setValueAtTime(rpm / 60, last)
      skip.frequency.setValueAtTime(rpm / 120, last)
      missDepth.gain.setValueAtTime(0, last)
      for (const node of [motor, mechanical, intake, scrub, squeal, impact, crack, thump, grind, clang, hot, tick, whistle, drag, fire, beep, knock, thud, grate, screech, cobbles, crunch, turf, kerb, leaves, tube, iron, glass, tinkle, wood, ...Object.values(lasting), subGain, blast, debris, echo]) node.gain.setValueAtTime(0, last)
      bed.gain.setValueAtTime(1, last)
      boomed = { at: -1, strength: 0 }
      ringing.at = -1
      volume.gain.setTargetAtTime(outputLevel, last, .018)
    },
    update(frame: SoundFrame, time = ctx.currentTime) {
      // Separate ticks pumped in the same audio quantum while bounding latency
      // after a long frame. No stale events survive a pause.
      const at = last = Math.min(time + .055, Math.max(time, last + .003))
      const { frequency, engine, skid, miss: missing, grind: scraping, rasp } = audioLevels(frame)
      pulse.frequency.setTargetAtTime(frequency, at, .012)
      rumble.frequency.setTargetAtTime(frequency / 2, at, .018)
      skip.frequency.setTargetAtTime(frame.rpm / misfireLevels(frame.cylinders).divisor, at, .012)
      missDepth.gain.setTargetAtTime(missing, at, .05)
      exhaust.frequency.setTargetAtTime((190 + frequency * 1.6 + frame.throttle * 2100) * rasp, at, .02)
      motor.gain.setTargetAtTime(engine, at, engine ? .012 : .005)
      intake.gain.setTargetAtTime(engine * frame.throttle * .26, at, .012)
      mechanical.gain.setTargetAtTime(stopped(frame) ? 0 : .035, at, stopped(frame) ? .065 : .015)
      grind.gain.setTargetAtTime(scraping, at, .03)
      const tyre = tyreLevels(skid, frame.speed)
      hiss.frequency.setTargetAtTime(480 + 640 * tyre.slip, at, .026)
      lower.frequency.setTargetAtTime(620 + 235 * tyre.slip, at, .032)
      upper.frequency.setTargetAtTime(1090 + 290 * tyre.slip, at, .042)
      scrub.gain.setTargetAtTime(tyre.scrub, at, .019)
      squeal.gain.setTargetAtTime(tyre.squeal, at, .028)
      if (frame.landingCount !== landings && frame.landingSpeed > 1.5) {
        impact.gain.setTargetAtTime(Math.min(.68, frame.landingSpeed * .13), at, .003)
        impact.gain.setTargetAtTime(0, at + .015, .048)
      }
      landings = frame.landingCount
    },
    bang,
    boom(strength: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      // A smaller explosion during a bigger one only adds its crack.
      const since = at - boomed.at
      if (strength < boomed.strength ? since < 1.2 : strength === boomed.strength && since < .1) {
        return bang({ crack: 1.2 * strength, thump: .8 * strength, decay: .06 }, at)
      }
      boomed = { at, strength }
      const levels = boomLevels(strength)
      for (const { gain: param } of [subGain, blast, debris, echo, bed]) param.cancelScheduledValues(at)
      for (const param of [sub.frequency, roar.frequency]) param.cancelScheduledValues(at)
      sub.frequency.setValueAtTime(levels.pitch, at)
      sub.frequency.exponentialRampToValueAtTime(levels.floor, at + levels.drop)
      roar.frequency.setValueAtTime(7000, at)
      roar.frequency.exponentialRampToValueAtTime(900, at + .18)
      if (levels.second) {
        roar.frequency.setValueAtTime(900, at + .21)
        roar.frequency.exponentialRampToValueAtTime(3500, at + .22)
      }
      roar.frequency.exponentialRampToValueAtTime(140, at + levels.roll)
      subGain.gain.setTargetAtTime(levels.sub, at, .004)
      subGain.gain.setTargetAtTime(0, at + .09, levels.body)
      blast.gain.setTargetAtTime(levels.blast, at, .002)
      blast.gain.setTargetAtTime(0, at + .08, levels.tail)
      debris.gain.setTargetAtTime(levels.debris, at + .06, .04)
      debris.gain.setTargetAtTime(0, at + (levels.second ? .62 : .3), .8 * levels.tail)
      if (levels.second) {
        blast.gain.setTargetAtTime(levels.second * levels.blast, at + .22, .003)
        blast.gain.setTargetAtTime(0, at + .3, levels.tail)
      }
      echo.gain.setTargetAtTime(levels.echo, at, .01)
      echo.gain.setTargetAtTime(0, at + levels.ring, .5)
      bed.gain.setTargetAtTime(levels.duck, at, .008)
      bed.gain.setTargetAtTime(1, at + levels.lull, .35)
    },
    // A steel panel hitting its stops.
    clang(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      clang.gain.setTargetAtTime(.25 * level, at, .001)
      clang.gain.setTargetAtTime(0, at + .005, .18)
    },
    knock(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      knock.gain.setTargetAtTime(.55 * level, at, .001)
      knock.gain.setTargetAtTime(0, at + .006, .03 + .03 * level)
    },
    thud(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      thud.gain.setTargetAtTime(1.3 * level, at, .004)
      thud.gain.setTargetAtTime(0, at + .03, .07 + .08 * level)
    },
    // With `seconds` it dies away by itself. Without, it holds its level.
    grate(level: number, seconds = 0, time = ctx.currentTime) {
      const at = Math.max(time, last)
      grate.gain.setTargetAtTime(.34 * level, at, .008)
      if (seconds) grate.gain.setTargetAtTime(0, at + .3 * seconds, .35 * seconds)
    },
    // Bodywork sliding over the road. It holds its level.
    screech(level: number, time = ctx.currentTime) {
      screech.gain.setTargetAtTime(.5 * level, Math.max(time, last), .03)
    },
    // How loud the tyres roll over paving stones, gravel and grass.
    roll(stone: number, gravel: number, grass: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      cobbles.gain.setTargetAtTime(1.3 * stone, at, .05)
      crunch.gain.setTargetAtTime(.55 * gravel, at, .04)
      turf.gain.setTargetAtTime(.3 * grass, at, .05)
    },
    brush(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      leaves.gain.setTargetAtTime(.32 * level, at, .012)
      leaves.gain.setTargetAtTime(0, at + .09, .09)
    },
    tube(level: number, pitch = 1, time = ctx.currentTime) {
      const at = Math.max(time, last)
      pipe.forEach((partial, i) => partial.frequency.setValueAtTime(pipes[i] * pitch, at))
      tube.gain.setTargetAtTime(.2 * level, at, .001)
      tube.gain.setTargetAtTime(0, at + .008, .1 + .16 * level)
    },
    iron(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      iron.gain.setTargetAtTime(.3 * level, at, .001)
      iron.gain.setTargetAtTime(0, at + .012, .12 + .22 * level)
    },
    glass(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      glass.gain.setTargetAtTime(1.1 * level, at, .001)
      glass.gain.setTargetAtTime(0, at + .03, .13)
    },
    // A whole window: a sharp crash, and lumps that go on falling for a second and more.
    shatter(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      crack.gain.setTargetAtTime(.7 * level, at, .001)
      crack.gain.setTargetAtTime(0, at + .012, .03)
      glass.gain.setTargetAtTime(2.4 * level, at, .001)
      glass.gain.setTargetAtTime(.5 * level, at + .04, .05)
      glass.gain.setTargetAtTime(0, at + .3, .25)
      tinkle.gain.setTargetAtTime(6 * level, at + .06, .05)
      tinkle.gain.setTargetAtTime(0, at + .4, .55)
    },
    // The harder it is, the longer it goes on splitting.
    wood(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      wood.gain.setTargetAtTime(.8 * level, at, .001)
      wood.gain.setTargetAtTime(.12 * level, at + .015, .02)
      if (level > .5) wood.gain.setTargetAtTime(.6 * level, at + .09, .002)
      wood.gain.setTargetAtTime(0, at + .11, .03 + .05 * level)
    },
    // A tyre running over a kerb. Short and quiet, because it is no impact.
    kerb(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      kerb.gain.setTargetAtTime(.35 + .5 * level, at, .001)
      kerb.gain.setTargetAtTime(0, at + .006, .011)
    },
    steam(level: number, time = ctx.currentTime) {
      hot.gain.setTargetAtTime(.1 * level, Math.max(time, last), .1)
    },
    // Loose metal dragging along the road.
    scrape(level: number, time = ctx.currentTime) {
      drag.gain.setTargetAtTime(.15 * level, Math.max(time, last), .04)
    },
    hold(voice: LastingVoice, level: number, time = ctx.currentTime) {
      lasting[voice].gain.setTargetAtTime(lastingLevels[voice] * level, Math.max(time, last), .04)
    },
    // It holds its level. A tired battery lets the pitch sink below 1.
    horn(level: number, pitch = 1, time = ctx.currentTime) {
      const at = Math.max(time, last)
      horn.gain.setTargetAtTime(.34 * level, at, .012)
      reeds.forEach((reed, i) => reed.frequency.setTargetAtTime([415, 522][i] * pitch, at, .03))
    },
    fire(level: number, time = ctx.currentTime) {
      fire.gain.setTargetAtTime(.22 * level, Math.max(time, last), .15)
    },
    // Steam forced through a crack. The pitch falls as the pressure drops.
    whistle(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      spout.frequency.setValueAtTime(2600, at)
      spout.frequency.exponentialRampToValueAtTime(1400, at + 2.5)
      whistle.gain.setTargetAtTime(.12 * level, at, .02)
      whistle.gain.setTargetAtTime(0, at + 2.2, .3)
    },
    beep(kind: keyof typeof beepNotes, time = ctx.currentTime) {
      const at = Math.max(time, last), { pitch, seconds } = beepNotes[kind]
      tones.forEach((tone, i) => tone.frequency.setValueAtTime(pitch * (i + 1), at))
      beep.gain.setTargetAtTime(.3, at, .004)
      beep.gain.setTargetAtTime(0, at + seconds, .03)
    },
    quietRoad(time = ctx.currentTime) {
      bed.gain.cancelScheduledValues(time)
      bed.gain.setTargetAtTime(0, time, .045)
    },
    tally(kind: 'count' | 'lock' | 'done', time = ctx.currentTime) {
      // The starting signal is over. Reuse its oscillators for short percussive sweeps.
      const at = Math.max(time, last)
      const [pitch, duration, level] = kind === 'count' ? [1650, .009, .083]
        : kind === 'lock' ? [960, .026, .15] : [2200, .085, .19]
      tones.forEach((tone, index) => {
        const start = pitch * (index + 1)
        tone.frequency.cancelScheduledValues(at)
        tone.frequency.setValueAtTime(start, at)
        tone.frequency.exponentialRampToValueAtTime(start * .46, at + duration)
      })
      beep.gain.cancelScheduledValues(at)
      beep.gain.setTargetAtTime(level, at, .001)
      beep.gain.setTargetAtTime(0, at + duration * .36, duration * .35)
    },
    // A loose part touching the road.
    tick(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      tick.gain.setTargetAtTime(.2 * level, at, .001)
      tick.gain.setTargetAtTime(0, at + .002, .02)
    },
    pop(strength: number, time?: number) { bang(popLevels(strength), time) },
    // The voice of slow motion, at a share of the normal speed: everything sinks and goes dark, and snaps back at 1.
    slow(rate: number, time = ctx.currentTime) {
      const at = Math.max(time, last), { cents, open } = slowLevels(rate), quick = rate === 1 ? .025 : .04
      for (const detune of pitches) detune.setTargetAtTime(cents, at, quick)
      veil.frequency.setTargetAtTime(Math.min(ctx.sampleRate / 2, open), at, quick)
    },
    fade() {
      volume.gain.setTargetAtTime(0, ctx.currentTime, .009)
    },
    setVolume(level: number) {
      outputLevel = Math.max(0, Math.min(1, level))
      volume.gain.setTargetAtTime(outputLevel, ctx.currentTime, .015)
    },
    dispose() {
      for (const source of sources) {
        source.stop()
        source.disconnect()
      }
      master.disconnect()
      output.disconnect()
    },
  }
}

export function drivingSound(signal: AbortSignal) {
  let context: AudioContext | undefined
  let voices: ReturnType<typeof createVoices> | undefined
  let suspendTimer = 0
  let playing = false
  let volume = 1, pace = 1

  function dispose() {
    clearTimeout(suspendTimer)
    voices?.dispose()
    voices = undefined
    void context?.close().catch(() => {})
    context = undefined
  }
  signal.addEventListener('abort', dispose, { once: true })

  return {
    play(frame: SoundFrame, trusted = false) {
      if (signal.aborted) return
      clearTimeout(suspendTimer)
      if (!context && trusted) {
        try {
          context = new AudioContext()
          voices = createVoices(context)
          voices.setVolume(volume)
          if (pace !== 1) voices.slow(pace)
        } catch {
          dispose()
          return
        }
      }
      if (!context || !voices) return
      if (context.state !== 'running') void context.resume().catch(() => {})
      if (!playing) {
        playing = true
        voices.start(frame.landingCount, frame.rpm)
        voices.update(frame)
      }
      return context
    },
    update(frame: SoundFrame) {
      if (playing && context?.state === 'running') voices?.update(frame)
    },
    setVolume(level: number) {
      volume = Math.max(0, Math.min(1, level))
      voices?.setVolume(volume)
    },
    slow(rate: number) {
      if (rate === pace) return
      pace = rate
      voices?.slow(rate)
    },
    bang(levels: BangLevels) {
      if (playing && context?.state === 'running') voices?.bang(levels)
    },
    boom(strength: number) {
      if (playing && context?.state === 'running') voices?.boom(strength)
    },
    clang(level: number) {
      if (playing && context?.state === 'running') voices?.clang(level)
    },
    knock(level: number) {
      if (playing && context?.state === 'running') voices?.knock(level)
    },
    thud(level: number) {
      if (playing && context?.state === 'running') voices?.thud(level)
    },
    grate(level: number, seconds?: number) {
      if (playing && context?.state === 'running') voices?.grate(level, seconds)
    },
    screech(level: number) {
      if (playing && context?.state === 'running') voices?.screech(level)
    },
    roll(stone: number, gravel: number, grass: number) {
      if (playing && context?.state === 'running') voices?.roll(stone, gravel, grass)
    },
    brush(level: number) {
      if (playing && context?.state === 'running') voices?.brush(level)
    },
    tube(level: number, pitch?: number) {
      if (playing && context?.state === 'running') voices?.tube(level, pitch)
    },
    iron(level: number) {
      if (playing && context?.state === 'running') voices?.iron(level)
    },
    glass(level: number) {
      if (playing && context?.state === 'running') voices?.glass(level)
    },
    shatter(level: number) {
      if (playing && context?.state === 'running') voices?.shatter(level)
    },
    wood(level: number) {
      if (playing && context?.state === 'running') voices?.wood(level)
    },
    kerb(level: number) {
      if (playing && context?.state === 'running') voices?.kerb(level)
    },
    steam(level: number) {
      if (playing && context?.state === 'running') voices?.steam(level)
    },
    scrape(level: number) {
      if (playing && context?.state === 'running') voices?.scrape(level)
    },
    hold(voice: LastingVoice, level: number) {
      if (playing && context?.state === 'running') voices?.hold(voice, level)
    },
    horn(level: number, pitch?: number) {
      if (playing && context?.state === 'running') voices?.horn(level, pitch)
    },
    fire(level: number) {
      if (playing && context?.state === 'running') voices?.fire(level)
    },
    whistle(level: number) {
      if (playing && context?.state === 'running') voices?.whistle(level)
    },
    tick(level: number) {
      if (playing && context?.state === 'running') voices?.tick(level)
    },
    beep(kind: keyof typeof beepNotes) {
      if (playing && context?.state === 'running') voices?.beep(kind)
    },
    quietRoad() { voices?.quietRoad() },
    tally(kind: 'count' | 'lock' | 'done') {
      if (playing && context?.state === 'running') voices?.tally(kind)
    },
    pop(strength: number) {
      if (playing && context?.state === 'running') voices?.pop(strength)
    },
    pause() {
      if (!playing) return
      playing = false
      voices?.fade()
      suspendTimer = window.setTimeout(() => { void context?.suspend().catch(() => {}) }, 65)
    },
  }
}
