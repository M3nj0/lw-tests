// The arithmetic of mulberry32, shared by the generators of the simulation. Each has its own state and its own id.
export function scramble(t: number) {
  t = Math.imul(t ^ t >>> 15, t | 1)
  t ^= t + Math.imul(t ^ t >>> 7, t | 61)
  return ((t ^ t >>> 14) >>> 0) / 4294967296
}

// A fixed value in 0..1 for one detail of one event.
export function detail(seed: number, index: number, slot: number) {
  return scramble((seed + Math.imul(index + 1, 0x9E3779B9) + Math.imul(slot + 1, 0x85EBCA6B)) >>> 0)
}
