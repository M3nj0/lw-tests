import { trackOpponents, type Board, type Driver } from './score.ts'
import { duration, points } from './score-show.ts'

const records = [
  'clean', 'untouched', 'streak', 'finishRemaining', 'finishKmh',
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

  const sectors = sectorTimes(run.splits, time, budgets.length)
  if (sectors) {
    const left = Math.max(0, Math.round(budgets[budgets.length - 1] * 1000) - sectors[sectors.length - 1])
    if (mark(left) !== undefined) history.finishRemaining = faster(old.finishRemaining, left)
    history.sectors = sectors.map((spent, i) => faster(old.sectors[i], spent))
  }
  return history
}

type Opponent = ReturnType<typeof trackOpponents>[number]
type ReadMark = (history: TrackHistory) => number | null | undefined
type RivalMark = (opponent: Opponent, index: number) => number

const variation = (index: number, salt: number, range: number) =>
  Math.abs((index + 1) * (793 + salt * 41) + salt * 137) % range
const untouchedTime = ({ time }: Opponent, index: number) => time + 420 + variation(index, 1, 1900)
const bestSpeed = (index: number) => 126 + variation(index, 2, 55)
const speed = (kmh: number) => `${kmh} km/h`
const seconds = (ms: number) => `${(ms / 1000).toFixed(3)} s`

export function extraPages(track: string, driver: Driver, current: TrackHistory, previous: TrackHistory | undefined,
  budgets: readonly number[], day: string): MenuPage[] {
  const opponents = trackOpponents(track)
  const dayNumber = Math.floor(Date.parse(day) / 86400000) || 0
  const dailyTime: ReadMark = history => history.today?.day === day ? history.today.time : undefined
  const dailyScore: ReadMark = history => history.today?.day === day ? history.today.score : undefined
  const before = previous ?? current

  function table(title: string, value: ReadMark, rival: RivalMark, order = 1, format = duration) {
    const rows = opponents.map((opponent, i) => ({
      nickname: opponent.nickname, plate: opponent.plate, value: rival(opponent, i), player: false,
    }))
    function rank(saved: number | null | undefined): Board['before'] {
      const entries: Board['before'] = [...rows, { ...driver, value: saved ?? null, player: true }]
      return entries.sort((a, b) => a.value === null ? 1 : b.value === null ? -1 : order * (a.value - b.value))
    }
    return { title, board: { before: rank(value(before)), after: rank(value(current)) }, format }
  }

  const pages = [
    { title: 'Today', tables: [
      table('Best Time Today', dailyTime, ({ time }, i) => time + 330 + variation(i, dayNumber, 5100)),
      table('Top Score Today', dailyScore, ({ score }, i) => score - 30 - variation(i, dayNumber + 19, Math.min(320, score - 30)), -1, points),
    ] },
    { title: 'Clean Driving', tables: [
      table('Clean Run', row => row.clean, (opponent, i) => untouchedTime(opponent, i) + 360 + variation(i, 3, 1400)),
      table('No Contact', row => row.untouched, untouchedTime),
    ] },
    { title: 'Precision', tables: [
      table('Perfect Shift Streak', row => row.streak, (_, i) => 2 + variation(i, 4, 6), -1, points),
      table('Least Time Left', row => row.finishRemaining, (_, i) =>
        Math.min(Math.round((budgets.at(-1) ?? 0) * 1000), 310 + variation(i, 5, 2300)), 1, seconds),
    ] },
    { title: 'Finish Speed', tables: [
      table('Finish Speed', row => row.finishKmh, (_, i) => bestSpeed(i), -1, speed),
      table('Drift Finish Speed', row => row.driftKmh, (_, i) => bestSpeed(i) - 13 - variation(i, 6, 28), -1, speed),
    ] },
    { title: 'Lap Comparison', tables: [
      table('Closest Laps', row => row.consistency, (_, i) => 48 + variation(i, 7, 720), 1, seconds),
      table('Biggest Time Gain', row => row.improvement, (_, i) => 580 + variation(i, 8, 5300), -1, seconds),
    ] },
  ]

  const total = budgets.reduce((sum, budget) => sum + budget, 0)
  const sectors = budgets.map((budget, i) => table(`Sector ${i + 1}`, row => row.sectors[i], ({ time }, index) =>
    Math.round(time * budget / total * (.93 + variation(index, i + 9, 60) / 1000))),
  )
  const average = table('Three-Lap Average', row => row.average, ({ time }, i) => time + 870 + variation(i, 10, 4500))
  pages.push({ title: 'Lap Pace', tables: [average, ...sectors.slice(0, 1)] })
  for (let i = 1; i < sectors.length; i += 2) {
    pages.push({ title: 'Sector Times', tables: sectors.slice(i, i + 2) })
  }
  return pages
}
