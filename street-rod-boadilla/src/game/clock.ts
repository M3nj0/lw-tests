import type { DriveInput, Gear } from './course.ts'

export const tickSeconds = 1 / 120
const stepMs = tickSeconds * 1000
const neutral: DriveInput = { throttle: false, brake: false, steer: 0 }

// Timer, render and input callbacks all use performance.now() in milliseconds.
// The cursor marks the start of the first tick we have not integrated yet.
export function drivingClock() {
  const queue: { time: number; command: DriveInput | Gear }[] = []
  let input = neutral
  let cursor = 0, debt = 0
  // Real milliseconds that a tick takes. In slow motion it takes longer, and nothing else changes.
  let step = stepMs

  function start(now: number, held: DriveInput = neutral) {
    cursor = now
    debt = 0
    input = held
    queue.length = 0
  }

  return {
    start,
    queue(time: number, command: DriveInput | Gear) {
      queue.push({ time, command })
    },
    get behind() { return debt >= step },
    get fraction() { return Math.min(1, debt / step) },
    // From now on the game runs at this share of its speed. The part of a tick that has already passed stays the same.
    setRate(now: number, rate: number) {
      const next = stepMs / rate
      if (next === step) return
      cursor = now - (now - cursor) * next / step
      step = next
    },
    pump(now: number, tick: (input: DriveInput, gear?: Gear) => void) {
      // Round off sub-microsecond drift after summing thousands of fractional ticks.
      debt = Math.max(0, now - cursor) + .00001
      if (debt > 500 + .00002) {
        start(now)
        return 'paused'
      }
      const deadline = performance.now() + 3
      for (let i = 0; i < 12 && debt >= step; i++) {
        let gear: Gear | undefined
        while (queue.length && queue[0].time <= cursor + .00001) {
          const { command } = queue.shift()!
          if (typeof command === 'number') gear = command
          else input = command
        }
        tick(input, gear)
        cursor += step
        debt -= step
        if (performance.now() >= deadline) break
      }
    },
  }
}
