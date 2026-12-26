import type { ShiftGrade } from './shift-grade.ts'
import type { Drive } from './course.ts'
import type { Harm } from './damage.ts'
import type { MenuPage } from './track-records.ts'

export type Driver = { nickname: string; plate: string }
type Entry = Driver & { value: number | null; player: boolean }
export type Board = { before: Entry[]; after: Entry[] }
export type Records = { time: number; score: number }
export type Standings = { times: Entry[]; scores: Entry[] }
export type ScoreSummary = {
  pages?: MenuPage[]
  lines: { label: string; points: number }[]
  bonuses: { label: string; factor: number }[]
  total: number
  times: Board
  scores: Board
}

// Driver names from the 2024 Rally Finland entry list. Plates and results are fictional.
const opponents = [
  { nickname: 'Roope Korhonen', plate: 'ROO-027' },
  { nickname: 'Hikaru Kogure', plate: 'HK-044' },
  { nickname: 'Jan Solans', plate: 'SOL-023' },
  { nickname: 'Robert Virves', plate: 'RV-028' },
  { nickname: 'Yuki Yamamoto', plate: 'YUKI-37' },
  { nickname: 'Mikko Heikkilä', plate: 'MH-032' },
  { nickname: 'Benjamin Korhola', plate: 'BK-043' },
  { nickname: 'Juhana Raitanen', plate: 'JR-046' },
  { nickname: 'Anssi Rytkönen', plate: 'AR-047' },
  { nickname: 'Tatu Nukki', plate: 'TATU-5' },
]

// The list is ordered by lap time. Vary the points order independently.
const scoreRanks = [1, 0, 3, 2, 5, 6, 4, 8, 7, 9]
export const defaultPace = { time: 86000, score: 1200 }

// Round each target independently so a lower daily target can never
// overtake the same driver's all-time mark through rounding.
export function below(target: number, rank: number) {
  const best = target - 1
  return Math.max(0, Math.min(best - rank, Math.round(best * (10 - rank) / 10)))
}

export function paceForTrack(track: string) {
  return track === 'track-2' ? { time: 76000, score: 1100 } : defaultPace
}

export function trackOpponents(track: string, pace: Records = paceForTrack(track)) {
  if (track !== 'track-1-v1-draft' && track !== 'track-2') return []
  const time = pace.time || defaultPace.time, score = pace.score || defaultPace.score
  const gap = Math.max(1, Math.min(2400, Math.floor((116000 - time) / opponents.length)))
  return opponents.map((driver, i) => ({
    ...driver, time: time + 100 + i * gap,
    score: below(score, scoreRanks[i]),
  }))
}

export function raceStandings(track: string, driver?: Driver, records?: Records, pace?: Records): Standings {
  function rank(key: keyof Records) {
    const rows: Entry[] = trackOpponents(track, pace).map(row => ({ nickname: row.nickname, plate: row.plate, value: row[key], player: false }))
    if (driver) rows.push({ nickname: driver.nickname, plate: driver.plate, value: records?.[key] ?? null, player: true })
    return rows.sort((a, b) => a.value === null ? 1 : b.value === null ? -1
      : key === 'time' ? a.value - b.value : b.value - a.value)
  }
  return { times: rank('time'), scores: rank('score') }
}

const points: Record<ShiftGrade, number> = {
  perfect: 200, excellent: 140, great: 100, good: 65, okay: 25, poor: -40, horrible: -100,
}

// Round the whole clock once, to the same precision as the recorded finish.
export function spareMilliseconds(budgets: readonly number[], time: number) {
  const total = budgets.reduce((sum, seconds) => sum + seconds, 0)
  return Math.max(0, Math.round(total * 1000) - time)
}

export function raceScore() {
  let streak = 0, longest = 0
  let body: number | undefined
  let shifts = 0, excursions = 0, outside = false
  let contacts = 0, drift = false, intact = false
  const dirty = new Set<number>()
  return {
    shift(grade: ShiftGrade) {
      shifts += points[grade]
      streak = grade === 'perfect' ? streak + 1 : 0
      longest = Math.max(longest, streak)
    },
    stats() { return { clean: !excursions, untouched: !contacts, streak: longest, drift } },
    driftFinish() { drift = true },
    bodywork(harm: Harm) {
      // The damage model keeps the latest 64 dents. Even the smallest
      // deductions exhaust the pool before an old dent can fall off the list.
      let lost = 5 * harm.dentCount + 200 * (harm.noseCrush + harm.tailCrush + harm.roofLeft + harm.roofRight)
      for (const dent of harm.dents) lost += 100 * dent.depth
      for (const pane of harm.panes) lost += pane.burst ? 25 : 15 * pane.crack
      for (const lamp of harm.lamps) lost += lamp === 'whole' ? 0 : lamp === 'cracked' ? 5 : 12
      for (const [id, part] of Object.entries(harm.parts)) {
        if (id === 'exhaust' || part.state === 'fixed') continue
        const cost = id.startsWith('mirror') || id === 'plate' || id === 'grille' ? 10 : 30
        lost += part.state === 'gone' ? cost : cost / 2
      }
      body = Math.max(0, 300 - Math.ceil(lost))
    },
    engine({ damage, engineFailed, failures, cylinders, harm }: Pick<Drive, 'damage' | 'engineFailed' | 'failures' | 'cylinders' | 'harm'>) {
      intact = damage === 0 && !engineFailed && !failures && cylinders === 4 && !harm.dead && !harm.steaming
    },
    road({ warning: offTrack }: { readonly warning: boolean }, recovered: boolean, sector = 0, contactCount = 0) {
      if (offTrack || recovered || contactCount > contacts) dirty.add(sector)
      contacts = contactCount
      // Short departures are legal. A return to the road can clear the warning on the very tick it was due.
      if (!outside && (offTrack || recovered)) excursions++
      outside = offTrack && !recovered
    },
    finish(driver: Driver, old: Records | undefined, elapsed: number, budgets: readonly number[], track = 'track-1-v1-draft', pace?: Records) {
      const time = Math.round(elapsed * 1000)
      const timePoints = Math.floor(spareMilliseconds(budgets, time) / 1000)
      const sectors = Math.max(0, budgets.length - dirty.size) * 100
      // Settle driving deductions before the finish awards. Each displayed
      // deduction is the amount actually removed from the running score.
      const lines = [{ label: 'Clean sectors', points: sectors }]
      const shiftLine = { label: 'Shifts', points: Math.max(-sectors, shifts) }
      if (shifts >= 0) lines.unshift(shiftLine)
      else lines.push(shiftLine)
      if (excursions) lines.push({ label: 'Off track', points: -Math.min(250 * excursions, sectors + shiftLine.points) })
      if (budgets.some(seconds => seconds > 0)) lines.push({ label: 'Spare time', points: timePoints })
      if (intact) lines.push({ label: 'Engine intact', points: 100 })
      if (body !== undefined) lines.push({ label: 'Bodywork', points: body })
      if (drift) lines.push({ label: 'Drift finish', points: 350 })
      const bonuses: ScoreSummary['bonuses'] = []
      if (!excursions) bonuses.push({ label: 'Clean run', factor: 2 })
      const base = lines.reduce((sum, line) => sum + line.points, 0)
      const total = Math.max(0, bonuses.reduce((sum, bonus) => sum * bonus.factor, base))
      const records = {
        time: Math.min(old?.time ?? time, time), score: Math.max(old?.score ?? 0, total),
      }
      const before = raceStandings(track, driver, old, pace), after = raceStandings(track, driver, records, pace)
      const summary: ScoreSummary = {
        lines, bonuses, total,
        times: { before: before.times, after: after.times },
        scores: { before: before.scores, after: after.scores },
      }
      return { records, summary }
    },
  }
}
