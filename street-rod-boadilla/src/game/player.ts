import { paceForTrack, raceStandings, type raceScore, type Records } from './score.ts'
import { mainPage } from './score-show.ts'
import { extraPages, readHistory, updateHistory, type MenuPage, type TrackHistory } from './track-records.ts'

function localDay() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
}

const profileKey = 'street-rod-boadilla:driver:v1'
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
type Profile = { id: string; nickname: string; plate: string }
type Pace = Records & { history: TrackHistory }
type Saved = Pace & { rivals: Pace }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
const recordsKey = (id: string, track: string) => `${profileKey}:${id}:${track}`

export function clipText(value: string, limit: number) {
  for (const { index } of characters.segment(value)) {
    if (limit-- === 0) return value.slice(0, index)
  }
  return value
}

function validField(value: unknown, limit: number) {
  return typeof value === 'string' && !!value.trim() && clipText(value, limit) === value
}

function isProfile(value: unknown): value is Profile {
  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && !!value.id
    && 'nickname' in value && validField(value.nickname, 16) && 'plate' in value && validField(value.plate, 10)
}

function isRecords(value: unknown): value is Records {
  const valid = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  return !!value && typeof value === 'object'
    && 'time' in value && valid(value.time) && 'score' in value && valid(value.score)
}

function browserStore() {
  try { return window.localStorage } catch { return undefined }
}

function parse(value: string | null | undefined): unknown {
  try { return JSON.parse(value ?? 'null') }
  catch { return undefined }
}

export function localPlayer(store: Store | undefined = browserStore()) {
  // Storage may be disabled or full. Keep a working session even in that case.
  const memory = new Map<string, string>()
  function read(key: string): unknown {
    try { return parse(memory.get(key) ?? store?.getItem(key)) }
    catch { return undefined }
  }
  function readRecords(key: string): Saved | undefined {
    const stored = read(key)
    if (!isRecords(stored)) return
    const history = readHistory('history' in stored ? stored.history : undefined)
    // Migrate old personal bests once. Subsequent runs race the same field.
    const seed = 'rivals' in stored && isRecords(stored.rivals) ? stored.rivals : stored
    const rivals = { time: seed.time, score: seed.score, history: readHistory('history' in seed ? seed.history : undefined) }
    return { time: stored.time, score: stored.score, history, rivals }
  }
  function write(key: string, data: Profile | Saved) {
    const json = JSON.stringify(data)
    try {
      if (store) {
        store.setItem(key, json)
        memory.delete(key)
        return
      }
    } catch { /* Fall back to the current session. */ }
    memory.set(key, json)
  }
  const saved = read(profileKey)
  let replay: { track: string; day: string; pages: MenuPage[] } | undefined
  let profile = isProfile(saved) ? saved : undefined
  return {
    get profile() { return profile },
    menu(track: string, budgets: readonly number[]) {
      if (!profile) return []
      const day = localDay()
      if (replay?.track === track) {
        const previous = replay
        replay = undefined
        if (previous.day === day) return previous.pages
      }
      const saved = readRecords(recordsKey(profile.id, track))
      const { times, scores } = raceStandings(track, profile, saved, saved?.rivals)
      return [
        mainPage({ times: { before: times, after: times }, scores: { before: scores, after: scores } }),
        ...extraPages(track, profile, saved?.history ?? readHistory(undefined), undefined, budgets, day, saved?.rivals),
      ]
    },
    register(nickname: string, plate: string) {
      if (!validField(nickname, 16) || !validField(plate, 10)) throw new Error('Invalid driver details.')
      const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
      replay = undefined
      profile = { id, nickname, plate }
      write(profileKey, profile)
      return profile
    },
    forget(confirm: () => boolean) {
      const current = profile
      if (!current || !confirm() || profile !== current) return false
      const prefix = recordsKey(current.id, '')
      if (store) {
        try {
          const marks: string[] = []
          for (let index = 0; index < store.length; index++) {
            const key = store.key(index)
            if (key?.startsWith(prefix)) marks.push(key)
          }
          // Removing a key changes the indices. Collect the marks first and delete the license last.
          for (const key of marks) store.removeItem(key)
          const stored = parse(store.getItem(profileKey))
          if (isProfile(stored) && stored.id === current.id) store.removeItem(profileKey)
        } catch { return false }
      }
      for (const key of memory.keys()) if (key.startsWith(prefix)) memory.delete(key)
      memory.delete(profileKey)
      profile = undefined
      replay = undefined
      return true
    },
    finish(track: string, run: ReturnType<typeof raceScore>, elapsed: number, budgets: readonly number[], splits: readonly number[] = [], finishSpeed?: number,
      { ranked = true } = {}) {
      if (!profile) throw new Error('Missing local driver.')
      const key = recordsKey(profile.id, track)
      const old = readRecords(key), day = localDay()
      const rivals = old?.rivals ?? { ...paceForTrack(track), history: readHistory(undefined) }
      // An unlimited circuit still has sectors. None carries a spare-time award.
      if (!budgets.length) budgets = Array(splits.length + 1).fill(0)
      const { records, summary } = run.finish(profile, old, elapsed, budgets, track, rivals)
      const previous = old?.history ?? readHistory(undefined)
      if (!ranked) {
        // Practice and Lab laps still get a tally, followed by the real daily boards.
        const pages = extraPages(track, profile, previous, undefined, budgets, day, rivals).filter(page => page.daily)
        summary.times.after = summary.times.before
        summary.scores.after = summary.scores.before
        return { ...summary, pages }
      }
      const history = updateHistory(previous, old?.time, {
        ...run.stats(), time: Math.round(elapsed * 1000), score: summary.total,
        splits: splits.map(split => Math.round(split * 1000)), finishKmh: Math.abs(finishSpeed ?? NaN) * 3.6,
      }, budgets, day)
      const pages = [mainPage(summary), ...extraPages(track, profile, history, previous, budgets, day, rivals)]
      replay = { track, day, pages }
      write(key, { ...records, history, rivals })
      return { ...summary, pages }
    },
  }
}
