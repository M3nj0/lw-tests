import assert from 'node:assert/strict'
import test from 'node:test'
import { trackOpponents } from '../src/game/score.ts'
import { extraPages, readHistory, updateHistory } from '../src/game/track-records.ts'

const track = 'track-1-v1-draft'
const driver = { nickname: 'Diego', plate: 'MAD-25' }
const budgets = [32, 21, 24, 19, 21]
const firstDay = '2026-12-25', secondDay = '2026-12-26'
const empty = () => readHistory(undefined)
const lap = (values = {}) => ({
  time: 74500, score: 1200, splits: [20400, 34800, 46200, 60000], finishKmh: 112.4,
  clean: true, untouched: true, streak: 3, drift: false,
  ...values,
})

const tables = (current, previous, day = firstDay) =>
  extraPages(track, driver, current, previous, budgets, day).flatMap(page => page.tables)
const playerMark = (board, state = 'after') => board[state].find(row => row.player).value
const marks = (current, day = firstDay) => tables(current, undefined, day).map(({ board }) => playerMark(board))

test('extra standings group daily records, skills, lap comparisons and all five sectors in order', () => {
  const pages = extraPages(track, driver, empty(), undefined, budgets, firstDay)
  assert.deepEqual(pages.map(page => page.tables.map(table => table.title)), [
    ['Best Time Today', 'Top Score Today'],
    ['Clean Run', 'No Contact'],
    ['Perfect Shift Streak', 'Least Time Left'],
    ['Finish Speed', 'Drift Finish Speed'],
    ['Closest Laps', 'Biggest Time Gain'],
    ['Three-Lap Average', 'Sector 1'],
    ['Sector 2', 'Sector 3'],
    ['Sector 4', 'Sector 5'],
  ])
  for (const { board, format } of pages.flatMap(page => page.tables)) {
    assert.deepEqual(board.before, board.after)
    assert.equal(board.after.length, 11)
    assert.deepEqual(board.after.at(-1), { ...driver, player: true, value: null })
    assert.ok(board.after.slice(0, -1).every(row => typeof row.value === 'number' && format(row.value).length <= 14))
  }
})

test('Least Time Left ranks the whole lap balance and keeps the separate old final-sector mark', () => {
  const legacy = readHistory({ finishRemaining: 1500 })
  const least = history => tables(history).find(table => table.title === 'Least Time Left')
  assert.equal(playerMark(least(legacy).board), null)

  const first = updateHistory(legacy, undefined, lap({ splits: [] }), budgets, firstDay)
  assert.equal(playerMark(least(first).board), 42500)
  assert.deepEqual(first.sectors, [])
  assert.equal(first.finishRemaining, 1500)
  const exact = updateHistory(first, 74500, lap({ time: 117000, splits: [31000, 52500, 76600, 94800] }), budgets, firstDay)
  assert.equal(playerMark(least(exact).board), 0)
  assert.equal(least(exact).format(0), '0.000 s')
  assert.equal(exact.finishRemaining, 1500)
  assert.deepEqual(exact.sectors, [31000, 21500, 24100, 18200, 22200])
})

test('only the daily records reset overnight and the last two races still count toward lap records', () => {
  const first = updateHistory(empty(), undefined, lap(), budgets, firstDay)
  const second = updateHistory(first, 74500, lap({
    time: 74100, score: 900, splits: [20200, 33000, 44000, 59000], finishKmh: 153.6, clean: false, drift: true, streak: 4,
  }), budgets, firstDay)
  assert.deepEqual(marks(second), [
    74100, 1200, 74500, 74100, 4, 42500, 154, 154, 400, 400, null, 20200, 12800, 11000, 13800, 14500,
  ])
  assert.deepEqual(marks(second, secondDay).slice(0, 2), [null, null])
  const previous = structuredClone(second)
  const third = updateHistory(second, 74100, lap({
    time: 78000, score: 500, splits: [20800, 34700, 46200, 59500], finishKmh: 99,
  }), budgets, secondDay)
  assert.deepEqual(second, previous)
  assert.deepEqual(marks(third, secondDay), [
    78000, 500, 74500, 74100, 4, 39000, 154, 154, 400, 400, 75533, 20200, 12800, 11000, 13300, 14500,
  ])
  assert.deepEqual(third.recent, [74100, 78000])
  const daily = tables(third, second, secondDay).slice(0, 2)
  assert.deepEqual(daily.map(({ board }) => playerMark(board, 'before')), [null, null])
  assert.deepEqual(daily.map(({ board }) => playerMark(board)), [78000, 500])
  assert.equal(playerMark(tables(third, second, secondDay)[5].board, 'before'), 42500)
})

test('identical successive finishes count, while missing conditions stay unranked', () => {
  const first = updateHistory(empty(), undefined, lap({ clean: true, untouched: false, streak: 0 }), budgets, firstDay)
  const again = updateHistory(first, 74500, lap({ clean: false, untouched: false, streak: 0 }), budgets, firstDay)
  assert.deepEqual(marks(again).slice(2, 11), [null, null, null, 42500, 112, null, 0, null, null])
  assert.deepEqual(tables(again, first)[8].board.before.at(-1), { ...driver, player: true, value: null })
  assert.equal(tables(again, first)[8].board.after[0].player, true)
})

test('old and damaged saves cannot invent daily, sector or consecutive-lap records', () => {
  assert.deepEqual(readHistory({ time: 60000, score: 2500 }), empty())
  for (const corrupt of [null, true, 'broken', [], 42]) assert.deepEqual(readHistory(corrupt), empty())
  const good = updateHistory(empty(), undefined, lap(), budgets, firstDay)
  assert.deepEqual(readHistory(JSON.parse(JSON.stringify(good))), good)
  const fromDisk = readHistory({
    ...good, today: { day: '2026-02-31', time: 1, score: 900 },
    recent: [80000, 'bad', 90000], sectors: [500, -3, Infinity, '0', 480],
    finishKmh: -5, clean: NaN, untouched: 0.1, streak: Infinity,
  })
  assert.deepEqual(fromDisk.recent, [90000])
  assert.deepEqual(marks(fromDisk), [null, null, null, null, null, 42500, null, null, null, null, null, 500, null, null, null, 480])
  assert.deepEqual(readHistory({ recent: [20000, false] }).recent, [])
  const badSplits = updateHistory(empty(), undefined, lap({ splits: [1000, 500, 2000, 3000] }), budgets, firstDay)
  assert.deepEqual(marks(badSplits).slice(10), [null, null, null, null, null, null])
})

test('all track tables start with ten plausible marks and several different targets to beat', () => {
  for (const { board, title } of tables(empty())) {
    const values = board.after.filter(row => !row.player).map(row => row.value)
    assert.equal(values.length, 10)
    assert.ok(values.every(value => Number.isSafeInteger(value) && value > 0), title)
    assert.ok(new Set(values).size >= 5, title)
  }
})

test('rivals have repeatable daily values within their all-time records and no rows on another track', () => {
  const historic = new Map(trackOpponents(track).map(row => [row.plate, row]))
  const today = tables(empty()).slice(0, 2), tomorrow = tables(empty(), undefined, secondDay).slice(0, 2)
  assert.deepEqual(today.map(table => table.board), tables(empty()).slice(0, 2).map(table => table.board))
  assert.notDeepEqual(today[0].board, tomorrow[0].board)
  for (const list of [today, tomorrow]) {
    assert.ok(list[0].board.after.filter(row => !row.player).every(row => row.value >= historic.get(row.plate).time))
    assert.ok(list[1].board.after.filter(row => !row.player).every(row => row.value <= historic.get(row.plate).score))
  }
  const other = extraPages('future-track', driver, empty(), undefined, [20, 20], firstDay)
  for (const { board } of other.flatMap(page => page.tables)) {
    assert.deepEqual(board.after, [{ ...driver, player: true, value: null }])
  }
})
