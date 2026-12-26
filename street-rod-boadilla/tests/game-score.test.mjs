import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { raceScore } from '../src/game/score.ts'
import { createHarm } from '../src/game/damage.ts'

const driver = { nickname: 'Driver', plate: 'X' }
const finish = (score, elapsed = 70) => score.finish(driver, undefined, elapsed, [32, 21, 24, 19, 21]).summary

test('all seven grades contribute in order, and saved seconds include every sector', () => {
  const marks = ['perfect', 'excellent', 'great', 'good', 'okay', 'poor', 'horrible']
  const values = marks.map(grade => {
    const score = raceScore()
    score.shift(grade)
    return finish(score).lines.find(line => line.label === 'Shifts').points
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

test('fractional checkpoint credits award each full banked second once at the finish', () => {
  const budgets = JSON.parse(readFileSync('public/tracks/index.json', 'utf8')).tracks[0].race.seconds
  const spare = elapsed => raceScore().finish(driver, undefined, elapsed, budgets).summary.lines.find(line => line.label === 'Spare time').points
  assert.equal(spare(77.527), 0)
  assert.equal(spare(74.527), 3)
  assert.equal(spare(74.528), 2)
})

test('one penalty per continuous excursion, even if a recovery erases the warning in the same tick', () => {
  const score = raceScore()
  for (let i = 0; i < 240; i++) score.road({ warning: true }, false)
  score.road({ warning: false }, true)
  score.road({ warning: false }, false)
  score.road({ warning: false }, true)
  score.road({ warning: true }, false)
  score.road({ warning: false }, false)
  for (let i = 0; i < 4; i++) score.shift('perfect')
  const result = finish(score)
  assert.equal(result.lines.find(line => line.label === 'Off track').points, -750)
  assert.deepEqual(result.bonuses, [])
  assert.equal(result.total, 800 + 400 + 47 - 750)
  for (let i = 0; i < 5; i++) score.shift('horrible')
  assert.equal(finish(score, 116).total, 1)
})

test('a penalty cannot erase the finish awards or leave a hidden debt in the tally', () => {
  const score = raceScore()
  for (let i = 0; i < 7; i++) score.shift('horrible')
  score.road({ warning: true }, false)
  score.driftFinish()
  const result = finish(score, 85)
  assert.equal(result.total, 350 + 32)
  let running = 0
  for (const line of result.lines) {
    running += line.points
    assert.ok(running >= 0)
  }
  assert.equal(running, result.total)
})

test('clean driving and shift quality outweigh a faster time, with a fixed handbrake finish award', () => {
  const slower = raceScore(), fast = raceScore()
  slower.shift('excellent')
  fast.shift('okay')
  fast.road({ warning: false }, false, 1, 1)
  fast.road({ warning: false }, false, 1, 1)
  fast.road({ warning: true }, false, 2, 1)
  fast.road({ warning: true }, false, 3, 1)
  assert.equal(finish(fast).lines[1].points, 200)
  assert.ok(finish(slower, 89).total > finish(fast, 60).total)
  const plain = finish(slower, 89)
  slower.driftFinish()
  assert.equal(finish(slower, 89).total, plain.total + 350 * 2)
})

test('only an undamaged engine earns its finish award', () => {
  const intact = { damage: 0, cylinders: 4, failures: 0, engineFailed: false, harm: { dead: false } }
  for (const change of [{}, { damage: .00001 }, { cylinders: 3 }, { failures: 1 }, { engineFailed: true }, { harm: { dead: true } }, { harm: { steaming: .1 } }]) {
    const run = raceScore()
    run.engine({ ...intact, ...change })
    const result = finish(run)
    const expected = Object.keys(change).length ? 0 : 100
    assert.equal(result.lines.find(line => line.label === 'Engine intact')?.points ?? 0, expected)
    assert.equal(result.total, (500 + 47 + expected) * 2)
  }
})

test('bodywork retains a shrinking pool for actual damage and never charges the same part twice', () => {
  const run = raceScore(), harm = createHarm()
  function remaining() {
    run.bodywork(harm)
    return finish(run).lines.find(line => line.label === 'Bodywork').points
  }
  assert.equal(remaining(), 300)
  harm.parts.doorLeft.state = 'loose'
  const loose = remaining()
  assert.ok(loose < 300)
  assert.equal(remaining(), loose)
  harm.parts.doorLeft.state = 'gone'
  const gone = remaining()
  assert.ok(gone < loose)
  harm.dents.push({ depth: .12 })
  harm.dentCount++
  harm.noseCrush = .02
  harm.lamps[0] = 'broken'
  harm.panes[0].burst = true
  assert.ok(remaining() < gone)
  harm.dentCount = 64
  assert.equal(remaining(), 0)
  assert.equal(finish(run).total, (500 + 47) * 2)
})

test('record attempts report the longest perfect streak and separate penalties from collisions', () => {
  const run = raceScore()
  for (const grade of ['perfect', 'perfect', 'poor', 'perfect']) run.shift(grade)
  run.road({ warning: true }, false)
  run.driftFinish()
  assert.deepEqual(run.stats(), { clean: false, untouched: true, streak: 2, drift: true })
  run.road({ warning: false }, false, 1, 1)
  assert.equal(run.stats().untouched, false)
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
