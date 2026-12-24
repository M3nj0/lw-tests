import type * as THREE from 'three'
import type { Dent } from './game/damage.ts'

// How short each end is and how low each side of the roof, in metres.
export type Crush = { noseCrush: number; tailCrush: number; roofLeft: number; roofRight: number }

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const smooth = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}
// The ends fold up from here on, in metres from the middle of the car.
const folds = { from: 1.38, long: .7 }

// How far a place on the car can be pushed in. The cabin keeps its shape, and the doors stop short of the seats.
function give(y: number, z: number) {
  const cabin = smooth(y, .92, 1.1), door = 1 - smooth(Math.abs(z), .7, 1.25)
  return (.44 - .24 * door) * (1 - .88 * cabin)
}

type Point = { x: number; y: number; z: number; dark: number }

// Shorten the ends and lower the roof. Every panel follows the same field, so nothing comes apart.
function crumple(at: Point, { noseCrush, tailCrush, roofLeft, roofRight }: Crush) {
  const end = at.z < 0 ? noseCrush : tailCrush, along = Math.abs(at.z)
  if (end && along > folds.from) {
    const t = (along - folds.from) / folds.long, s = smooth(t, 0, 1), swell = Math.sin(Math.PI * Math.min(1, t))
    const low = 1 - .7 * smooth(at.y, .9, 1.2)
    // The sheet folds like an accordion: ridges across the car, each one a little askew.
    const fold = Math.sin(21 * along + 2.4 * at.x + 3 * at.y)
    at.z -= Math.sign(at.z) * end * low * (s + .16 * swell * fold)
    at.y += end * low * (.34 * swell * clamp((at.y - .55) / .3) + .13 * swell * fold - .1 * s)
    at.x += Math.sign(at.x) * end * low * (.17 * swell + .1 * swell * fold) * Math.min(1, Math.abs(at.x) / .6)
    at.dark += Math.min(1, end / .2) * low * swell * (.28 + .5 * Math.max(0, -fold))
  }
  if (roofLeft || roofRight) {
    const across = clamp(.5 + .7 * at.x), low = smooth(at.y, .95, 1.44)
    at.y -= low * (roofLeft + (roofRight - roofLeft) * across) * (1 + .22 * Math.sin(5 * at.z + 7 * at.x))
  }
}

// Where every vertex of a panel is in car space before anything touches it.
export function restOf({ geometry: { attributes: { position } }, position: { x, y, z } }: THREE.Mesh) {
  const rest = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    rest[3 * i] = position.getX(i) + x
    rest[3 * i + 1] = position.getY(i) + y
    rest[3 * i + 2] = position.getZ(i) + z
  }
  return rest
}

// Move the vertices of the panels where blows have pushed them. Each is moved from its first place, so many blows add up without drifting.
export function bodywork(meshes: readonly THREE.Mesh[], rests: readonly Float32Array[], shade: (panel: number, vertex: number, dark: number) => void) {
  const panels = meshes.map((mesh, p) => {
    const { position } = mesh.geometry.attributes
    return { position, first: position.array.slice(), rest: rests[p], home: mesh.position.clone(), push: new Float32Array(position.count * 3), dark: new Float32Array(position.count) }
  })
  let crush: Crush = { noseCrush: 0, tailCrush: 0, roofLeft: 0, roofRight: 0 }
  const at: Point = { x: 0, y: 0, z: 0, dark: 0 }

  function settle(p: number, i: number) {
    const { position, rest, push, home, dark } = panels[p], k = 3 * i
    at.x = rest[k] + push[k]
    at.y = rest[k + 1] + push[k + 1]
    at.z = rest[k + 2] + push[k + 2]
    at.dark = dark[i]
    crumple(at, crush)
    position.setXYZ(i, at.x - home.x, at.y - home.y, at.z - home.z)
    shade(p, i, Math.min(1, at.dark))
  }

  return {
    dent({ x, y, z, inX, inY, inZ, depth, wide, tall, seed }: Dent) {
      // Along the panel, level and upright. A blow from above has its two ways across the car.
      const level = Math.hypot(inX, inZ), flat = level < .4
      const aX = flat ? 1 : -inZ / level, aZ = flat ? 0 : inX / level
      const bX = inY * aZ, bY = inZ * aX - inX * aZ, bZ = -inY * aX
      const turn = seed % 628 / 100, reach = 1.4, soft = 1.7 * depth + .28
      panels.forEach(({ rest, push, dark, position }, p) => {
        let moved = false
        for (let i = 0; i < position.count; i++) {
          const k = 3 * i, dx = rest[k] - x, dy = rest[k + 1] - y, dz = rest[k + 2] - z
          const a = (dx * aX + dz * aZ) / wide
          if (a > reach || a < -reach) continue
          const b = (dx * bX + dy * bY + dz * bZ) / tall, r = Math.hypot(a, b)
          if (r > reach) continue
          const into = dx * inX + dy * inY + dz * inZ
          if (into > soft) continue
          const through = into > 0 ? 1 - into / soft : 1
          // Folds run out from the middle like the creases of a crushed can. The rim stands up a little.
          const crease = Math.sin(5 * Math.atan2(b, a) + turn + 3 * r)
          const hollow = r < 1 ? (1 - r * r) ** 1.5 : 0
          const amount = depth * through * (r < 1 ? hollow * (1 + .3 * r * crease) : -.12 * Math.sin(Math.PI * (r - 1) / (reach - 1)))
          const most = give(rest[k + 1], rest[k + 2])
          let px = push[k] + amount * inX, py = push[k + 1] + amount * inY, pz = push[k + 2] + amount * inZ
          const far = Math.hypot(px, py, pz)
          if (far > most) {
            px *= most / far
            py *= most / far
            pz *= most / far
          }
          push[k] = px
          push[k + 1] = py
          push[k + 2] = pz
          if (r < 1.1) dark[i] = Math.min(.85, dark[i] + through * Math.min(1, depth / .2) * (.5 * hollow + .7 * Math.max(0, -crease) * r * (1.1 - r) * 2.2))
          settle(p, i)
          moved = true
        }
        if (moved) position.needsUpdate = true
      })
    },
    crush(next: Crush) {
      const old = crush
      crush = { ...next }
      const roof = old.roofLeft !== next.roofLeft || old.roofRight !== next.roofRight
      panels.forEach(({ rest, position }, p) => {
        for (let i = 0; i < position.count; i++) if (Math.abs(rest[3 * i + 2]) > folds.from - .3 || roof && rest[3 * i + 1] > .9) settle(p, i)
        position.needsUpdate = true
      })
    },
    // Back to the shape of a new car.
    beat() {
      crush = { noseCrush: 0, tailCrush: 0, roofLeft: 0, roofRight: 0 }
      panels.forEach(({ position, first, push, dark }, p) => {
        ;(position.array as Float32Array).set(first)
        position.needsUpdate = true
        push.fill(0)
        dark.fill(0)
        for (let i = 0; i < position.count; i++) shade(p, i, 0)
      })
    },
  }
}
