import type { Point } from './loft.ts'

// Turns in degrees, applied in the order Z, X, Y. All joints are straight in the bind pose, with the arms hanging.
// +X bends the trunk and head forward, and swings a hanging arm or leg backward. A knee bends with +X, an elbow with -X.
// +Z lifts the left arm sideways, -Z the right one. +Y turns to the character's left.
// Distances are in the metres the character is drawn in, so they grow with its height.
export type Pose = {
  turns: Record<string, Point>
  lift?: number                    // above the ground
  sway?: Point                     // moves the pelvis: to the character's left, up and forward. The feet stay where they are
  steps?: Record<string, Point>    // moves an ankle from where the legs of the pose put it, by the name of its foot joint
  feet?: Record<string, Footing>   // by the name of the foot joint. Whoever walks or turns the character sets it last
}

// Where one foot stands, as a move of the whole stance of the pose: `at` shifts it, `yaw` turns it in degrees about the
// character's vertical axis and `lift` raises it. `at[1]` is the height of the ground under that foot. A foot keeps its
// place on the ground while the body travels or turns when this cancels the body's own move.
export type Footing = { at: Point; yaw: number; lift?: number }

export function blend(a: Pose, b: Pose, k: number): Pose {
  const turns: Record<string, Point> = {}
  const mix = (from: number, to: number) => from + (to - from) * k
  for (const joint of new Set([...Object.keys(a.turns), ...Object.keys(b.turns)])) {
    const from = a.turns[joint] ?? [0, 0, 0], to = b.turns[joint] ?? [0, 0, 0]
    turns[joint] = [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2])]
  }
  const point = (from: Point = [0, 0, 0], to: Point = [0, 0, 0]): Point => [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2])]
  const steps: Record<string, Point> = {}
  for (const foot of new Set([...Object.keys(a.steps ?? {}), ...Object.keys(b.steps ?? {})])) steps[foot] = point(a.steps?.[foot], b.steps?.[foot])
  return { turns, lift: mix(a.lift ?? 0, b.lift ?? 0), sway: point(a.sway, b.sway), steps }
}

// The move of an ankle that lifts the heel by `degrees` and leaves the toes where they are. Add the same turn about X to the foot.
export function tiptoe(degrees: number, ankleHeight: number, toeAhead: number): Point {
  const a = degrees * Math.PI / 180
  return [0, ankleHeight * (Math.cos(a) - 1) + toeAhead * Math.sin(a), toeAhead * (1 - Math.cos(a)) + ankleHeight * Math.sin(a)]
}

// Adds turns on top of a pose, and a move of the pelvis and of the ankles if given.
export function add(pose: Pose, turns: Record<string, Point>, sway?: Point, steps?: Record<string, Point>): Pose {
  const sum = { ...pose.turns }
  for (const [joint, [x, y, z]] of Object.entries(turns)) {
    const [a, b, c] = sum[joint] ?? [0, 0, 0]
    sum[joint] = [a + x, b + y, c + z]
  }
  const plus = (p: Point = [0, 0, 0], q: Point = [0, 0, 0]): Point => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
  const moved = { ...pose.steps }
  for (const [foot, step] of Object.entries(steps ?? {})) moved[foot] = plus(moved[foot], step)
  return { ...pose, turns: sum, sway: plus(pose.sway, sway), steps: moved }
}
