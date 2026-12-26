import test from 'node:test'
import assert from 'node:assert/strict'
import { calibrationArmed, unlimitedCalibration, captureLap } from '../src/game/dev/capture-lap.ts'

const track = 'track-1-v1-draft'
const splits = [17.02246, 34.844, 47.15, 63.091]
const elapsed = 79.9352
const result = { outcome: 'finish', splits, elapsed, distance: 2300, topSpeed: 50 }

test('only an armed calibration receives the manual finish and the exact four crossings', async () => {
  const calls = []
  let status = 204
  const send = async (url, options) => {
    calls.push({ url, options })
    return { status }
  }
  await captureLap(false, track, result, send)
  await captureLap(true, track, { ...result, outcome: 'timeout' }, send)
  assert.equal(calls.length, 0)
  await captureLap(true, track, result, send)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].options.body, undefined)
  status = 200
  await captureLap(true, track, result, send)
  assert.equal(calls.length, 3)
  const { url, options } = calls.at(-1)
  assert.equal(url, '/__street-rod/calibration')
  assert.equal(options.method, 'POST')
  assert.deepEqual(JSON.parse(options.body), { track, splits, elapsed })
})

test('only an armed development server requests timing data', async () => {
  assert.equal(await calibrationArmed(async () => ({ status: 200 })), true)
  assert.equal(await calibrationArmed(async () => ({ status: 204 })), false)
  assert.equal(await calibrationArmed(async () => { throw Error('Offline') }), false)
})

test('the infinite clock needs an armed server and an explicit opt-in', async () => {
  const headers = new Headers({ 'X-Calibration-Clock': 'unlimited' })
  assert.equal(await unlimitedCalibration(async () => ({ status: 200, headers })), true)
  assert.equal(await unlimitedCalibration(async () => ({ status: 200, headers: new Headers() })), false)
  assert.equal(await unlimitedCalibration(async () => ({ status: 204, headers })), false)
  assert.equal(await unlimitedCalibration(async () => { throw Error('Offline') }), false)
})

test('an unavailable dev server cannot interrupt the finish', async () => {
  await captureLap(true, track, result, async () => { throw Error('Offline') })
})

test('Track 2 checks and posts to its own local recording slot', async () => {
  const calls = []
  await captureLap(true, 'track-2', result, async (url, options) => {
    calls.push(url)
    return { status: 200 }
  })
  assert.deepEqual(calls, Array(2).fill('/__street-rod/calibration/track-2'))
})
