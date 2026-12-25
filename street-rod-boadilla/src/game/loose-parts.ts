// Shows the parts of the car that come loose and fall off. A loose part hangs by one end, flaps and drags. One that is gone lies on the road.
// Presentation only: which part is in which state comes from the simulation.
import * as THREE from 'three'
import type { Piece } from '../car-parts.ts'
import { boomerang, comboAt } from './crash-combos.ts'
import { touchAt } from './crash-touches.ts'
import type { LineOfSight } from './collision.ts'
import type { Drive } from './course.ts'
import { parts, type PartId, type PartState } from './damage.ts'
import type { Particles } from './particles.ts'
import { createProps, type Flight } from './props.ts'

// The parts that are meshes of their own. The rest are pieces of the shell.
export type Panel = 'bonnet' | 'rearBumper' | 'exhausts'

export type PartedCar = {
  group: THREE.Object3D
  skin: { poses: THREE.Matrix4[] }
  pieceOf(name: Piece): number
  // A copy of a piece as it is now, dents and scratches included, in the space of the car.
  copyPiece(name: Piece | Panel): THREE.Mesh
  // Move a panel from its place, put it back, or take it off the car.
  hang(panel: Panel, pose: THREE.Matrix4 | undefined): void
  hide(panel: Panel, hidden: boolean): void
}

type Point = readonly [number, number, number]
type Swing = { a: number; b: number; aRate: number; bRate: number }
type Wind = { speed: number; push: number; lateral: number; shake: number; open: number } // m/s, m/s² along the car, m/s² to the right, 0 to 1, and 1 for what drops open on a wreck
type Row = {
  pieces?: readonly Piece[]
  panel?: Panel
  pivot(side: number): Point
  // Where the loose part tends to, in radians, and how stiff and how quiet it is.
  rest(wind: Wind, side: number): readonly [a: number, b: number]
  stiff: number; damp: number; loose: number
  range: readonly [number, number]
  turn(swing: Swing, side: number, out: THREE.Euler): THREE.Euler
  drags?(side: number): Point             // what touches the road
  carrier?: PartId                        // what it is screwed to
  throw: { up: number; out: number; radius: number; flat: Flight['flat'] }
}

const mirror = (s: -1 | 1): Row => ({
  pieces: [s < 0 ? 'mirrorLeft' : 'mirrorRight'], carrier: s < 0 ? 'doorLeft' : 'doorRight',
  pivot: () => [s * .87, .97, -.74], rest: ({ push }) => [1.5, -.04 * push], stiff: 90, damp: 2, loose: 1, range: [.9, 2],
  turn: ({ a, b }, _, out) => out.set(b, 0, -s * a), throw: { up: 2.5, out: 2.5 * s, radius: .1, flat: { axis: [0, 1, 0], half: .06 } },
})
const door = (s: -1 | 1): Row => ({
  pieces: s < 0 ? ['doorLeft', 'frameLeft', 'leftFront'] : ['doorRight', 'frameRight', 'rightFront'],
  // The wind shuts it, and a corner throws it open.
  pivot: () => [s * .85, .63, -.7], rest: ({ speed, push, lateral, open }) => [Math.max(0, .5 + .55 * open - .012 * speed - .05 * push - s * .08 * lateral), 0],
  stiff: 22, damp: 1.4, loose: 1, range: [0, 1.25], turn: ({ a }, _, out) => out.set(.03, s * a, -s * .04),
  throw: { up: 2.2, out: 3.5 * s, radius: .3, flat: { axis: [1, 0, 0], half: .05 } },
})

const rows: Record<PartId, Row> = {
  frontBumper: {
    pieces: ['frontBumper', 'spotLeft', 'spotRight'], pivot: s => [-s * .75, .46, -1.9], rest: () => [.15, .14], stiff: 160, damp: 5, loose: .5, range: [.05, .165],
    turn: ({ a, b }, s, out) => out.set(.12, s * b, -s * a), drags: s => [s * .85, .27, -1.95], throw: { up: 2, out: 3.6, radius: .2, flat: { axis: [0, 1, 0], half: .16 } },
  },
  rearBumper: {
    panel: 'rearBumper', pivot: s => [-s * .75, .46, 1.9], rest: ({ speed }) => [.155, .3 + .006 * speed], stiff: 160, damp: 5, loose: .5, range: [.05, .165],
    turn: ({ a, b }, s, out) => out.set(-.12, -s * b, -s * a), drags: s => [s * .85, .27, 1.95], throw: { up: 2.4, out: 1.6, radius: .2, flat: { axis: [0, 1, 0], half: .16 } },
  },
  bonnet: {
    // Its catch has gone, and the wind gets under it.
    panel: 'bonnet', pivot: () => [0, .905, -1.13], rest: ({ speed, push }) => [Math.min(.75, .07 + .02 * speed - .01 * push), .05], stiff: 60, damp: 2, loose: 1.6, range: [0, 1.15],
    turn: ({ a, b }, s, out) => out.set(a, 0, s * b), throw: { up: 7.5, out: .8, radius: .35, flat: { axis: [0, 1, 0], half: .03 } },
  },
  tailgate: {
    pieces: ['tailgate', 'rearWindow'], pivot: () => [0, 1.43, 1.3], rest: ({ speed, push, open }) => [.12 + .85 * open + .012 * speed + .04 * push, .03], stiff: 45, damp: 1.6, loose: 1.3, range: [0, 1.2],
    turn: ({ a, b }, s, out) => out.set(-a, 0, s * b), throw: { up: 4.5, out: .8, radius: .3, flat: { axis: [0, .685, .728], half: .04 } },
  },
  spoiler: {
    pieces: ['spoiler'], carrier: 'tailgate', pivot: s => [-s * .55, .95, 1.83], rest: ({ speed }) => [.3, .25 + .01 * speed], stiff: 120, damp: 3, loose: .8, range: [.1, .42],
    turn: ({ a, b }, s, out) => out.set(0, -s * b, -s * a), throw: { up: 4, out: 1.5, radius: .2, flat: { axis: [0, 1, 0], half: .18 } },
  },
  doorLeft: door(-1),
  doorRight: door(1),
  mirrorLeft: mirror(-1),
  mirrorRight: mirror(1),
  grille: {
    pieces: ['grille'], pivot: s => [-s * .33, .8, -1.98], rest: () => [.55, -.12], stiff: 90, damp: 2.5, loose: 1, range: [.3, .9],
    turn: ({ a, b }, s, out) => out.set(b, 0, -s * a), throw: { up: 3, out: 2.4, radius: .12, flat: { axis: [0, 0, 1], half: .04 } },
  },
  plate: {
    pieces: ['plate'], pivot: s => [-s * .19, .745, 1.99], rest: ({ lateral }) => [1.35 + .03 * lateral, 0], stiff: 50, damp: 1.2, loose: 1.6, range: [.5, 2.2],
    turn: ({ a }, s, out) => out.set(-.1, 0, -s * a), throw: { up: 2.5, out: 1.5, radius: .1, flat: { axis: [0, 0, 1], half: .015 } },
  },
  exhaust: {
    panel: 'exhausts', pivot: () => [0, .205, 1.72], rest: () => [.42, .05], stiff: 120, damp: 4, loose: .6, range: [.2, .45],
    turn: ({ a, b }, s, out) => out.set(a, -s * b, 0), drags: s => [s * .42, .16, 2.12], throw: { up: 1.6, out: 1, radius: .12, flat: { axis: [0, 1, 0], half: .07 } },
  },
}

export type PartSound = {
  clang(level: number): void
  knock(level: number): void
  tube(level: number): void
  tick(level: number): void
  hold(voice: 'rasp', level: number): void
}

export function createLooseParts({ car, scene, ground, particles, sound, sight, random = Math.random }: {
  car: PartedCar
  scene: THREE.Object3D
  ground(x: number, z: number): number
  particles: Pick<Particles, 'emit'>
  sound: PartSound
  sight?: LineOfSight                     // what a thrown part cannot pass
  random?: () => number
}) {
  const props = createProps(ground, parts.length, sight)
  const thrown: THREE.Mesh[] = []
  const shown = Object.fromEntries(parts.map(id => [id, 'fixed'])) as Record<PartId, PartState>
  const swings = Object.fromEntries(parts.map(id => [id, { a: 0, b: 0, aRate: 0, bRate: 0 }])) as Record<PartId, Swing>
  const poses = Object.fromEntries(parts.map(id => [id, new THREE.Matrix4()])) as Record<PartId, THREE.Matrix4>
  const wind: Wind = { speed: 0, push: 0, lateral: 0, shake: 0, open: 0 }
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), step = new THREE.Matrix4(), spot = new THREE.Vector3(), way = new THREE.Vector3()
  const spread = (reach: number) => (random() * 2 - 1) * reach
  let hanging = 0, dragging = false, sparks = 0, before = 0
  // The part that comes back down on the roof, and where and how it left.
  const flyer = { mesh: undefined as THREE.Mesh | undefined, from: new THREE.Vector3(), turn: new THREE.Quaternion(), middle: new THREE.Vector3(), down: false }
  // The number plate that comes down like a leaf: where it is, its own drift, and the seconds since it left.
  const leaf = { mesh: undefined as THREE.Mesh | undefined, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, age: 0, way: 0 }
  const plateAt = new THREE.Vector3()
  const lies = new THREE.Vector3(.12, 1.56, .5), tumble = new THREE.Quaternion(), flat = new THREE.Quaternion()
  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)

  function place(id: PartId) {
    const { pieces, panel } = rows[id], pose = shown[id] === 'gone' ? nowhere : poses[id]
    if (pieces) for (const name of pieces) car.skin.poses[car.pieceOf(name)].copy(pose)
    else if (panel && shown[id] !== 'gone') car.hang(panel, shown[id] === 'loose' ? pose : undefined)
  }

  function leave(drive: Drive, id: PartId, side: number) {
    const { pieces, panel, throw: { up, out, radius, flat } } = rows[id]
    // The parts that fall off a wreck at rest drop beside it, and an explosion throws them.
    const fling = drive.wreck?.fling ?? 1
    const mesh = car.copyPiece(panel ?? pieces![0])
    // A door takes the frame of its window along.
    const frame = pieces?.find(name => name === 'frameLeft' || name === 'frameRight')
    if (frame) mesh.add(car.copyPiece(frame))
    thrown.push(mesh)
    // A panel hangs from the car already, and a piece takes the pose that it had.
    if (panel) car.hide(panel, true)
    else mesh.matrix.multiplyMatrices(car.group.matrixWorld, poses[id]).decompose(mesh.position, mesh.quaternion, mesh.scale)
    scene.add(mesh)
    sound.clang(.9)
    sound.tube(.6)
    if (drive.crashCombos?.flyer === id && !flyer.mesh) {
      Object.assign(flyer, { mesh, down: false })
      mesh.geometry.computeBoundingBox()
      mesh.geometry.boundingBox!.getCenter(flyer.middle)
      flyer.from.copy(flyer.middle).applyQuaternion(mesh.quaternion).add(mesh.position)
      flyer.turn.copy(mesh.quaternion)
      return
    }
    if (id === 'plate' && drive.crashTouches?.ages[touchAt.plate] < .05) {
      Object.assign(leaf, { mesh, vx: .5 * drive.vx, vz: .5 * drive.vz, vy: 8.6, age: 0, way: random() * 6 })
      // It turns about its own middle from now on.
      mesh.geometry.computeBoundingBox()
      mesh.geometry.boundingBox!.getCenter(plateAt)
      spot.copy(plateAt).applyQuaternion(mesh.quaternion).add(mesh.position)
      Object.assign(leaf, { x: spot.x, y: spot.y, z: spot.z })
      return
    }
    const aside = pieces && id.match(/^(door|mirror)/) ? out : out * side
    way.set(aside + spread(.6), 0, 0).transformDirection(car.group.matrixWorld).multiplyScalar(fling * (Math.abs(aside) + .3))
    const keep = .82 + .08 * random()
    props.launch(mesh, scene, {
      vx: keep * drive.vx + way.x + spread(.6), vy: Math.max(0, drive.verticalSpeed) + fling * up * (.8 + .4 * random()), vz: keep * drive.vz + way.z + spread(.6),
      spin: [fling * (spread(3) + 3 * Math.sign(spread(1))), fling * spread(4), fling * spread(4)], radius, flat,
    })
  }

  function swing(id: PartId, side: number, seconds: number) {
    const { rest, stiff, damp, loose, range: [low, high] } = rows[id], state = swings[id], [a, b] = rest(wind, side)
    for (let left = Math.min(seconds, .1); left > 0; left -= .01) {
      const dt = Math.min(.01, left)
      state.aRate += (stiff * (a - state.a) - damp * state.aRate + loose * wind.shake * spread(90)) * dt
      state.bRate += (stiff * (b - state.b) - damp * state.bRate + loose * wind.shake * spread(25)) * dt
      state.a += state.aRate * dt
      state.b += state.bRate * dt
      if (state.a >= low && state.a <= high) continue
      // It strikes the car or the road and comes back.
      state.a = state.a < low ? low : high
      if (Math.abs(state.aRate) > 2.5 && random() < .2) sound.knock(Math.min(.5, .07 * Math.abs(state.aRate)))
      state.aRate *= -.45
    }
    state.b = Math.max(b - .25, Math.min(b + .25, state.b))
  }

  function pose(id: PartId, side: number) {
    const { pivot, turn, carrier } = rows[id], [x, y, z] = pivot(side)
    const out = poses[id].makeTranslation(x, y, z)
    if (shown[id] === 'loose') out.multiply(step.makeRotationFromEuler(turn(swings[id], side, euler)))
    out.multiply(step.makeTranslation(-x, -y, -z))
    if (carrier && shown[carrier] === 'loose') out.premultiply(poses[carrier])
  }

  function drag(drive: Drive, id: PartId, side: number, seconds: number) {
    const { drags } = rows[id]
    if (!drags || drive.speed < 2 || drive.airborne || drive.flight.flying) return
    dragging = true
    way.set(...drags(side)).applyMatrix4(poses[id])
    way.y = Math.max(.02, way.y)
    const { x, y, z } = spot.copy(way).applyMatrix4(car.group.matrixWorld)
    sparks += seconds * Math.min(140, 7 * drive.speed)
    for (; sparks >= 1; sparks--) {
      const hot = random()
      particles.emit({
        x: x + spread(.06), y: y + .02, z: z + spread(.06), vx: (.35 + .4 * random()) * drive.vx + spread(1.3), vy: .6 + 2.2 * random() ** 2, vz: (.35 + .4 * random()) * drive.vz + spread(1.3),
        shape: 1, glow: 1, r: 1, g: .5 + .4 * hot, b: .12 + .3 * hot, alpha: 1, size: .035, grow: .012, life: .2 + .5 * random(), lift: -8, drag: .6,
      })
    }
    if (random() < seconds * 3) sound.tick(.6)
  }

  // Up over the car, end over end, and down on its roof, where it stays.
  function bringBack(drive: Drive) {
    const { mesh, from, turn, middle } = flyer
    if (!mesh || flyer.down) return
    const share = Math.min(1, drive.crashCombos.ages[comboAt.boomerang] / boomerang)
    flat.copy(car.group.getWorldQuaternion(tumble)).multiply(tumble.setFromEuler(euler.set(.07, .5, .05)))
    spot.copy(lies).applyMatrix4(car.group.matrixWorld)
    way.copy(from).lerp(spot, share)
    way.y += 17.2 * boomerang * boomerang / 4 * .72 * share * (1 - share)
    // Two turns on the way, the last bit of which lays it flat.
    const left = 1 - share
    mesh.quaternion.copy(turn).slerp(flat, share).multiply(tumble.setFromEuler(euler.set(-4 * Math.PI * left, 2.2 * Math.sin(Math.PI * share), 0)))
    mesh.position.copy(way).sub(spot.copy(middle).applyQuaternion(mesh.quaternion))
    if (share < 1) return
    flyer.down = true
    car.group.attach(mesh)
    sound.clang(1)
    sound.tube(1)
    sound.knock(1)
    for (let i = 0; i < 26; i++) particles.emit({ x: way.x + spread(.5), y: way.y, z: way.z + spread(.5), vx: spread(3.5), vy: 1.5 + 2.5 * random(), vz: spread(3.5), shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: .9, size: .05, grow: .01, life: .4 + .4 * random(), lift: -9 })
  }

  // Up edge over edge, and then from side to side all the way down.
  function flutter(seconds: number) {
    const { mesh } = leaf
    if (!mesh) return
    const dt = Math.min(seconds, .1), floor = ground(leaf.x, leaf.z) + .03
    leaf.age += dt
    const falls = leaf.vy < 0, sway = 3.4 * leaf.age, slow = Math.exp(-1.1 * dt)
    leaf.vx *= slow
    leaf.vz *= slow
    leaf.vy = Math.max(falls ? -1.25 + .7 * Math.cos(2 * sway) : -99, leaf.vy - 9.81 * dt)
    const side = falls ? 1.5 * Math.cos(sway) : 0
    leaf.x += (leaf.vx + side * Math.cos(leaf.way)) * dt
    leaf.z += (leaf.vz + side * Math.sin(leaf.way)) * dt
    leaf.y += leaf.vy * dt
    if (falls) tumble.setFromEuler(euler.set(-Math.PI / 2, -leaf.way, 0)).multiply(flat.setFromEuler(euler.set(0, .75 * Math.sin(sway), 0)))
    else tumble.setFromEuler(euler.set(-11 * leaf.age, -leaf.way, 0))
    mesh.quaternion.slerp(tumble, 1 - Math.exp(-9 * dt))
    if (leaf.y <= floor) {
      leaf.y = floor
      mesh.quaternion.setFromEuler(euler.set(-Math.PI / 2, -leaf.way, 0))
      sound.tube(.5)
      sound.tick(.8)
      leaf.mesh = undefined
    }
    mesh.position.set(leaf.x, leaf.y, leaf.z).sub(spot.copy(plateAt).applyQuaternion(mesh.quaternion))
  }

  function clearThrown() {
    leaf.mesh = undefined
    flyer.mesh = undefined
    props.clear()
    for (const mesh of thrown) {
      mesh.removeFromParent()
      for (const one of [mesh, ...mesh.children as THREE.Mesh[]]) if (one.userData.own) one.geometry.dispose()
    }
    thrown.length = 0
  }

  function reset() {
    clearThrown()
    if (dragging) sound.hold('rasp', 0)
    dragging = false
    hanging = sparks = before = 0
    for (const id of parts) {
      if (shown[id] === 'fixed') continue
      shown[id] = 'fixed'
      poses[id].identity()
      const { panel } = rows[id]
      if (panel) car.hide(panel, false)
      place(id)
    }
  }

  return {
    reset,
    dispose: clearThrown,
    // Once per tick.
    observe(drive: Drive) {
      const { harm } = drive
      for (const id of parts) {
        const { state, side } = harm.parts[id]
        if (state === shown[id]) continue
        if (state === 'loose') {
          Object.assign(swings[id], { a: 0, b: 0, aRate: 4, bRate: 0 })
          sound.clang(.55)
          sound.knock(.5)
        } else if (state === 'gone') {
          pose(id, side)
          leave(drive, id, side)
        }
        shown[id] = state
        place(id)
      }
      hanging = harm.hanging
    },
    render(drive: Drive, seconds: number) {
      if (seconds <= 0) return
      if (thrown.length) props.update(seconds, (x, y, z, speed) => {
        sound.tube(Math.min(1, .16 * speed))
        sound.clang(Math.min(.7, .1 * speed))
        for (let i = 0; i < 6; i++) particles.emit({ x, y: y + .02, z, vx: .5 * drive.vx + spread(2), vy: 1 + 2 * random(), vz: .5 * drive.vz + spread(2), shape: 1, glow: 1, r: 1, g: .7, b: .3, alpha: .9, size: .03, grow: .01, life: .3 + .3 * random(), lift: -9 })
      })
      if (flyer.mesh) bringBack(drive)
      flutter(seconds)
      const was = dragging
      dragging = false
      if (hanging) {
        wind.speed = Math.max(0, drive.forwardSpeed)
        wind.push = Math.max(-20, Math.min(20, (drive.forwardSpeed - before) / seconds))
        wind.lateral = Math.max(-14, Math.min(14, drive.yawRate * drive.forwardSpeed))
        wind.shake = Math.min(1, drive.speed / 28)
        for (const id of parts) {
          const { carrier, panel } = rows[id], carried = carrier && shown[carrier] === 'loose'
          if (shown[id] !== 'loose' && !(carried && shown[id] === 'fixed')) continue
          // A failed engine blows its own parts about.
          if (panel && drive.failures) continue
          const { side } = drive.harm.parts[id]
          wind.open = drive.wreck?.opened === id || drive.pilot?.door === id ? 1 : 0
          if (shown[id] === 'loose') swing(id, side, seconds)
          pose(id, side)
          place(id)
          if (shown[id] === 'loose') drag(drive, id, side, seconds)
        }
      }
      before = drive.forwardSpeed
      if (dragging || was) sound.hold('rasp', dragging ? Math.min(1, .25 + drive.speed / 22) : 0)
    },
  }
}
