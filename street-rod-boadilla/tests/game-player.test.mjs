import assert from 'node:assert/strict'
import test from 'node:test'
import { clipText, localPlayer } from '../src/game/player.ts'
import { raceScore } from '../src/game/score.ts'

function storage() {
  const data = new Map()
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
}

test('one local driver survives a reload with ten unrestricted visible plate characters', () => {
  const store = storage()
  const local = localPlayer(store)
  assert.equal(local.profile, undefined)
  const plate = 'A 2-🏁👩‍🔧&<>ñ'
  assert.equal(clipText(plate + '1', 10), plate)
  assert.equal(clipText('e\u0301✈️A', 2), 'e\u0301✈️')
  assert.throws(() => local.register('   ', 'Q'))
  assert.throws(() => local.register('D', '\t'))
  const driver = local.register('<Pilot>', plate)
  assert.ok(driver.id)
  assert.equal(driver.nickname, '<Pilot>')
  assert.equal(driver.plate, plate)
  assert.deepEqual(localPlayer(store).profile, driver)
  assert.equal(localPlayer(storage()).profile, undefined)
})

test('broken or blocked storage cannot prevent a session', () => {
  const store = storage()
  localPlayer(store).register('A', '1')
  for (const key of store.data.keys()) store.data.set(key, '{')
  assert.equal(localPlayer(store).profile, undefined)
  const fail = () => { throw new Error('Storage blocked') }
  const local = localPlayer({ getItem: fail, setItem: fail })
  const driver = local.register('B', '2')
  assert.equal(local.profile, driver)
  local.finish('track', raceScore(), 78, [100])
  const next = local.finish('track', raceScore(), 85, [100])
  assert.equal(next.times.before.find(row => row.player).value, 78000)
  assert.equal(next.bonuses.length, 1)
})

test('time and driving points survive reloads independently for each course', () => {
  const store = storage()
  const local = localPlayer(store)
  local.register('Pilot', '012')
  const run = (track, elapsed, score = raceScore()) =>
    localPlayer(store).finish(track, score, elapsed, [40, 35, 42])
  const first = run('a', 66)
  const own = entries => entries.find(row => row.player)
  for (const board of [first.times, first.scores]) {
    assert.equal(board.before.length, 11)
    assert.equal(board.before.at(-1).value, null)
    assert.equal(board.before.at(-1).player, true)
    assert.equal(board.after.filter(row => row.player).length, 1)
    assert.ok(board.before.every(row => row.nickname && row.plate))
  }
  assert.deepEqual(first.bonuses.map(b => b.factor), [2])
  const tie = run('a', 66.0001)
  assert.deepEqual(tie.bonuses.map(b => b.factor), [2])
  assert.deepEqual(tie.times.before, first.times.after)
  assert.deepEqual(tie.times.after, tie.times.before)
  assert.deepEqual(tie.scores.after, tie.scores.before)
  const dirty = raceScore()
  dirty.road({ warning: true }, false)
  const fast = run('a', 63, dirty)
  assert.equal(own(fast.times.after).value, 63000)
  assert.deepEqual(fast.scores.after, first.scores.after)
  assert.deepEqual(fast.bonuses, [])
  const skilled = raceScore()
  skilled.shift('perfect')
  const slower = run('a', 68, skilled)
  assert.deepEqual(slower.times.after, fast.times.after)
  assert.ok(own(slower.scores.after).value > first.total)
  assert.equal(own(run('a', 80).times.after).value, 63000)
  assert.equal(own(run('b', 80).times.before).value, null)
})
