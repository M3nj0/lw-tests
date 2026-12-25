import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, ShaderLib } from 'three'
import { pieceIndex } from '../src/car-parts.ts'
import { setCarRegistration } from '../src/car-registration.ts'
import { parkedRallyCar } from '../src/editor/parked-car.ts'
import { createDrive } from '../src/game/course.ts'
import { createLooseParts } from '../src/game/loose-parts.ts'
import { createDrivingCar } from '../src/game/vehicle.ts'

const flat = () => 0
const noop = () => {}

function canvases(run) {
  const document = globalThis.document, drawn = []
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas')
      return {
        getContext: () => ({
          clearRect: noop, save: noop, restore: noop, translate: noop, scale: noop,
          measureText: text => ({ width: text.length * 52, actualBoundingBoxLeft: 85, actualBoundingBoxRight: 85,
            actualBoundingBoxAscent: 79, actualBoundingBoxDescent: 23 }),
          fillText: text => drawn.push(text),
        }),
      }
    },
  }
  try { run(drawn) } finally {
    if (document === undefined) delete globalThis.document
    else globalThis.document = document
  }
}

function compile(material) {
  const shader = { ...ShaderLib.standard, uniforms: {} }
  material.onBeforeCompile(shader)
  return shader
}

test('the parked and running player cars print the same ten Unicode characters on their existing plates', () => canvases(drawn => {
  const parked = parkedRallyCar(flat), car = createDrivingCar(flat, flat)
  const before = [parked.children.length, car.group.children.length]
  const text = 'Á👩🏾‍🔧🚗<&>漢-🧑‍🚀*'
  setCarRegistration(parked, text + 'ELS')
  setCarRegistration(car.group, text)
  assert.deepEqual(drawn, [text, text])
  assert.deepEqual([parked.children.length, car.group.children.length], before)
  const still = compile(parked.children[0].material), moving = compile(car.group.children[0].material)
  assert.equal(still.uniforms.hasRegistration.value, 1)
  assert.equal(moving.uniforms.hasRegistration.value, 1)
  assert.match(moving.vertexShader, /pose\[int\(tag.z/)
  assert.equal([...moving.vertexShader.matchAll(/attribute vec3 tag;/g)].length, 1)
  assert.notEqual(still.uniforms.registrationInk.value, moving.uniforms.registrationInk.value)

  const texture = moving.uniforms.registrationInk.value, version = texture.version
  car.takeOver(parked)
  car.move([5, 6], [1, 0], -2, 0)
  setCarRegistration(car.group, text)
  assert.equal(texture.version, version)
  setCarRegistration(car.group, 'MAD-26')
  assert.equal(moving.uniforms.registrationInk.value, texture)
  assert.equal(texture.version, version + 1)
  assert.deepEqual(drawn, [text, text, 'MAD-26'])
  setCarRegistration(car.group, '')
  assert.equal(moving.uniforms.hasRegistration.value, 0)
  let disposed = 0
  texture.addEventListener('dispose', () => disposed++)
  car.dispose()
  assert.equal(disposed, 1)
  parked.children[0].material.dispose()
}))

test('the printed face follows the loose plate, survives detachment, and shares the car texture', () => canvases(() => {
  const car = createDrivingCar(flat, flat), scene = new Scene()
  scene.add(car.group)
  setCarRegistration(car.group, 'A<&🚙')
  const shell = car.group.children[0]
  const ink = compile(shell.material).uniforms.registrationInk
  const drive = createDrive({ start: { point: [4, 0], direction: [1, 0] }, finish: { point: [100, 0], direction: [1, 0] }, checkpoints: [] })
  const loose = createLooseParts({
    car, scene, ground: flat, particles: { emit: noop },
    sound: { clang: noop, knock: noop, tube: noop, tick: noop, hold: noop }, random: () => .5,
  })

  drive.harm.hanging = 1
  drive.harm.parts.plate.state = 'loose'
  loose.observe(drive)
  loose.render(drive, .05)
  assert.notEqual(car.skin.poses[pieceIndex.plate].elements[0], 1)
  drive.harm.parts.plate.state = 'gone'
  loose.observe(drive)
  assert.equal(car.skin.poses[pieceIndex.plate].elements[0], 0)
  assert.equal(scene.children.length, 2)

  const flying = scene.children[1], { tag, normal, position } = flying.geometry.attributes
  const detached = compile(flying.material)
  assert.equal(detached.uniforms.registrationInk, ink)
  assert.doesNotMatch(detached.vertexShader, /pose\[int\(tag.z/)
  for (let i = 0; i < tag.count; i++) {
    if (normal.getZ(i) > .5) {
      assert.ok(Math.abs(tag.getX(i) - (position.getX(i) / .418 + .5)) < 1e-5)
      assert.ok(Math.abs(tag.getY(i) - ((position.getY(i) - .696) / .128 + .5)) < 1e-5)
    } else assert.equal(tag.getX(i), -1)
  }
  const before = flying.position.clone()
  loose.render(drive, .05)
  assert.ok(flying.position.distanceTo(before) > .01)
  let geometryFreed = false, materialFreed = false
  flying.geometry.addEventListener('dispose', () => { geometryFreed = true })
  flying.material.addEventListener('dispose', () => { materialFreed = true })
  loose.reset()
  assert.ok(geometryFreed && !materialFreed)
  assert.equal(car.skin.poses[pieceIndex.plate].elements[0], 1)
  car.dispose()
  assert.ok(materialFreed)
}))
