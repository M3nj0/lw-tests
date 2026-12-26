import { raceStandings, type raceScore, type Records } from './score.ts'

const profileKey = 'street-rod-boadilla:driver:v1'
const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
type Profile = { id: string; nickname: string; plate: string }
type Store = Pick<Storage, 'getItem' | 'setItem'>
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

export function localPlayer(store: Store | undefined = browserStore()) {
  // Storage may be disabled or full. Keep a working session even in that case.
  const memory = new Map<string, string>()
  function read(key: string): unknown {
    try { return JSON.parse(memory.get(key) ?? store?.getItem(key) ?? 'null') }
    catch { return undefined }
  }
  function readRecords(key: string) {
    const stored = read(key)
    return isRecords(stored) ? stored : undefined
  }
  function write(key: string, data: Profile | Records) {
    const json = JSON.stringify(data)
    try {
      if (store) return store.setItem(key, json)
    } catch { /* Fall back to the current session. */ }
    memory.set(key, json)
  }
  const saved = read(profileKey)
  let profile = isProfile(saved) ? saved : undefined
  return {
    get profile() { return profile },
    standings(track: string) {
      return raceStandings(profile, profile && readRecords(recordsKey(profile.id, track)))
    },
    register(nickname: string, plate: string) {
      if (!validField(nickname, 16) || !validField(plate, 10)) throw new Error('Invalid driver details.')
      const id = crypto.getRandomValues(new Uint32Array(4)).join('-')
      profile = { id, nickname, plate }
      write(profileKey, profile)
      return profile
    },
    finish(track: string, run: ReturnType<typeof raceScore>, elapsed: number, budgets: readonly number[]) {
      if (!profile) throw new Error('Missing local driver.')
      const key = recordsKey(profile.id, track)
      const { records, summary } = run.finish(profile, readRecords(key), elapsed, budgets)
      write(key, records)
      return summary
    },
  }
}
