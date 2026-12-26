// One drive from the staged car to its end, stepped by whoever drives it. It does to the simulation what `client.tick` does, and shows nothing.
import type { CarModel } from '../car-physics.ts'
import { tickSeconds } from '../clock.ts'
import { createDrive, requestShift, stepDrive, type DriveInput, type Gear } from '../course.ts'
import type { World } from './world.ts'

// The v1 frame of docs/architecture/drive-replays.md.
export type Frame = Required<DriveInput> & { shift?: Gear }
export type SessionWorld = Pick<World, 'course' | 'ground' | 'obstacles' | 'terrain'>

export const idleFrame: Readonly<Frame> = Object.freeze({ steer: 0, throttle: false, brake: false, handbrake: false, clutch: false })

export function createSession({ course, ground, obstacles, terrain }: SessionWorld, seed: number, model: CarModel = 'hatch') {
  const drive = createDrive(course, ground, seed, obstacles, terrain, model)
  let ticks = 0
  return {
    drive, seed,
    get ticks() { return ticks },
    // Returns the metres travelled.
    step(frame: Frame) {
      if (drive.finishedAt !== undefined) return 0
      ticks++
      if (frame.shift !== undefined) requestShift(drive, frame.shift)
      return stepDrive(course, drive, frame, tickSeconds)
    },
  }
}
export type Session = ReturnType<typeof createSession>
