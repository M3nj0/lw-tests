import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// The maintainer looks after the HUD himself. A failure here means that its markup, instruments or style changed.
// Update a hash only for a change he asked for.
const approved = {
  markup: '11e039cb6d49eaeb',
  'instruments.ts': '43856eae90aa8073',
  'shift-indicator.ts': 'e358604dddeecdac',
  'client.css': 'c4c3a466abede662',
}

const source = async file => (await readFile(new URL(`../src/game/${file}`, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16)

for (const [name, expected] of Object.entries(approved)) test(`the HUD keeps its approved ${name}`, async () => {
  const text = name === 'markup' ? (await source('client.ts')).match(/root\.innerHTML = `([^`]*)`/)[1] : await source(name)
  assert.equal(hash(text), expected)
})
