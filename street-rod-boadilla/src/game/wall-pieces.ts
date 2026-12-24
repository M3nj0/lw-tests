import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { detail } from './random.ts'

const plaster = 0xd9c7a8, cement = 0xa99a86, clay = [0xa4532f, 0x8f4527, 0xb5643c, 0x7d3a22] as const
export const cornice = { half: .85, radius: .22 } // metres of a piece that falls off a house

type Point = readonly [number, number, number]

// Blocks that lie every which way, in one mesh.
function blocks() {
  const parts: THREE.BufferGeometry[] = [], turn = new THREE.Euler(), matrix = new THREE.Matrix4(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), tilt = new THREE.Quaternion()
  return {
    add(color: number, center: Point, size: Point, turned: Point = [0, 0, 0]) {
      const part = new THREE.BoxGeometry(...size).toNonIndexed(), tint = new THREE.Color(color)
      part.deleteAttribute('uv')
      part.applyMatrix4(matrix.compose(at.set(...center), tilt.setFromEuler(turn.set(...turned)), one))
      part.setAttribute('color', new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 3).map((_, i) => tint.toArray()[i % 3]), 3))
      parts.push(part)
    },
    finish() {
      const merged = mergeGeometries(parts)
      for (const part of parts) part.dispose()
      return merged
    },
  }
}

// Broken bricks round a hole of one metre, with z out of the wall. They stand out unevenly.
export function rimShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 26; i++) {
    const h = (slot: number) => detail(77, i, slot), a = 2 * Math.PI * (i + .5 * h(0)) / 26, r = .93 + .13 * h(1)
    add(i % 6 ? clay[Math.floor(4 * h(2))] : cement, [r * Math.cos(a), .92 * r * Math.sin(a), -.015 + .06 * h(3)], [.17 + .1 * h(4), .085, .1 + .07 * h(5)], [.25 * (h(6) - .5), .7 * (h(7) - .5), .35 * (h(8) - .5)])
  }
  return finish()
}

// A heap at the foot of a wall, about two metres wide, with z out of the wall.
export function heapShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 74; i++) {
    const h = (slot: number) => detail(191, i, slot), a = Math.PI * h(0), r = Math.sqrt(h(1)), high = .34 * (1 - r) * (.35 + .65 * h(2))
    const slab = i % 4 === 0
    add(slab ? plaster : i % 9 === 1 ? cement : clay[Math.floor(4 * h(3))], [1.1 * r * Math.cos(a), high + .035, .85 * r * Math.sin(a) + .05],
      slab ? [.22 + .22 * h(4), .045, .18 + .16 * h(5)] : [h(4) < .3 ? .13 : .25, .08, .12], [1.1 * (h(6) - .5), Math.PI * h(7), 1.1 * (h(8) - .5)])
  }
  return finish()
}

// A length of cornice. It lies along y, with its foot at the origin.
export function corniceShape() {
  const { add, finish } = blocks(), long = 2 * cornice.half
  add(0x5f564a, [0, long / 2, 0], [.4, long, .28])
  add(0xb8a88c, [.14, long / 2 + .03, .13], [.3, long - .12, .12])
  for (let i = 0; i < 5; i++) add(clay[i % 4], [-.1, .2 + .31 * i, .15], [.16, .25, .1], [0, .1 * (i % 3), 0])
  add(0x6f6558, [-.04, long - .03, 0], [.28, .16, .22], [.2, .3, .15])
  add(clay[0], [.02, .04, -.03], [.32, .18, .2], [-.2, .2, -.1])
  add(clay[1], [-.18, long * .4, -.06], [.16, .32, .18], [0, .15, .1])
  add(clay[2], [-.17, long * .68, -.04], [.15, .28, .18], [.1, -.2, .1])
  return finish()
}
