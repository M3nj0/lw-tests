import type { Vector3 } from 'three'

const step = 1 / 120

// Points joined by links, for cloth and hair. World space, presentation only.
export function createVerlet(count: number, links: readonly (readonly [number, number, number])[], options: { drag: number; rounds: number }) {
  const at = new Float32Array(count * 3), before = new Float32Array(count * 3)
  const pins = new Map<number, Vector3>()
  let owed = 0

  function hold() {
    for (const [i, { x, y, z }] of pins) {
      at[3 * i] = x
      at[3 * i + 1] = y
      at[3 * i + 2] = z
    }
  }
  return {
    at, pins,
    // Puts every point somewhere, at rest.
    seat(place: (i: number) => readonly [number, number, number]) {
      for (let i = 0; i < count; i++) at.set(place(i), 3 * i)
      hold()
      before.set(at)
      owed = 0
    },
    advance(seconds: number, wind: (i: number) => readonly [number, number, number], collide: (at: Float32Array, i: number) => void, most = 6) {
      owed = Math.min(owed + seconds, most * step)
      for (; owed >= step; owed -= step) {
        for (let i = 0; i < count; i++) {
          if (pins.has(i)) continue
          const push = wind(i)
          for (let axis = 0; axis < 3; axis++) {
            const j = 3 * i + axis, now = at[j]
            at[j] += (now - before[j]) * options.drag + (push[axis] - (axis === 1 ? 9.8 : 0)) * step * step
            before[j] = now
          }
        }
        for (let round = 0; round < options.rounds; round++) {
          hold()
          for (const [a, b, length] of links) {
            const i = 3 * a, j = 3 * b
            const dx = at[j] - at[i], dy = at[j + 1] - at[i + 1], dz = at[j + 2] - at[i + 2]
            const pull = (1 - length / Math.max(1e-6, Math.hypot(dx, dy, dz))) / 2
            at[i] += dx * pull; at[i + 1] += dy * pull; at[i + 2] += dz * pull
            at[j] -= dx * pull; at[j + 1] -= dy * pull; at[j + 2] -= dz * pull
          }
          for (let i = 0; i < count; i++) if (!pins.has(i)) collide(at, i)
        }
        hold()
      }
    },
  }
}
