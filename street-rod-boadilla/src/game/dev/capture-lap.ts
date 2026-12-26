import type { RaceResult } from '../race-hud.ts'

const endpoint = (track?: string) => '/__street-rod/calibration' + (track === 'track-2' ? '/track-2' : '')

async function calibrationStatus(send: typeof fetch, track?: string) {
  try {
    const ready = await send(endpoint(track), { cache: 'no-store', mode: 'same-origin' })
    return ready.status === 200 ? ready : undefined
  } catch { return undefined }
}

export async function calibrationArmed(send = fetch) {
  return !!await calibrationStatus(send)
}

export async function unlimitedCalibration(send = fetch, track?: string) {
  const ready = await calibrationStatus(send, track)
  return ready?.headers.get('X-Calibration-Clock') === 'unlimited'
}

export async function captureLap(manual: boolean, track: string, result: RaceResult, send = fetch) {
  if (!manual || result.outcome !== 'finish') return
  const { splits, elapsed } = result
  try {
    if (!await calibrationStatus(send, track)) return
    await send(endpoint(track), {
      method: 'POST', mode: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track, splits, elapsed }),
    })
  } catch {
    // The local timing tool is optional. Losing it must never affect the result.
  }
}
