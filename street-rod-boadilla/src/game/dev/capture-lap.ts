import type { RaceResult } from '../race-hud.ts'

const endpoint = '/__street-rod/calibration'

async function calibrationStatus(send: typeof fetch) {
  try {
    const ready = await send(endpoint, { cache: 'no-store', mode: 'same-origin' })
    return ready.status === 200 ? ready : undefined
  } catch { return undefined }
}

export async function calibrationArmed(send = fetch) {
  return !!await calibrationStatus(send)
}

export async function unlimitedCalibration(send = fetch) {
  const ready = await calibrationStatus(send)
  return ready?.headers.get('X-Calibration-Clock') === 'unlimited'
}

export async function captureLap(manual: boolean, track: string, result: RaceResult, send = fetch) {
  if (!manual || result.outcome !== 'finish') return
  const { splits, elapsed } = result
  try {
    if (!await calibrationArmed(send)) return
    await send(endpoint, {
      method: 'POST', mode: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track, splits, elapsed }),
    })
  } catch {
    // The local timing tool is optional. Losing it must never affect the result.
  }
}
