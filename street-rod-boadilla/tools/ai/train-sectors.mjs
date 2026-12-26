// node tools/ai/train-sectors.mjs <output> [seed] [trials per sector]
import { writeFile } from 'node:fs/promises'
import { streetBands } from '../../src/editor/corridor-catalog.ts'
import { createRoute } from '../../src/game/ai/route.ts'
import { createSectorPolicy } from '../../src/game/ai/sector-policy.ts'
import { createSession, idleFrame } from '../../src/game/ai/session.ts'
import { tickSeconds } from '../../src/game/clock.ts'
import { createCourse } from '../../src/game/course.ts'
import { prepareRace, raceControl } from '../../src/game/race-control.ts'
import { detail } from '../../src/game/random.ts'
import { signalSeconds } from '../../src/game/starter.ts'
import { createTrackLimits } from '../../src/game/track-limits.ts'
import { diskFiles, loadWorld } from './node-world.mjs'

const [output, seedText = '1', count = '500'] = process.argv.slice(2)
const seed = Number(seedText), trials = Number(count)
if (!output || !Number.isSafeInteger(seed) || !Number.isSafeInteger(trials) || trials < 1) throw Error('Expected output path, integer seed and positive trial count.')
const world = await loadWorld()
const { race: plan, id } = (await diskFiles.json('tracks/index.json')).tracks.find(entry => entry.id === 'track-1-v1-draft')
const track = prepareRace(world.track, plan), course = createCourse(track)
const surfaces = await Promise.all(['nacedero', ...streetBands.map(([band]) => band)]
  .map(name => diskFiles.json('map-details/corridors/' + name + '-surfaces.json')))
const route = createRoute(track, world.terrain)
const session = (seed = 1) => createSession({ ...world, course }, seed)
const model = { version: 1, track: id, sectors: [], splits: [], elapsed: 0, seed, trials }

// Look-ahead seconds and metres, yaw damping, dead zone, corner and braking
// acceleration, braking margin, upshift rpm and lateral position in metres.
const initial = [.46, 3, .03, .004, 12, 8, 2, 7580, 0]
const low = [.18, 1, 0, .001, 6, 5, -6, 6850, -2]
const high = [.8, 8, .15, .024, 26, 18, 9, 7690, 2]

function search(index, start) {
  // Start every trial at the exact end of the preceding winning sector.
  // Leave the read-only world out of the copy, including all terrain callbacks.
  const { ground, terrain, obstacles, ...state } = start
  const at = state.checkpointTimes.at(-1) ?? 0
  const budget = plan.seconds.slice(0, index + 1).reduce((sum, credit) => sum + credit, 0) - at
  const best = []
  for (let trial = 0; trial < trials; trial++) {
    const random = slot => detail(seed, trial + index * trials, slot)
    const parent = best[Math.floor(random(0) ** 2 * best.length)]?.vector ?? initial
    const scale = trial % 7 === 0 ? .4 : .22 * (1 - trial / trials) + .008
    const vector = parent.map((value, i) => {
      if (!trial || random(2 * i + 1) > .52) return value
      const next = value + (random(2 * i + 2) * 2 - 1) * (high[i] - low[i]) * scale
      return +Math.max(low[i], Math.min(high[i], next)).toFixed(6)
    })
    model.sectors[index] = vector
    const run = session(), drive = Object.assign(run.drive, structuredClone(state))
    const think = createSectorPolicy(track, world.terrain, model)
    const stop = at + (best.at(9)?.time ?? budget)
    while (drive.checkpoint === index && drive.finishedAt === undefined && drive.activeTime <= stop) {
      run.step(think(drive))
      if (drive.engineFailed || drive.wreck.crashes || drive.contactCount) break
    }
    const time = (drive.finishedAt ?? drive.checkpointTimes[index]) - at
    if (!(time <= budget) || drive.engineFailed || drive.wreck.crashes || drive.contactCount || best.some(item => item.time === time)) continue
    best.push({ vector, time, drive })
    best.sort((a, b) => a.time - b.time)
    if (best.length > 10) best.pop()
  }
  if (!best.length) throw Error('No valid sector ' + (index + 1))
  model.sectors[index] = best[0].vector
  console.log(index + 1, best[0].time, best[0].vector.join(' '))
  return best[0].drive
}

function verify(signal, seed) {
  const run = session(seed), drive = run.drive
  drive.signalAt = signal
  const race = raceControl(drive, plan.seconds), limits = createTrackLimits(route, track, surfaces)
  const think = createSectorPolicy(track, world.terrain, model)
  while (!race.result) {
    race.observe(run.step(drive.activeTime < signal - 1e-6 ? idleFrame : think(drive)))
    if (!race.result && limits.step(drive, tickSeconds)) throw Error('Repositioned')
  }
  if (race.result.outcome !== 'finish') throw Error(race.result.outcome)
  return race.result
}

let drive = session().drive
drive.signalAt = 0
for (const index of plan.seconds.keys()) drive = search(index, drive)
model.splits = drive.checkpointTimes
model.elapsed = drive.finishedAt
for (const [signal, seed] of [[0, 1], [signalSeconds, 7]]) {
  const { splits, elapsed } = verify(signal, seed)
  const expected = [...model.splits, model.elapsed]
  if ([...splits, elapsed].some((time, i) => Math.abs(time - expected[i]) > 1e-6)) throw Error('Lap diverged at signal ' + signal + ' with ' + [...splits, elapsed].join(', '))
}
console.log('Verified', model.elapsed)
await writeFile(output, JSON.stringify(model, null, 2) + '\n')
