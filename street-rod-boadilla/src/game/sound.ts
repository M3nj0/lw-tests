import type { Drive } from './course.ts'
import { dyingFraction } from './failure.ts'

type Motor = Pick<Drive, 'rpm' | 'throttle' | 'limiterCut' | 'engineFailed' | 'skid' | 'airborne' | 'shudder'>
  & Partial<Pick<Drive, 'cylinders' | 'seized' | 'speed' | 'failures' | 'failureSeed' | 'failureAge'>>
type SoundFrame = Motor & Pick<Drive, 'speed' | 'landingCount' | 'landingSpeed'>

// One beat in four goes missing on three cylinders, and two in four on two.
export function misfireLevels(cylinders = 4) {
  return cylinders === 3 ? { depth: .45, divisor: 120, level: .85 }
    : cylinders === 2 ? { depth: .7, divisor: 60, level: .7 }
    : { depth: 0, divisor: 120, level: 1 }
}

export function audioLevels(frame: Motor) {
  const { engineFailed, failures = 0, failureSeed = 0, failureAge = 0 } = frame
  return {
    // Two firings per revolution in a four-stroke inline four.
    frequency: frame.rpm / 30,
    engine: frame.engineFailed || frame.limiterCut ? 0 : (.125 + .15 * frame.throttle) * (1 + .55 * (frame.shudder ?? 0))
      * misfireLevels(frame.cylinders).level,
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

// All sources run continuously. This also lets an OfflineAudioContext render the
// exact same graph as the client, including fast changes between video frames.
export function createVoices(ctx: BaseAudioContext) {
  function gain(output: AudioNode) {
    const node = ctx.createGain()
    node.gain.value = 0
    node.connect(output)
    return node
  }

  function filter(type: BiquadFilterType, frequency: number, output: AudioNode) {
    const node = ctx.createBiquadFilter()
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
  master.connect(output)
  const volume = gain(master)
  const motor = gain(volume), mechanical = gain(volume), intake = gain(volume)
  const scrub = gain(volume), squeal = gain(volume), impact = gain(volume)
  const crack = gain(volume), thump = gain(volume), grind = gain(volume)
  const clang = gain(volume), hot = gain(volume), tick = gain(volume), whistle = gain(volume)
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
  // Three partials that do not line up ring like sheet metal.
  const sheet = [410, 1132, 2214].map(frequency => {
    const partial = ctx.createOscillator()
    partial.type = 'triangle'
    partial.frequency.value = frequency
    partial.connect(clang)
    return partial
  })
  const sources = [pulse, rumble, skip, noise, ...sheet]
  for (const source of sources) source.start()
  const parameters = [pulse.frequency, rumble.frequency, lower.frequency, upper.frequency, exhaust.frequency, hiss.frequency,
    motor.gain, mechanical.gain, intake.gain, scrub.gain, squeal.gain, impact.gain, crack.gain, thump.gain, grind.gain,
    clang.gain, hot.gain, tick.gain, whistle.gain, spout.frequency,
    skip.frequency, missDepth.gain]
  let landings = 0, last = 0

  function bang(levels: BangLevels, time = ctx.currentTime) {
    const { decay, hold = 0 } = levels
    const at = Math.max(time, last)
    crack.gain.setTargetAtTime(levels.crack, at, .001)
    crack.gain.setTargetAtTime(0, at + .004 + hold, decay)
    thump.gain.setTargetAtTime(levels.thump, at, .002)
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
      for (const node of [motor, mechanical, intake, scrub, squeal, impact, crack, thump, grind, clang, hot, tick, whistle]) node.gain.setValueAtTime(0, last)
      volume.gain.setTargetAtTime(1, last, .018)
    },
    update(frame: SoundFrame, time = ctx.currentTime) {
      // Separate ticks pumped in the same audio quantum while bounding latency
      // after a long frame. No stale events survive a pause.
      const at = last = Math.min(time + .055, Math.max(time, last + .003))
      const { frequency, engine, skid, miss: missing, grind: scraping } = audioLevels(frame)
      pulse.frequency.setTargetAtTime(frequency, at, .012)
      rumble.frequency.setTargetAtTime(frequency / 2, at, .018)
      skip.frequency.setTargetAtTime(frame.rpm / misfireLevels(frame.cylinders).divisor, at, .012)
      missDepth.gain.setTargetAtTime(missing, at, .05)
      exhaust.frequency.setTargetAtTime(190 + frequency * 1.6 + frame.throttle * 2100, at, .02)
      motor.gain.setTargetAtTime(engine, at, engine ? .012 : .005)
      intake.gain.setTargetAtTime(engine * frame.throttle * .26, at, .012)
      mechanical.gain.setTargetAtTime(frame.engineFailed ? 0 : .035, at, frame.engineFailed ? .065 : .015)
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
    // A steel panel hitting its stops.
    clang(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      clang.gain.setTargetAtTime(.25 * level, at, .001)
      clang.gain.setTargetAtTime(0, at + .005, .18)
    },
    steam(level: number, time = ctx.currentTime) {
      hot.gain.setTargetAtTime(.1 * level, Math.max(time, last), .1)
    },
    // Steam forced through a crack. The pitch falls as the pressure drops.
    whistle(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      spout.frequency.setValueAtTime(2600, at)
      spout.frequency.exponentialRampToValueAtTime(1400, at + 2.5)
      whistle.gain.setTargetAtTime(.12 * level, at, .02)
      whistle.gain.setTargetAtTime(0, at + 2.2, .3)
    },
    // A loose part touching the road.
    tick(level: number, time = ctx.currentTime) {
      const at = Math.max(time, last)
      tick.gain.setTargetAtTime(.2 * level, at, .001)
      tick.gain.setTargetAtTime(0, at + .002, .02)
    },
    pop(strength: number, time?: number) { bang(popLevels(strength), time) },
    fade() {
      volume.gain.setTargetAtTime(0, ctx.currentTime, .009)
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
    bang(levels: BangLevels) {
      if (playing && context?.state === 'running') voices?.bang(levels)
    },
    clang(level: number) {
      if (playing && context?.state === 'running') voices?.clang(level)
    },
    steam(level: number) {
      if (playing && context?.state === 'running') voices?.steam(level)
    },
    whistle(level: number) {
      if (playing && context?.state === 'running') voices?.whistle(level)
    },
    tick(level: number) {
      if (playing && context?.state === 'running') voices?.tick(level)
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
