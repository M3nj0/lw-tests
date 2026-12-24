import type { Point } from './loft.ts'

// Turns in degrees, applied in the order Z, X, Y. All joints are straight in the bind pose, with the arms hanging.
// +X bends the trunk and head forward, and swings a hanging arm or leg backward. A knee bends with +X, an elbow with -X.
// +Z lifts the left arm sideways, -Z the right one. +Y turns to the character's left.
export type Pose = {
  turns: Record<string, Point>
  lift?: number   // metres above the ground
}

export function blend(a: Pose, b: Pose, k: number): Pose {
  const turns: Record<string, Point> = {}
  const mix = (from: number, to: number) => from + (to - from) * k
  for (const joint of new Set([...Object.keys(a.turns), ...Object.keys(b.turns)])) {
    const from = a.turns[joint] ?? [0, 0, 0], to = b.turns[joint] ?? [0, 0, 0]
    turns[joint] = [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2])]
  }
  return { turns, lift: mix(a.lift ?? 0, b.lift ?? 0) }
}

// Adds turns on top of a pose.
export function add(pose: Pose, turns: Record<string, Point>): Pose {
  const sum = { ...pose.turns }
  for (const [joint, [x, y, z]] of Object.entries(turns)) {
    const [a, b, c] = sum[joint] ?? [0, 0, 0]
    sum[joint] = [a + x, b + y, c + z]
  }
  return { ...pose, turns: sum }
}
