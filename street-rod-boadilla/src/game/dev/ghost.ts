// A second car that the trained driver races against the player: seen through, and touching nothing. It has a simulation of its own, on the
// ticks of the player, and sets off with the signal. Nobody observes it, so it leaves no mark, no debris and no sound.
// Development only, like the driver. The client loads it behind import.meta.env.DEV.
import * as THREE from 'three'
import { tickSeconds } from '../clock.ts'
import type { Obstacles } from '../collision.ts'
import { coastOut, createDrive, requestShift, stepDrive, type Course, type Drive, type DriveInput } from '../course.ts'
import type { TerrainMap } from '../surfaces.ts'
import { capturePose, createDrivingCar } from '../vehicle.ts'
import type { createAiDriver } from './ai-driver.ts'

type World = { course: Course; ground: (x: number, z: number) => number; obstacles: Obstacles; terrain: TerrainMap }
const nobody: DriveInput = { throttle: false, brake: false, steer: 0 }
const opacity = .45, glow = new THREE.Color(.42, .8, 1) // pale enough to follow from afar on dark asphalt
const hidden = .6, clear = 3              // metres between the two cars where it is gone, and where it is all there

// What a drive knocks over it notes in its own state. Of the obstacles it only reads, and here it could not do anything else.
function readOnly(obstacles: Obstacles): Obstacles {
  const refuse = () => { throw new Error('The ghost must not change the obstacles.') }
  return { near: obstacles.near, get: obstacles.get, get size() { return obstacles.size }, add: refuse, remove: refuse, run: refuse }
}

// The car, drawn in two passes: first only its depth and then its colour, so that one does not see its inside through its doors.
function createBody(ground: World['ground'], scene: THREE.Object3D) {
  const car = createDrivingCar(ground, ground), meshes: THREE.Mesh[] = [], materials = new Map<THREE.Material, THREE.Material>()
  car.restore()
  car.group.traverse(object => { if (object instanceof THREE.Mesh) meshes.push(object) })
  const passes: { mesh: THREE.Mesh; depth: THREE.Mesh }[] = []
  for (const mesh of meshes) {
    mesh.castShadow = false
    const material = mesh.material as THREE.Material
    // The soft shadow on the road is the only part without lighting. A ghost has none.
    if (material instanceof THREE.MeshBasicMaterial) {
      mesh.layers.disableAll()
      continue
    }
    let first = materials.get(material)
    if (!first) {
      first = material.clone()
      // `clone` leaves out what moves the pieces of the bodywork.
      first.onBeforeCompile = material.onBeforeCompile
      first.customProgramCacheKey = material.customProgramCacheKey
      Object.assign(first, { transparent: true, colorWrite: false })
      Object.assign(material, { transparent: true, depthWrite: false })
      if (material instanceof THREE.MeshStandardMaterial) material.emissive.copy(glow)
      materials.set(material, first)
    }
    const depth = new THREE.Mesh(mesh.geometry, first)
    depth.renderOrder = 20
    mesh.renderOrder = 21
    mesh.add(depth)
    passes.push({ mesh, depth })
  }
  scene.add(car.group)
  return {
    car,
    show(share: number) {
      car.group.visible = share > .01
      for (const material of materials.keys()) material.opacity = opacity * share
      // A wheel can change its shape.
      for (const { mesh, depth } of passes) depth.geometry = mesh.geometry
    },
  }
}

export function createGhost({ course, ground, obstacles, terrain }: World, ai: ReturnType<typeof createAiDriver>, scene: THREE.Object3D) {
  const around = readOnly(obstacles)
  let on = false, player: Drive | undefined, drive: Drive | undefined, pose: ReturnType<typeof capturePose>, body: ReturnType<typeof createBody> | undefined
  ai.enable(true)

  const signalled = (time: number, signalAt = 0) => time >= signalAt - 1e-6

  // Each drive of the player gets a new one. A drive that has already had its signal goes on without.
  function join(of: Drive) {
    if (of === player) return
    player = of
    drive = undefined
    if (of.activeTime > 0 && signalled(of.activeTime, of.signalAt)) return
    drive = createDrive(course, ground, 1, around, terrain)
    drive.signalAt = 0 // it does nothing before the signal, so its own clock starts there
    pose = capturePose(drive)
  }

  return {
    get drive() { return drive },
    enable(wanted: boolean) {
      on = wanted
      player = drive = undefined
      if (!on) body?.show(0)
    },
    pick: ai.pick,
    // After each tick of the player, and after the finish of the player for as long as the game goes on.
    tick(of: Drive) {
      if (!on) return
      join(of)
      // The tick that ends with the third beep is still one of waiting.
      if (!drive || of.finishedAt === undefined && !signalled(of.activeTime - tickSeconds, of.signalAt)) return
      pose = capturePose(drive)
      if (drive.finishedAt !== undefined) {
        coastOut(drive, tickSeconds)
        return
      }
      const [input, gear] = ai.frame(drive, nobody)
      if (gear !== undefined) requestShift(drive, gear)
      stepDrive(course, drive, input, tickSeconds)
    },
    // Where the car of the player is on the screen, or nothing while there is none.
    render(of: Drive, fraction: number, beside?: THREE.Vector3) {
      if (on && beside) join(of)
      if (!on || !beside || !drive) {
        body?.show(0)
        return
      }
      body ??= createBody(ground, scene)
      body.car.render(pose, drive, fraction)
      // Both cars start on the same spot, where one would flicker inside the other.
      body.show(THREE.MathUtils.smoothstep(body.car.group.position.distanceTo(beside), hidden, clear))
    },
    dispose() { body?.car.dispose() },
  }
}
