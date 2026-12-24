const musicLevel = .18

export function raceMusic(url: string, signal: AbortSignal) {
  let audio: HTMLAudioElement | undefined
  let source: MediaElementAudioSourceNode | undefined
  let gain: GainNode | undefined
  let volume = 1

  function applyVolume() {
    if (gain) gain.gain.value = musicLevel * volume
  }

  function prepare() {
    if (signal.aborted) return
    if (audio) return audio
    try {
      const track = new Audio(url)
      track.loop = true
      return audio = track
    } catch {
      return
    }
  }

  function pause() {
    if (gain) gain.gain.value = 0
    audio?.pause()
  }

  function stop() {
    pause()
    if (audio) audio.currentTime = 0
  }

  signal.addEventListener('abort', () => {
    stop()
    source?.disconnect()
    gain?.disconnect()
    audio?.removeAttribute('src')
    audio?.load()
    audio = source = gain = undefined
  }, { once: true })

  return {
    prepare,
    setVolume(level: number) {
      volume = Math.max(0, Math.min(1, level))
      applyVolume()
    },
    play(context: AudioContext | undefined) {
      if (!context) return
      const track = prepare()
      if (!track) return
      if (!gain) {
        try {
          const output = context.createGain()
          const input = context.createMediaElementSource(track)
          input.connect(output)
          output.connect(context.destination)
          source = input
          gain = output
        } catch {
          return
        }
      }
      applyVolume()
      if (track.paused) void track.play().catch(() => {})
    },
    pause,
    stop,
  }
}
