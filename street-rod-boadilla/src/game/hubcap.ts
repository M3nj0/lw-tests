// A hubcap that comes off a wreck, rolls away on its edge in a bend that gets tighter, and falls flat like a coin on a table.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const radius = .215, thick = .012
// Seconds of rolling and of ringing round on its edge.
const freely = 2.7, settling = 1.5

function dish() {
  const paint = (geometry: THREE.BufferGeometry, color: number) => {
    const tint = new THREE.Color(color), flat = geometry.toNonIndexed(), colors = new Float32Array(3 * flat.attributes.position.count)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    flat.deleteAttribute('uv')
    return flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  }
  // Its axis is its own Y.
  const parts = [paint(new THREE.CylinderGeometry(radius * .82, radius, 2 * thick, 18), 0xffedc4), paint(new THREE.CylinderGeometry(.05, .06, 3.4 * thick, 10), 0x24303a)]
  for (let i = 0; i < 5; i++) parts.push(paint(new THREE.BoxGeometry(.05, 2.4 * thick, .075).translate(0, 0, .13).rotateY(i * Math.PI * .4), 0x24303a))
  return mergeGeometries(parts)
}

export function createHubcap(ground: (x: number, z: number) => number, sound: { tube(level: number, pitch?: number): void; tick(level: number): void; clang(level: number): void }) {
  const mesh = new THREE.Mesh(dish(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .45, metalness: .25 }))
  mesh.castShadow = true
  mesh.visible = false
  const axis = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion()
  let age = Infinity, x = 0, z = 0, way = 0, bend = 1, pace = 0, wheel = 0, round = 0, beat = 0
  // Where it goes when it has a goal, by which way, and how long it takes.
  let rolling = freely, goal: { x: number; z: number; overX: number; overZ: number; fromX: number; fromZ: number } | undefined

  return {
    mesh,
    // It leaves a point along a heading, in radians, and turns off to one side.
    roll(fromX: number, fromZ: number, heading: number, side: -1 | 1, speed: number) {
      age = wheel = beat = 0
      x = fromX
      z = fromZ
      way = heading
      bend = side
      pace = speed
      rolling = freely
      goal = undefined
      mesh.visible = true
    },
    // It leaves a point for another one, `seconds` away, in a bend past a third one, and falls over when it has touched it.
    rollTo(fromX: number, fromZ: number, toX: number, toZ: number, overX: number, overZ: number, seconds: number) {
      this.roll(fromX, fromZ, Math.atan2(overZ - fromZ, overX - fromX), 1, 0)
      goal = { x: toX, z: toZ, overX, overZ, fromX, fromZ }
      rolling = seconds
    },
    clear() {
      age = Infinity
      mesh.visible = false
    },
    get still() { return age > rolling + settling },
    update(seconds: number) {
      if (age > rolling + settling) return
      age += seconds
      const t = Math.min(1, age / rolling), end = Math.max(0, Math.min(1, (age - rolling) / settling))
      let lean: number, height: number
      if (end === 0 && goal) {
        // Slower and slower, and it just gets there.
        const s = 1 - (1 - t) ** 1.45, a = (1 - s) ** 2, b = 2 * s * (1 - s), c = s * s, nextX = a * goal.fromX + b * goal.overX + c * goal.x, nextZ = a * goal.fromZ + b * goal.overZ + c * goal.z
        const step = Math.hypot(nextX - x, nextZ - z)
        if (step > 1e-4) way = Math.atan2(nextZ - z, nextX - x)
        wheel += step / radius
        x = nextX
        z = nextZ
        lean = .05 + .3 * t ** 4 + .05 * Math.sin(9 * age) * t
        round = way + bend * Math.PI / 2
        height = radius * Math.cos(lean)
      } else if (end === 0) {
        const speed = pace * (1 - .82 * t)
        way += bend * (.25 + 4.2 * t * t) * seconds
        x += speed * Math.cos(way) * seconds
        z += speed * Math.sin(way) * seconds
        wheel += speed / radius * seconds
        // It leans into the bend.
        lean = .06 + .62 * t * t
        round = way + bend * Math.PI / 2
        height = radius * Math.cos(lean)
      } else {
        if (goal) {
          // It has touched it, and backs off.
          sound.tube(.75, 1.3)
          sound.tick(1)
          goal = undefined
          pace = .5
        } else if (rolling !== freely) {
          x -= pace * (1 - end) * Math.cos(way) * seconds
          z -= pace * (1 - end) * Math.sin(way) * seconds
        }
        // The edge runs round and round, faster and lower.
        lean = Math.min(Math.PI / 2, .68 + .89 * end ** .55)
        round += bend * (6 + 30 * end * end) * seconds
        height = radius * Math.cos(lean) + thick
        beat += (6 + 30 * end * end) * seconds / Math.PI
        if (beat >= 1) {
          beat %= 1
          sound.tube(.3 * (1 - .75 * end))
          sound.tick(.7)
        }
        if (age >= rolling + settling) sound.clang(.22)
      }
      const floor = ground(x, z)
      mesh.position.set(x, (Number.isFinite(floor) ? floor : 0) + height, z)
      axis.set(Math.cos(lean) * Math.cos(round), Math.sin(lean), Math.cos(lean) * Math.sin(round))
      mesh.quaternion.setFromUnitVectors(up, axis).multiply(turn.setFromAxisAngle(up, -bend * wheel))
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
  }
}
