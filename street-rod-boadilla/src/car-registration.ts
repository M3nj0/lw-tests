import { CanvasTexture, SRGBColorSpace, type BufferGeometry, type Group, type Mesh, type MeshStandardMaterial } from 'three'
import { pieceIndex } from './car-parts.ts'

type Registration = {
  shell: MeshStandardMaterial
  shellPoses: boolean
  ink: { value: CanvasTexture | null }
  visible: { value: 0 | 1 }
  text: string
  context?: CanvasRenderingContext2D
  loosePlate?: MeshStandardMaterial
}

const registrations = new WeakMap<Group, Registration>()
const width = 512, height = 160
const graphemes = new Intl.Segmenter()

// Give the outward face UVs in the piece tags, before any dents move its vertices.
export function registerCarBody(group: Group, shell: Mesh<BufferGeometry, MeshStandardMaterial>,
  { start, count }: { start: number; count: number }, shellPoses: boolean) {
  const { position, normal, tag } = shell.geometry.attributes
  const end = start + count
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity
  for (let i = start; i < end; i++) {
    left = Math.min(left, position.getX(i))
    right = Math.max(right, position.getX(i))
    bottom = Math.min(bottom, position.getY(i))
    top = Math.max(top, position.getY(i))
  }
  for (let i = start; i < end; i++) {
    if (normal.getZ(i) > .5) tag.setXY(i, (position.getX(i) - left) / (right - left), (position.getY(i) - bottom) / (top - bottom))
    else tag.setXY(i, -1, -1)
  }
  const state: Registration = { shell: shell.material, shellPoses, ink: { value: null }, visible: { value: 0 }, text: '' }
  registrations.set(group, state)
  shell.material.addEventListener('dispose', () => {
    registrations.delete(group)
    state.ink.value?.dispose()
    state.ink.value = null
    state.loosePlate?.dispose()
    state.loosePlate = undefined
    state.context = undefined
  })
}

function printOn(material: MeshStandardMaterial, state: Registration, hasPoses: boolean) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    shader.uniforms.registrationInk = state.ink
    shader.uniforms.hasRegistration = state.visible
    const varying = 'varying vec2 registrationUv;\n'
    const tags = hasPoses ? '' : 'attribute vec3 tag;\n'
    shader.vertexShader = tags + varying + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      registrationUv = abs(tag.z - ${pieceIndex.plate}.0) < .5 ? tag.xy : vec2(-1.0);`)
    shader.fragmentShader = varying + 'uniform sampler2D registrationInk;\nuniform float hasRegistration;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (hasRegistration > .5 && registrationUv.x >= 0.0) {
        vec4 ink = texture2D(registrationInk, registrationUv);
        diffuseColor.rgb *= mix(vec3(1.0), ink.rgb, ink.a);
      }`)
  }
  material.customProgramCacheKey = () => `${key}/registration`
  material.needsUpdate = true
}

// The loose piece carries the same UVs and ink, with no shell pose applied twice.
export function looseRegistrationMaterial(group: Group, base: MeshStandardMaterial) {
  const state = registrations.get(group)
  if (!state) return base
  if (!state.loosePlate) {
    state.loosePlate = base.clone()
    printOn(state.loosePlate, state, false)
  }
  return state.loosePlate
}

export function setCarRegistration(group: Group, value: string) {
  const state = registrations.get(group)
  if (!state) return
  const characters: string[] = []
  for (const { segment } of graphemes.segment(value)) {
    characters.push(segment)
    if (characters.length === 10) break
  }
  const text = characters.join('')
  if (text === state.text) return
  if (!text) {
    state.text = ''
    state.visible.value = 0
    return
  }
  if (!state.context) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return
    state.context = context
    state.ink.value = new CanvasTexture(canvas)
    state.ink.value.colorSpace = SRGBColorSpace
    printOn(state.shell, state, state.shellPoses)
  }

  const context = state.context
  context.clearRect(0, 0, width, height)
  context.fillStyle = '#171a22'
  context.font = '700 112px "Arial Narrow", Bahnschrift, "Segoe UI Emoji", sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'
  context.direction = 'ltr'
  const metrics = context.measureText(text)
  const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: above, actualBoundingBoxDescent: below } = metrics
  const scaleY = Math.min(1, (height - 24) / Math.max(1, above + below))
  const scaleX = Math.min(scaleY, (width - 43) / Math.max(1, metrics.width, left + right))
  context.save()
  context.translate(width / 2, height / 2)
  context.scale(scaleX, scaleY)
  context.fillText(text, (left - right) / 2, (above - below) / 2)
  context.restore()

  state.text = text
  state.visible.value = 1
  state.ink.value!.needsUpdate = true
}
