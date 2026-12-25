import assert from 'node:assert/strict'
import test from 'node:test'
import { trackBackdrop } from '../src/game/track-backdrop.ts'

function render(t, project) {
  const previous = globalThis.document
  globalThis.document = {
    createElementNS(namespace, tag) {
      assert.equal(namespace, 'http://www.w3.org/2000/svg')
      return {
        tag,
        attributes: new Map(),
        children: [],
        setAttribute(name, value) { this.attributes.set(name, value) },
        append(...children) { this.children.push(...children) },
      }
    },
  }
  t.after(() => { globalThis.document = previous })
  return trackBackdrop(project)
}

test('the card map applies the track projection to its street and building layers', t => {
  const backdrop = render(t, ([x, z]) => [250 + x * .3, 170 + z * .3])
  assert.equal(backdrop.tag, 'g')
  assert.equal(backdrop.attributes.get('aria-hidden'), 'true')
  assert.match(backdrop.attributes.get('transform'), /^matrix\(0\.3 0 0 0\.3 250 170\)$/)
  assert.ok(backdrop.children.every(layer => layer.tag === 'path'))
})

test('the local map keeps streets, buildings and open land in separate paths', t => {
  const backdrop = render(t, point => point)
  const paths = name => backdrop.children.find(layer => layer.attributes.get('class') === `srb-race-map-${name}`)
  const features = name => paths(name).attributes.get('d').match(/M/g).length
  assert.ok(features('avenues') > 50)
  assert.ok(features('streets') > 75)
  assert.ok(features('buildings') > 200)
  assert.ok(features('parks') > 20)
  assert.notEqual(paths('avenues').attributes.get('stroke'), paths('streets').attributes.get('stroke'))
  assert.notEqual(paths('neighbourhoods').attributes.get('fill'), paths('parks').attributes.get('fill'))
})
