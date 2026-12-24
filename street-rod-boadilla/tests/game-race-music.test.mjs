import assert from 'node:assert/strict'
import test from 'node:test'
import { raceMusic } from '../src/game/race-music.ts'

test('race music loads silently and starts audibly on selection, then preserves or resets its playhead', async () => {
  const original = globalThis.Audio
  const level = { value: 1 }
  const playbacks = []
  let audio, disconnects = 0
  const context = {
    createMediaElementSource: () => ({ connect() {}, disconnect() { disconnects++ } }),
    createGain: () => ({ gain: level, connect() {}, disconnect() { disconnects++ } }),
  }
  globalThis.Audio = class {
    constructor(url) {
      audio = this
      this.url = url
      this.paused = true
      this.currentTime = 0
    }
    play() {
      this.paused = false
      playbacks.push({ level: level.value, position: this.currentTime })
      return Promise.resolve()
    }
    pause() { this.paused = true }
    removeAttribute() {}
    load() {}
  }

  const owner = new AbortController()
  try {
    const music = raceMusic('cover.mp3', owner.signal)
    music.play(undefined)
    assert.equal(audio, undefined)

    music.prepare()
    assert.equal(audio.url, 'cover.mp3')
    assert.equal(audio.loop, true)
    assert.deepEqual(playbacks, [])
    const track = audio
    music.prepare()
    assert.equal(audio, track)

    music.play(context)
    assert.equal(audio.paused, false)
    assert.equal(playbacks.length, 1)
    assert.ok(playbacks[0].level > 0 && playbacks[0].level < .4)
    assert.equal(playbacks[0].position, 0)
    audio.currentTime = .75
    await Promise.resolve()
    music.play(context)
    assert.equal(playbacks.length, 1)
    assert.equal(audio.currentTime, .75)
    music.pause()
    assert.equal(level.value, 0)
    assert.equal(audio.currentTime, .75)
    music.play(context)
    assert.equal(playbacks.at(-1).position, .75)

    music.stop()
    assert.equal(audio.paused, true)
    assert.equal(audio.currentTime, 0)
    music.play(context)
    assert.equal(playbacks.at(-1).position, 0)
    assert.equal(audio, track)

    owner.abort()
    assert.equal(disconnects, 2)
    assert.equal(audio.paused, true)
    assert.equal(audio.currentTime, 0)
  } finally {
    owner.abort()
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  }
})

test('race music volume scales its default level and applies immediately', () => {
  const original = globalThis.Audio
  const owner = new AbortController()
  let gain
  globalThis.Audio = class {
    paused = true
    currentTime = 0
    play() { this.paused = false; return Promise.resolve() }
    pause() { this.paused = true }
    removeAttribute() {}
    load() {}
  }
  const music = raceMusic('cover.mp3', owner.signal)
  const context = {
    createMediaElementSource: () => ({ connect() {}, disconnect() {} }),
    createGain: () => ({ gain: gain = { value: 0 }, connect() {}, disconnect() {} }),
  }
  try {
    music.prepare()
    music.setVolume(.4)
    music.play(context)
    assert.equal(gain.value, .072)
    music.setVolume(0)
    assert.equal(gain.value, 0)
  } finally {
    owner.abort()
    if (original === undefined) delete globalThis.Audio
    else globalThis.Audio = original
  }
})
