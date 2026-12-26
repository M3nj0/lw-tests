import type { RaceResult } from '../race-hud.ts'

const endpoint = '/__street-rod/calibration'

export async function captureLap(manual: boolean, track: string, result: RaceResult, send = fetch) {
  if (!manual || result.outcome !== 'finish') return
  const { splits, elapsed } = result
  try {
    const ready = await send(endpoint, { cache: 'no-store', mode: 'same-origin' })
    if (ready.status !== 200) return
    await send(endpoint, {
      method: 'POST', mode: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track, splits, elapsed }),
    })
  } catch {
    // The local timing tool is optional. Losing it must never affect the result.
  }
}
