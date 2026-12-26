import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// The maintainer looks after the HUD himself. A failure here means that its markup, instruments or style changed.
// Update a hash only for a change he asked for.
const approved = {
  markup: '72220a2503cdcb28',
  'instruments.ts': '4600b6643cdb7818',
  'shift-indicator.ts': '6b4711d11be2d1c7',
  'client.css': '0e045b20759dbbf5',
}

const source = async file => (await readFile(new URL(`../src/game/${file}`, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16)

for (const [name, expected] of Object.entries(approved)) test(`the HUD keeps its approved ${name}`, async () => {
  const text = name === 'markup' ? (await source('client.ts')).match(/root\.innerHTML = `([^`]*)`/)[1] : await source(name)
  assert.equal(hash(text), expected)
})

test('only competition opens a track with a preview and a locked, unlabelled second tile', async () => {
  const client = await source('client.ts')
  assert.doesNotMatch(client, /Calentar|practice/)
  assert.match(client, /data-mode="race">QUICK RACE</)
  assert.match(client, /srb-game-tracks" hidden>\s*<h1>Select Track<\/h1>\s*<button[^>]*srb-game-track"/)
  assert.match(client, /trackButton\.prepend\(trackPreview\(track\)\)/)
  const lock = client.match(/<button [^>]*srb-game-locked[^>]*disabled[^>]*>([\s\S]*?)<\/button>/)
  assert.ok(lock)
  assert.equal(lock[1].replace(/<[^>]*>/g, '').trim(), '')
})

test('returning drivers and newly registered drivers reach the standings without the intro or a canvas click', async () => {
  const client = await source('client.ts')
  assert.doesNotMatch(client, /introOrbit|introTimer|canvas\.addEventListener\('click'/)
  assert.match(client, /if \(player\.profile\) showModes\(true\)/)
  assert.match(client, /personalizeCar\(player\.register\(nickname, plate\)\.plate\)\s+showModes\(true\)/)
})

test('the starting view has no written driving instructions', async () => {
  const client = await source('client.ts')
  assert.equal(client.includes('WASD / arrows'), false)
  assert.equal(client.includes('Hold left mouse to shift'), false)
})
