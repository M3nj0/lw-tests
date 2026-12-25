// What the commands of the trainer share: their options, where runs live, and how a generation reads.
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { kinds } from './trials.mjs'

export function readOptions(names, flags = []) {
  const { values } = parseArgs({ options: Object.fromEntries([...names.map(name => [name, { type: 'string' }]), ...flags.map(name => [name, { type: 'boolean' }])]) })
  return values
}

export function numberFrom(value, name, fallback) {
  if (value === undefined) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1) throw new Error(`--${name} needs a whole number above 0`)
  return number
}

// `1,1,3` is one standing start, one rolling start and three scares.
export const mixFrom = value => {
  const counts = value.split(',')
  if (counts.length !== kinds.length || !counts.every(count => /^\d+$/.test(count))) throw new Error(`--mix needs a number each for ${kinds.join(', ')}, such as 1,1,3`)
  return Object.fromEntries(kinds.map((kind, k) => [kind, Number(counts[k])]))
}

export function folderOf(run) {
  if (!run || !/^\w[\w.-]*$/.test(run)) throw new Error('Name the run: --run <name>, with letters, numbers, dots and dashes')
  return fileURLToPath(new URL(`../../.tmp/ai/runs/${run}/`, import.meta.url))
}

export function describe({ generation, best, mean, metres, finishers, bestTime, endings, champion, crowned, ticksPerSecond, wallSeconds }) {
  const out = Object.entries(endings).sort((a, b) => b[1] - a[1]).map(([ending, count]) => `${ending} ${count}`).join(', ')
  const { finished, time } = champion, tried = finished ? ` (lap ${time ? `${time.toFixed(2)} s` : 'lost'}, ${Object.entries(finished).map(([kind, count]) => `${kind} ${count}`).join(', ')})` : ''
  return `${String(generation).padStart(4)}  best ${best.toFixed(0)}  mean ${mean.toFixed(0)}  champion ${champion.score.toFixed(0)}${crowned ? '*' : ' '}${tried}  ${metres.toFixed(0)} m  ` +
    `finished ${finishers}${bestTime ? ` in ${bestTime.toFixed(2)} s` : ''}  (${out})  ${(ticksPerSecond / 1000).toFixed(0)}k ticks/s  ${wallSeconds.toFixed(1)} s`
}
