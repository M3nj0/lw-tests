import { below, paceForTrack, spareMilliseconds, trackOpponents, type Board, type Driver, type Records } from './score.ts'
import { duration, points } from './score-show.ts'
import { detail } from './random.ts'

const records = [
  'clean', 'untouched', 'streak', 'finishRemaining', 'lapRemaining', 'finishKmh',
  'driftKmh', 'consistency', 'improvement', 'average',
] as const

type RecordName = typeof records[number]
type DailyRecords = { day: string; time?: number; score?: number }

export type TrackHistory = Partial<Record<RecordName, number>> & {
  today?: DailyRecords
  sectors: (number | null)[]
  recent: number[]
}

export type MenuPage = {
  title: string
  daily?: boolean
  tables: { title: string; board: Board; format: (value: number) => string }[]
}

type Run = {
  time: number
  score: number
  splits: number[]
  finishKmh: number
  clean: boolean
  untouched: boolean
  streak: number
  drift: boolean
}

const object = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const mark = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
const faster = (saved: number | null | undefined, time: number) => Math.min(saved ?? time, time)
const higher = (saved: number | undefined, value: number) => Math.max(saved ?? value, value)

function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function readHistory(raw: unknown): TrackHistory {
  const stored = object(raw), daily = object(stored.today)
  const history: TrackHistory = { sectors: [], recent: [] }
  if (isDay(daily.day)) {
    const time = mark(daily.time), score = mark(daily.score)
    if (time !== undefined || score !== undefined) history.today = { day: daily.day, time, score }
  }
  for (const key of records) {
    const value = mark(stored[key])
    if (value !== undefined) history[key] = value
  }
  if (Array.isArray(stored.sectors)) history.sectors = Array.from(stored.sectors, value => mark(value) ?? null)
  if (Array.isArray(stored.recent)) {
    // A corrupt lap breaks the sequence. Keep only the usable suffix.
    for (const value of stored.recent.slice(-2)) {
      const time = mark(value)
      if (time === undefined) history.recent.length = 0
      else history.recent.push(time)
    }
  }
  return history
}

function sectorTimes(splits: readonly number[], time: number, sectors: number) {
  if (splits.length + 1 !== sectors) return
  const times = []
  let last = 0
  for (const split of [...splits, time]) {
    if (mark(split) === undefined || last > split) return
    times.push(split - last)
    last = split
  }
  return times
}

export function updateHistory(old: TrackHistory, previousBest: number | undefined, run: Run,
  budgets: readonly number[], day: string): TrackHistory {
  const time = mark(run.time)
  if (time === undefined) return old
  const daily = old.today?.day === day ? old.today : undefined
  const score = mark(run.score)
  const recent = old.recent.slice(-2)
  const history: TrackHistory = {
    ...old,
    today: { day, time: faster(daily?.time, time), score: score === undefined ? daily?.score : higher(daily?.score, score) },
    recent: [...recent, time].slice(-2),
  }
  if (run.untouched) history.untouched = faster(old.untouched, time)
  if (run.clean && run.untouched) history.clean = faster(old.clean, time)
  const streak = mark(run.streak)
  if (streak) history.streak = higher(old.streak, streak)
  const kmh = mark(Math.round(run.finishKmh))
  if (kmh !== undefined) {
    history.finishKmh = higher(old.finishKmh, kmh)
    if (run.drift) history.driftKmh = higher(old.driftKmh, kmh)
  }
  const last = recent.at(-1), best = mark(previousBest)
  if (last !== undefined) history.consistency = faster(old.consistency, Math.abs(time - last))
  if (best !== undefined && time < best) history.improvement = higher(old.improvement, best - time)
  if (recent.length === 2) history.average = faster(old.average, Math.round((recent[0] + recent[1] + time) / 3))

  const left = mark(spareMilliseconds(budgets, time))
  if (budgets.some(seconds => seconds > 0) && left !== undefined) history.lapRemaining = faster(old.lapRemaining, left)
  const sectors = sectorTimes(run.splits, time, budgets.length)
  if (sectors) history.sectors = sectors.map((spent, i) => faster(old.sectors[i], spent))
  return history
}

type ReadMark = (history: TrackHistory) => number | null | undefined
const speed = (kmh: number) => `${kmh} km/h`
const seconds = (ms: number) => `${(ms / 1000).toFixed(3)} s`

export function extraPages(track: string, driver: Driver, current: TrackHistory, previous: TrackHistory | undefined,
  budgets: readonly number[], day: string, pace?: Records & { history: TrackHistory }): MenuPage[] {
  const opponents = trackOpponents(track, pace)
  const seed = pace?.history ?? readHistory(undefined)
  const defaultPace = paceForTrack(track)
  const lap = pace?.time || defaultPace.time
  const score = pace?.score || defaultPace.score
  const dayNumber = Math.floor(Date.parse(day) / 86400000) || 0
  const dailyTime: ReadMark = history => history.today?.day === day ? history.today.time : undefined
  const dailyScore: ReadMark = history => history.today?.day === day ? history.today.score : undefined
  const before = previous ?? current
  let category = 0

  function table(title: string, value: ReadMark, fallback: number, step: number, format = duration, gap = 1) {
    // Keep a stable order within each discipline. Daily marks follow the
    // all-time order so no rival beats its own personal record for the day.
    const salt = category++
    const target = value(seed) ?? fallback
    const order = Math.sign(step)
    const rows = opponents.map((driver, i) => ({ driver, key: salt === 0 ? driver.time :
      salt === 1 ? -driver.score : detail(1, i, salt) })).sort((a, b) => a.key - b.key)
      .map(({ driver }, i) => ({
        nickname: driver.nickname, plate: driver.plate, player: false,
        value: step < 0 ? below(target || fallback, i) : target + gap + i * step,
      }))
    function rank(saved: number | null | undefined): Board['before'] {
      const entries: Board['before'] = [...rows, { ...driver, value: saved ?? null, player: true }]
      return entries.sort((a, b) => a.value === null ? 1 : b.value === null ? -1 : order * (a.value - b.value))
    }
    return { title, board: { before: rank(value(before)), after: rank(value(current)) }, format }
  }

  const timeToday = lap + 200 + Math.floor(detail(1, dayNumber, 0) * 950)
  const scoreToday = Math.max(1, score - 5 - Math.floor(detail(1, dayNumber, 1) * score * .05))
  const pages = [
    { title: 'Today', daily: true, tables: [
      table('Best Time Today', dailyTime, timeToday, 2400, duration, 100),
      table('Top Score Today', dailyScore, scoreToday, -1, points),
    ] },
    { title: 'Clean Driving', tables: [
      table('Clean Run', row => row.clean, lap + 1800, 2100, duration, 100),
      table('No Contact', row => row.untouched, lap + 900, 2100, duration, 100),
    ] },
    { title: 'Precision', tables: [
      table('Perfect Shift Streak', row => row.streak, 11, -1, points),
      ...(budgets.some(credit => credit > 0) ? [table('Least Time Left', row => row.lapRemaining, 3200, 580, seconds, 50)] : []),
    ] },
    { title: 'Finish Speed', tables: [
      table('Finish Speed', row => row.finishKmh, 112, -1, speed),
      table('Drift Finish Speed', row => row.driftKmh, 85, -1, speed),
    ] },
    { title: 'Lap Comparison', tables: [
      table('Closest Laps', row => row.consistency, 1200, 410, seconds, 50),
      table('Biggest Time Gain', row => row.improvement, 1650, -1, seconds),
    ] },
  ]

  const total = budgets.reduce((sum, budget) => sum + budget, 0)
  const weights = total ? budgets : Array(budgets.length || current.sectors.length).fill(1) as number[]
  const sectors = weights.map((budget, i) => table(`Sector ${i + 1}`, row => row.sectors[i],
    Math.round(lap * budget / (total || weights.length)), total ? Math.round(budget * 18) : 350, duration, 50))
  const average = table('Three-Lap Average', row => row.average, lap + 2100, 2100, duration, 100)
  pages.push({ title: 'Lap Pace', tables: [average, ...sectors.slice(0, 1)] })
  for (let i = 1; i < sectors.length; i += 2) {
    pages.push({ title: 'Sector Times', tables: sectors.slice(i, i + 2) })
  }
  return pages
}
