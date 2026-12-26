import assert from 'node:assert/strict'
import test from 'node:test'
import { clipText, localPlayer } from '../src/game/player.ts'
import { raceScore } from '../src/game/score.ts'

function storage() {
  const data = new Map()
  return {
    data,
    get length() { return data.size },
    key: index => [...data.keys()][index] ?? null,
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  }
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

test('forgetting the current driver requires confirmation and only removes that driver and marks', () => {
  const store = storage()
  const local = localPlayer(store)
  const previous = local.register('Previous driver', 'OLD')
  local.finish('track-1-v1-draft', raceScore(), 78, [100])
  const driver = local.register('Current driver', 'ACTIVE')
  local.finish('track-1-v1-draft', raceScore(), 81, [100])
  local.finish('track-2', raceScore(), 90, [100])
  const profileKey = 'street-rod-boadilla:driver:v1'
  const closeId = `${profileKey}:${driver.id}0:track-1-v1-draft`
  const previousKey = `${profileKey}:${previous.id}:track-1-v1-draft`
  store.setItem(closeId, 'another driver')
  store.setItem('another-app:settings', 'keep')
  const saved = new Map(store.data)

  assert.equal(local.forget(() => false), false)
  assert.deepEqual(store.data, saved)
  assert.equal(local.profile, driver)

  assert.equal(local.forget(() => true), true)
  assert.equal(local.profile, undefined)
  assert.equal(localPlayer(store).profile, undefined)
  assert.deepEqual(local.menu('track-1-v1-draft', [100]), [])
  assert.deepEqual([...store.data], [
    [previousKey, saved.get(previousKey)], [closeId, 'another driver'], ['another-app:settings', 'keep'],
  ])
  assert.equal(local.forget(() => { throw new Error('there is no driver to confirm') }), false)
})

test('forgetting an older session preserves the driver stored by another tab', () => {
  const store = storage()
  const oldTab = localPlayer(store)
  const old = oldTab.register('Previous driver', 'OLD')
  oldTab.finish('track-1-v1-draft', raceScore(), 78, [100])
  const newTab = localPlayer(store)
  const current = newTab.register('Current driver', 'NEW')
  newTab.finish('track-1-v1-draft', raceScore(), 69, [100])
  assert.equal(oldTab.forget(() => true), true)
  assert.equal(oldTab.profile, undefined)
  assert.deepEqual(localPlayer(store).profile, current)
  assert.ok([...store.data.keys()].some(key => key.includes(current.id)))
  assert.ok([...store.data.keys()].every(key => !key.includes(old.id)))
})

test('forgetting a driver also clears a session with no persistent storage', () => {
  const local = localPlayer()
  local.register('Temporary driver', 'TMP')
  local.finish('track-1-v1-draft', raceScore(), 68, [100])
  assert.equal(local.forget(() => true), true)
  assert.equal(local.profile, undefined)
  assert.deepEqual(local.menu('track-1-v1-draft', [100]), [])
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

test('existing marks survive the upgrade without assigning them a false date', () => {
  const store = storage()
  const { id } = localPlayer(store).register('D', '001')
  const track = 'track-1-v1-draft'
  store.setItem('street-rod-boadilla:driver:v1:' + id + ':' + track, JSON.stringify({ time: 60000, score: 0 }))
  const local = localPlayer(store), budgets = [32, 21, 24, 19, 21]
  const [all, daily] = local.menu(track, budgets)
  const mark = table => table.board.after.find(row => row.player).value
  assert.deepEqual(all.tables.map(mark), [60000, 0])
  assert.deepEqual(daily.tables.map(mark), [null, null])
  const next = local.finish(track, raceScore(), 78, budgets)
  assert.deepEqual(next.pages[0].tables.map(mark), [60000, next.total])
  assert.deepEqual(next.pages[1].tables.map(mark), [78000, next.total])
})

test('existing personal bests set stable, beatable and spaced rivals without rewriting the driver', () => {
  const store = storage()
  const { id } = localPlayer(store).register('D', '001')
  const track = 'track-1-v1-draft', budgets = [32, 21, 24, 19, 21]
  const key = 'street-rod-boadilla:driver:v1:' + id + ':' + track
  const date = new Date()
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
  const history = {
    today: { day, time: 91500, score: 610 }, clean: 95621, untouched: 93000,
    finishKmh: 88, driftKmh: 72, consistency: 1340, improvement: 830,
    streak: 12, average: 94300, finishRemaining: 1300, lapRemaining: 1500, sectors: [25100, 17500, 18000, 15500, 14800],
  }
  store.setItem(key, JSON.stringify({ time: 91000, score: 640, history }))
  const local = localPlayer(store)
  const rows = local.menu(track, budgets).flatMap(page => page.tables.map(t => t.board.after))
  for (const list of rows) {
    assert.ok(list[0].player, list[0].nickname)
    assert.equal(new Set(list.map(item => item.value)).size, 11)
  }
  assert.equal(rows[0][1].value, 91100)
  assert.equal(rows[1][1].value, 639)
  assert.equal(rows[2][1].value, 91600)
  assert.equal(rows[3][1].value, 609)
  const finish = local.finish(track, raceScore(), 72, budgets, [20, 33, 45, 59], 41)
  const again = localPlayer(store).menu(track, budgets).flatMap(page => page.tables)
  const rivals = list => list.filter(row => !row.player)
  for (const [i, { board }] of finish.pages.flatMap(page => page.tables).entries()) {
    assert.deepEqual(board.before, rows[i])
    assert.deepEqual(rivals(board.after), rivals(rows[i]))
    assert.deepEqual(again[i].board.after, board.after)
  }
})

test('a finish supplies per-track boards to results and a single replay on menu return', () => {
  const store = storage()
  const local = localPlayer(store)
  local.register('D', '001')
  const track = 'track-1-v1-draft', budgets = [32, 21, 24, 19, 21]
  const score = raceScore()
  for (const grade of ['perfect', 'perfect', 'good', 'perfect']) score.shift(grade)
  const finish = local.finish(track, score, 65, budgets, [17, 30, 42, 55], 43)
  const tables = finish.pages.flatMap(page => page.tables)
  assert.equal(tables.length, 18)
  assert.equal(tables[0].board, finish.times)
  assert.equal(tables[1].board, finish.scores)
  assert.ok(tables.every(({ board }) => board.after.length === 11))
  assert.deepEqual(local.menu(track, budgets), finish.pages)
  const stable = local.menu(track, budgets)
  for (const { tables } of stable) for (const { board } of tables) assert.deepEqual(board.before, board.after)
  assert.deepEqual(localPlayer(store).menu(track, budgets).map(page => page.tables.map(t => t.board)), stable.map(page => page.tables.map(t => t.board)))
  assert.ok(local.menu('other', budgets).every(page => page.tables.every(({ board }) => board.after.length === 1)))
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
    assert.equal(board.before.length, 1)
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

test('unlimited races keep separate driving points and splits without inventing time bonuses', () => {
  const store = storage()
  const player = localPlayer(store)
  player.register('Pilot', 'T-02')
  const result = player.finish('track-2', raceScore(), 78, [], [15, 29, 42, 59])
  assert.equal(result.lines.find(line => line.label === 'Clean sectors').points, 500)
  assert.ok(!result.lines.some(line => line.label === 'Spare time'))
  const fresh = localPlayer(store)
  const tables = fresh.menu('track-2', []).flatMap(page => page.tables)
  assert.ok(!tables.some(table => table.title === 'Least Time Left'))
  const mark = table => table.board.after.find(row => row.player).value
  assert.deepEqual(tables.filter(table => table.title.startsWith('Sector ')).map(mark), [15000, 14000, 13000, 17000, 19000])
  assert.equal(mark(tables[0]), 78000)
  assert.equal(mark(fresh.menu('track-1-v1-draft', [24,13,16,13,13])[0].tables[0]), null)
})
