import assert from 'node:assert/strict'
import test from 'node:test'
import { pedalHints } from '../src/game/pedal-hints.ts'

test('show both pedals during pullout, dismiss on the first new key and rearm for the next race', () => {
  const keys = new EventTarget()
  const owner = new AbortController()
  const root = { ownerDocument: { createElement: () => ({}) }, append(node) { this.hints = node } }
  const hints = pedalHints(root, keys, owner.signal)
  const { innerHTML } = root.hints
  assert.match(innerHTML, /clutch/)
  assert.match(innerHTML, /mouse-left/)
  assert.match(innerHTML, /accelerator/)
  assert.match(innerHTML, />W</)
  assert.equal(root.hints.hidden, true)
  keys.dispatchEvent(new Event('keydown'))
  hints.show()
  assert.equal(root.hints.hidden, false)
  hints.ready()
  assert.equal(root.hints.hidden, false)
  keys.dispatchEvent(Object.assign(new Event('keydown'), { repeat: true }))
  assert.equal(root.hints.hidden, false)
  keys.dispatchEvent(new Event('keydown'))
  assert.equal(root.hints.hidden, true)
  hints.show()
  assert.equal(root.hints.hidden, false)
  keys.dispatchEvent(new Event('keydown'))
  assert.equal(root.hints.hidden, false, 'a key during pullout must not hide the pedals yet')
  hints.ready()
  assert.equal(root.hints.hidden, true)
  hints.show()
  hints.hide()
  assert.equal(root.hints.hidden, true)
  owner.abort()
})
