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

// What is left of a metre of low wall along x, with its broken top.
export function stubShape() {
  const { add, finish } = blocks()
  for (let i = 0; i < 9; i++) {
    const h = (slot: number) => detail(311, i, slot), low = Math.abs(i - 4) < 3
    const high = (low ? .16 : .36) + .16 * h(0)
    add(i % 3 ? 0xa7967f : 0x8f7f6a, [(i - 4) / 9, high / 2 - .05, .02 * (h(1) - .5)], [.125, high + .1, .42 - .05 * h(2)], [0, 0, .12 * (h(3) - .5)])
    if (i % 2) add(clay[Math.floor(4 * h(4))], [(i - 4) / 9, high + .01, .12 * (h(5) - .5)], [.2, .07, .13], [.5 * (h(6) - .5), h(7), .4 * (h(8) - .5)])
  }
  for (let i = 0; i < 14; i++) {
    const h = (slot: number) => detail(313, i, slot)
    add(i % 3 ? 0xb9aa94 : clay[i % 4], [1.3 * (h(0) - .5), .05, (h(1) < .5 ? -1 : 1) * (.28 + .4 * h(2))], [.08 + .2 * h(3), .07 + .07 * h(4), .08 + .12 * h(5)], [h(6), 3 * h(7), h(8)])
  }
  return finish()
}

// Trampled leaves and twigs where a piece of hedge stood.
export function litterShape() {
  const { add, finish } = blocks(), greens = [0x5d7342, 0x667845, 0x71834d, 0x4b5f36] as const
  for (let i = 0; i < 34; i++) {
    const h = (slot: number) => detail(401, i, slot)
    if (i % 4) add(greens[i % 4], [.95 * (h(0) - .5), .2 + .05 * h(1), .95 * (h(2) - .5)], [.09 + .1 * h(3), .02, .06 + .07 * h(4)], [.7 * (h(5) - .5), 6 * h(6), .7 * (h(7) - .5)])
    else add(0x4a3626, [.8 * (h(0) - .5), .24 + .06 * h(1), .4 * (h(2) - .5)], [.02, .12 + .2 * h(3), .02], [1.6 * (h(5) - .5), 0, 1.6 * (h(7) - .5)])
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
