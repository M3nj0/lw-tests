import assert from 'node:assert/strict'
import test from 'node:test'
import { raceScore } from '../src/game/score.ts'

const driver = { nickname: 'Driver', plate: 'X' }
const finish = (score, elapsed = 70) => score.finish(driver, undefined, elapsed, [32, 21, 24, 19, 21]).summary

test('all seven grades contribute in order, and saved seconds include every sector', () => {
  const marks = ['perfect', 'excellent', 'great', 'good', 'okay', 'poor', 'horrible']
  const values = marks.map(grade => {
    const score = raceScore()
    score.shift(grade)
    return finish(score).lines[0].points
  })
  assert.deepEqual(values, [200, 140, 100, 65, 25, -40, -100])
  const score = raceScore()
  score.shift('perfect')
  score.shift('poor')
  const result = finish(score, 70.5)
  assert.deepEqual(result.lines.map(line => line.points), [160, 500, 46])
  assert.equal(result.total, (160 + 500 + 46) * 2)
  assert.deepEqual(result.bonuses, [{ label: 'Clean run', factor: 2 }])
})

test('one penalty per continuous excursion, even if a recovery erases the warning in the same tick', () => {
  const score = raceScore()
  for (let i = 0; i < 240; i++) score.road(true, false)
  score.road(false, true)
  score.road(false, false)
  score.road(false, true)
  score.road(true, false)
  score.road(false, false)
  for (let i = 0; i < 4; i++) score.shift('perfect')
  const result = finish(score)
  assert.equal(result.lines[3].points, -750)
  assert.deepEqual(result.bonuses, [])
  assert.equal(result.total, 800 + 400 + 47 - 750)
  for (let i = 0; i < 5; i++) score.shift('horrible')
  assert.equal(finish(score, 116).total, 0)
})

test('clean driving and shift quality outweigh a faster time, with a fixed handbrake finish award', () => {
  const slower = raceScore(), fast = raceScore()
  slower.shift('excellent')
  fast.shift('okay')
  fast.road(false, false, 1, 1)
  fast.road(false, false, 1, 1)
  fast.road(true, false, 2, 1)
  fast.road(true, false, 3, 1)
  assert.equal(finish(fast).lines[1].points, 200)
  assert.ok(finish(slower, 89).total > finish(fast, 60).total)
  const plain = finish(slower, 89)
  slower.driftFinish()
  assert.equal(finish(slower, 89).total, plain.total + 350 * 2)
})

test('both boards have stable opponents and independently rank the new arrival', () => {
  const score = raceScore()
  score.shift('perfect')
  const { times, scores } = finish(score, 65)
  for (const [board, sign] of [[times, 1], [scores, -1]]) {
    const rivals = board.before.slice(0, -1)
    assert.equal(new Set(rivals.map(row => row.nickname)).size, 10)
    assert.deepEqual(board.after.filter(row => !row.player), rivals)
    assert.ok(board.after.findIndex(row => row.player) < 10)
    assert.ok(board.after.every((row, i, rows) => !i || sign * (row.value - rows[i - 1].value) >= 0))
  }
})
