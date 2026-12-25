import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { frameRate } from '../src/game/frame-rate.ts'

function mount(t) {
  const before = globalThis.document
  globalThis.document = { createElement: () => ({ setAttribute() {} }) }
  t.after(() => { globalThis.document = before })
  const labels = []
  return { count: frameRate({ append: label => labels.push(label) }), labels }
}

test('the frame rate is on screen from the start and follows the frames drawn', t => {
  const { count, labels: [label] } = mount(t)
  assert.equal(label.textContent, '0 FPS')
  for (let i = 0; i < 32; i++) count(1 / 64)
  assert.equal(label.textContent, '64 FPS')
  for (let i = 0; i < 16; i++) count(1 / 32)
  assert.equal(label.textContent, '32 FPS')
})

test('the frame rate holds its number between readings', t => {
  const { count, labels: [label] } = mount(t)
  for (let i = 0; i < 32; i++) count(1 / 64)
  count(.25)
  assert.equal(label.textContent, '64 FPS')
})

test('the game always shows the frame rate, in production too', async () => {
  const client = await readFile(new URL('../src/game/client.ts', import.meta.url), 'utf8')
  const mounted = client.indexOf('frameRate(root)')
  assert.ok(mounted > 0 && mounted < client.indexOf('import.meta.env.DEV'))
})
