import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { kinds, zones } from '../src/game/collision.ts'
import { crashComboBit } from '../src/game/crash-combos.ts'
import { drawHarm } from '../src/game/damage-outcomes.ts'
import { countOutcome, driverChains, endingChains, harmSets, playCrashes } from './crash-count.mjs'

const ids = list => list.map(({ id }) => id).join('>')

test('every draw of damage is one of the sets that the count knows', () => {
  for (const zone of zones) for (const tier of ['scrape', 'hit', 'crash', 'wreck']) for (const top of [.64, 2.5]) {
    const strike = { zone, tier, top, band: 'bumper' }, sets = new Set(harmSets({ ...strike, seed: 0 }))
    for (let seed = 1; seed <= 300; seed++) assert.ok(sets.has(drawHarm({ ...strike, seed: seed * 7919 })), `${zone} ${tier}`)
  }
})

test('real crashes end in the ways that the count knows', () => {
  // The last straw and the Christmas tree set endings off by themselves, and the count takes them as the combo.
  const own = crashComboBit.lastStraw | crashComboBit.christmasTree
  let ended = 0, known = 0
  for (const { chain, man, rest, combos, blasts } of playCrashes(120)) {
    if (!chain.length || !man.length || !rest || combos & own) continue
    ended++
    const rests = blasts ? ['wheels', 'roof', 'side', 'embedded'] : [rest], room = { ahead: true, side: true, wall: true }
    const lies = rests.some(one => ['square', 'embed', 'rolled'].some(cause => endingChains(one, cause, true).some(list => ids(list) === ids(chain))))
    // The drive may stop while he is still busy.
    const did = rests.some(one => driverChains(chain, one, room).some(list => ids(list).startsWith(ids(man))))
    if (lies && did) known++
  }
  assert.ok(ended > 25, `${ended}`)
  assert.ok(known >= .95 * ended, `${known} of ${ended}`)
})

test('the page says what the count finds', () => {
  const page = readFileSync(new URL('../docs/architecture/crash-combos.md', import.meta.url), 'utf8'), sum = { damage: 0, endings: 0, driver: 0, combos: 0, touches: 0, chains: 0 }
  for (const outcome of kinds.sign.outcomes) {
    if (outcome.to <= 6) continue
    const one = countOutcome('sign', outcome, zones)
    for (const name of Object.keys(sum)) sum[name] += one[name]
  }
  const line = page.split(/\r?\n/).find(text => text.startsWith('| `sign` | 5 |'))
  assert.equal(line, `| \`sign\` | 5 | ${Object.values(sum).map(value => value.toLocaleString('en-US')).join(' | ')} |`)
})
