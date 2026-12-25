// Counts how many different crashes the catalogues hold. It walks the real rows and the real weights, and plays no part in the game.
// Run it with `node tests/crash-count.mjs`. docs/architecture/crash-combos.md#how-many-different-crashes says what counts as different.
import { fileURLToPath } from 'node:url'
import { createObstacles, gave, kinds, zones } from '../src/game/collision.ts'
import { createDrive, stepDrive } from '../src/game/course.ts'
import { crashTouches, most as mostTouches } from '../src/game/crash-touches.ts'
import { drawHarm, harmBit, harmGroups, harmOutcomes, weightOf } from '../src/game/damage-outcomes.ts'
import { driverBit, driverEvents } from '../src/game/driver-events.ts'
import { allowed, endingBit, endings } from '../src/game/endings.ts'
import { detail } from '../src/game/random.ts'

// What stands along the track, and whether it reaches the glass. A hedge gives way without a blow.
export const things = ['bollard', 'wall', 'parapet', 'railing', 'sign', 'lamppost', 'tallLamp', 'mast', 'plinth', 'tree', 'youngTree']
const height = { bollard: .64, parapet: .84, plinth: .7, railing: .9 }
export const tierOfSpeed = kmh => kmh < 6 ? 'tap' : kmh < 20 ? 'scrape' : kmh < 60 ? 'hit' : kmh < 120 ? 'crash' : 'wreck'
const harmTier = bite => bite < 20 ? 'scrape' : bite < 60 ? 'hit' : bite < 120 ? 'crash' : 'wreck'
const topSpeed = 230

// The sets of one group that a blow can give, found by taking every pick in every order.
const picks = { lamps: [1, 1, 1, 1], glass: [0, 1, 1, 2], parts: [0, 1, 2, 3], wheels: [0, 1, 1, 2], engine: [0, 0, 1, 1] }
const ranks = ['scrape', 'hit', 'crash', 'wreck']
const known = new Map()
export function harmSets(strike) {
  const key = [strike.zone, strike.top > .85, strike.tier].join()
  if (!known.has(key)) known.set(key, findSets(strike))
  return known.get(key)
}

function findSets(strike) {
  let sets = [0]
  for (const group of harmGroups) {
    const own = new Set([0]), rows = harmOutcomes.filter(one => one.group === group && weightOf(one, strike) > 0)
    for (let pick = 0; pick < picks[group][ranks.indexOf(strike.tier)]; pick++) for (const mask of [...own]) for (const { bit } of rows) own.add(mask | bit)
    sets = sets.flatMap(mask => [...own].map(more => mask | more))
  }
  return sets
}

// Every order in which the endings of a wreck can follow each other, for one way of lying and one cause, as in wreck.ts.
export function endingChains(rest, cause, post = false) {
  const chains = new Map(), scene = { rest, cause, has: () => true }
  const weigh = (one, taken, follows) => !(taken & one.bit) && !one.begins && one.weight > 0 && allowed(one, scene)
    && (follows ? one.after.includes(follows.group) || one.after.includes(follows.id) : !one.only)
  const add = chain => chains.set(chain.map(({ id }) => id).join('>'), chain)
  function walk(chain, taken, last) {
    if (last.then < 1) add(chain)
    if (last.then === 0) return
    if (last.group === 'quiet' && chain.length >= 3) return
    const next = endings.filter(one => weigh(one, taken, last))
    if (!next.length) add(chain)
    for (const one of next) walk([...chain, one], taken | one.bit, one)
  }
  const draw = chain => {
    const taken = chain.reduce((mask, { bit }) => mask | bit, 0)
    for (const one of endings) if (weigh(one, taken)) walk([...chain, one], taken | one.bit, one)
  }
  draw([])
  for (const one of endings) {
    if (!one.begins || one.causes && !one.causes.includes(cause) || !one.rests.includes(rest)) continue
    if (one.id === 'wrapAround' && !post) continue
    // A set piece ends, and then the wreck has its last word. A fire goes its own way.
    if (one.group === 'set') draw([one])
    else walk([one], one.bit, one)
  }
  return [...chains.values()]
}

const row = id => driverEvents.find(one => one.id === id)
const exits = driverEvents.filter(({ group }) => group === 'exit'), thrown = driverBit.throwAhead | driverBit.throwSide
const fires = endingBit.bonnetFire | endingBit.fuelFire | endingBit.rollingFire | endingBit.lateBlast | endingBit.burntShell

// Everything that the driver can do after a chain of endings, in order, as in pilot.ts.
const courses = new Map()
export function driverChains(chain, rest, room = {}) {
  // Only the fire of a chain matters to him.
  const key = JSON.stringify([rest, chain.findIndex(({ bit }) => bit & fires), chain.some(({ id }) => id === 'fuelFire'), chain.some(({ id }) => id === 'blowUp'), room])
  if (!courses.has(key)) courses.set(key, findCourses(chain, rest, room))
  return courses.get(key)
}

function findCourses(chain, rest, { ahead = false, side = false, wall = false }) {
  const chains = new Map(), has = id => chain.some(one => one.id === id), at = chain.findIndex(({ bit }) => bit & fires)
  const add = list => chains.set(list.map(({ id }) => id).join('>'), list)
  // `stop` is called with every chain on the way.
  function act(list, taken, near, stop) {
    const last = list[list.length - 1], next = last.lasts[0] === Infinity ? [] : driverEvents.filter(one => !(taken & one.bit) && one.chance === undefined && (near || !one.near) && (!one.rests || one.rests.includes(rest)) && (one.after.includes(last.group) || one.after.includes(last.id)))
    if (stop) stop(list)
    else if (!next.length) add(list)
    for (const one of next) act([...list, one], taken | one.bit, near, stop)
  }
  const go = (...ids) => {
    const list = ids.map(row)
    act(list, list.reduce((mask, { bit }) => mask | bit, 0), false)
  }
  if (ahead) go('throwAhead')
  if (side) go('throwSide')
  // Nobody gets out of a car that explodes with the blow.
  if (has('blowUp')) go('caughtByBlast')
  else for (const { id, rests } of exits) {
    if (!rests.includes(rest) && !(wall && id === 'tailgateOut' && rest === 'wheels')) continue
    if (at < 0) {
      act([row(id)], row(id).bit, true)
      continue
    }
    for (const escape of ['runClear', 'backForHelmet', ...has('fuelFire') ? ['walkAway'] : []]) go(id, escape)
    if (has('fuelFire')) go(id, 'runClear', 'caughtByBlast')
    // A fire that starts late finds him at whatever he does.
    if (at > 0) act([row(id)], row(id).bit, true, list => {
      if (list.length > 1 && list.length <= at + 2) go(...list.map(one => one.id), 'runClear')
    })
  }
  return [...chains.values()]
}

const maskOf = list => list.reduce((mask, { bit }) => mask | bit, 0)
const flying = harmBit.bonnet | harmBit.spoiler | harmBit.tailgate | harmBit.frontBumper
const poles = ['lamppost', 'tallLamp', 'youngTree', 'sign']

// How many sets of combos can come on top of a result. Each one that has what it needs comes or does not.
function comboSets({ kind, outcome, lost, flies, rest, chain, man }) {
  const now = maskOf(chain), did = maskOf(man)
  let free = 0
  if (kind === 'bollard' && outcome.id === 'tear') free++                                                    // bowling
  if (poles.includes(kind) && (outcome.id === 'tear' || outcome.id === 'snap')) free++                       // dominoes
  if (kind === 'wall' || kind === 'parapet') free++                                                          // pinball
  if (lost) free++                                                                                           // runaway
  if (now & endingBit.hubcap && outcome.id === 'lean') free++                                                // encore
  if (flies) free++                                                                                          // boomerang
  if (outcome.id === 'drop' && rest === 'wheels') free++                                                     // christmasTree
  if (rest === 'roof') free++                                                                                // convertible
  if (now & (endingBit.fuelFire | endingBit.blowUp | endingBit.lateBlast)) free++                            // chainReaction
  if (did & driverBit.kick && rest === 'wheels' && !(now & endingBit.splay)) free++                          // lastStraw
  if (did & thrown) free++                                                                                   // softLanding
  if (now & endingBit.buried) free++                                                                         // buriedTwice
  return 2 ** free
}

function touchSets(kind, tier, end) {
  if (tier === 'scrape') return 1
  const fits = crashTouches.filter(({ id }) => id === 'birds' ? ['tree', 'youngTree', 'lamppost', 'tallLamp'].includes(kind) : id === 'trickle' ? kind === 'wall' || kind === 'parapet' : id !== 'plate' || tier !== 'hit' || end).length
  let sets = 0
  for (let k = 0, ways = 1; k <= mostTouches; ways = ways * (fits - k) / ++k) sets += ways
  return sets
}

// How the car may lie, and after which cause, when a blow of this tier ends its race.
function scenes(kind, outcome, tier) {
  const list = [], solid = kinds[kind].solid && kind !== 'youngTree', heavy = solid || kind === 'bollard'
  if (tier === 'wreck') {
    if (outcome.id === 'embed') list.push({ rest: 'embedded', cause: 'embed' })
    else {
      list.push({ rest: 'wheels', cause: solid ? 'square' : 'radiator' }, { rest: 'wheels', cause: 'lostWheel' })
      if (solid) {
        list.push({ rest: 'roof', cause: 'square' }, { rest: 'side', cause: 'square' })
        if (kinds[kind].post && !gave(outcome.id)) list.push({ rest: 'embedded', cause: 'square', wrapped: true })
      }
    }
  }
  if (heavy && outcome.id !== 'embed' && (tier === 'crash' || tier === 'wreck')) for (const rest of ['roof', 'side', 'wheels']) list.push({ rest, cause: 'rolled' })
  return list
}

// All of it for one outcome of one thing, at one zone or at all of them together.
export function countOutcome(kind, outcome, places) {
  const total = { damage: 0, endings: 0, driver: 0, combos: 0, touches: 0, chains: 0 }
  // The speeds at which it happens. The bodywork feels less of what gives way, so its tier can be a lower one.
  const seen = new Map()
  for (let kmh = 6; kmh <= topSpeed; kmh++) if (kmh >= outcome.from && kmh < outcome.to) {
    const { heft = 1, torn } = kinds[kind], tier = tierOfSpeed(kmh), felt = harmTier(kmh * heft * (torn && gave(outcome.id) ? .8 : 1))
    if (!seen.has(tier)) seen.set(tier, new Set())
    seen.get(tier).add(felt)
  }
  const kindsOf = new Map(), top = height[kind] ?? 2.5
  // The results that look the same after two causes or at two speeds count once: the sets of a result are joined before they are counted.
  const alive = new Set(), wrecks = new Map()
  for (const [tier, felt] of seen) {
    const sets = new Set([...felt].flatMap(one => places.flatMap(zone => harmSets({ zone, band: 'bumper', top, tier: one, seed: 0 }))))
    kindsOf.set(tier, sets)
    for (const mask of sets) alive.add(mask)
  }
  const end = places.some(zone => zone.startsWith('rear')), hardest = [...seen.keys()].at(-1)
  const touched = hardest ? touchSets(kind, hardest, end) : 1
  for (const tier of seen.keys()) for (const { rest, cause, wrapped } of scenes(kind, outcome, tier)) {
    for (const chain of endingChains(rest, cause, wrapped)) {
      if (wrapped && chain[0].id !== 'wrapAround') continue
      const sideways = cause === 'rolled', post = kinds[kind].post || kind === 'parapet'
      const men = driverChains(chain, rest, { ahead: cause === 'square' && post && !wrapped, side: sideways, wall: Boolean(kinds[kind].solid) && !kinds[kind].post })
      const id = `${rest}:${chain.map(one => one.id).join('>')}`, entry = wrecks.get(id) ?? { rest, chain, men: new Map(), tiers: new Set() }
      for (const man of men) entry.men.set(man.map(one => one.id).join('>'), man)
      entry.tiers.add(tier)
      wrecks.set(id, entry)
    }
  }
  total.damage = alive.size
  const splits = new Map()
  const split = sets => {
    if (splits.has(sets)) return splits.get(sets)
    const parts = [[0, 0], [0, 0]]
    splits.set(sets, parts)
    for (const mask of sets) parts[mask & harmBit.lostWheel ? 1 : 0][mask & flying ? 1 : 0]++
    return parts
  }
  const each = (sets, state) => {
    const parts = split(sets)
    let sum = 0
    for (const lost of [0, 1]) for (const flies of [0, 1]) if (parts[lost][flies]) sum += parts[lost][flies] * comboSets({ kind, outcome, lost, flies, ...state })
    return sum
  }
  // It drives on.
  const on = each(alive, { chain: [], man: [] })
  total.endings = total.driver = alive.size
  total.combos = on
  total.touches = on * touched
  total.chains = 1
  const joined = new Map()
  for (const { rest, chain, men, tiers } of wrecks.values()) {
    const key = [...tiers].join()
    if (!joined.has(key)) joined.set(key, new Set([...tiers].flatMap(tier => [...kindsOf.get(tier)])))
    const sets = joined.get(key), sums = new Map()
    total.endings += sets.size
    total.chains += men.size
    total.driver += sets.size * men.size
    for (const man of men.values()) {
      const kind = maskOf(man) & (driverBit.kick | thrown)
      if (!sums.has(kind)) sums.set(kind, each(sets, { rest, chain, man }))
      total.combos += sums.get(kind)
      total.touches += sums.get(kind) * touched
    }
  }
  return total
}

const columns = ['damage', 'endings', 'driver', 'combos', 'touches', 'chains']
export function countAll(zoned) {
  const rows = {}, all = Object.fromEntries(columns.map(name => [name, 0]))
  for (const kind of things) {
    const sum = rows[kind] = { outcomes: 0, ...Object.fromEntries(columns.map(name => [name, 0])) }
    for (const outcome of kinds[kind].outcomes) {
      if (outcome.to <= 6) continue
      sum.outcomes++
      for (const places of zoned ? zones.map(zone => [zone]) : [zones]) {
        const one = countOutcome(kind, outcome, places)
        for (const name of columns) sum[name] += one[name]
      }
    }
    for (const name of columns) all[name] += sum[name]
  }
  return { rows, all }
}

// Drives the real car into things with the real simulation until every wreck has had its last word. Each result says what happened, and whether
// the catalogues above hold it.
export function playCrashes(times, seconds = 45) {
  const course = { start: { point: [4, 0], direction: [1, 0] }, checkpoints: [], finish: { point: [1e6, 0], direction: [1, 0] } }, coast = { throttle: false, brake: false, steer: 0 }
  const results = []
  for (let i = 0; i < times; i++) {
    const dice = slot => detail(i + 1, 900, slot), kind = things[Math.floor(dice(0) * things.length)], kmh = 60 + 150 * dice(1), aside = 1.7 * (dice(2) - .5), obstacles = createObstacles()
    const flat = !kinds[kind].post && kinds[kind].solid
    obstacles.add(flat ? { kind, at: [12 - 6 * aside, -9], to: [12 + 6 * aside, 9], radius: .15, base: 0, bottom: 0, top: height[kind] ?? 3, eaves: kind === 'wall' ? 5 : undefined }
      : { kind, at: [12, aside], radius: kind === 'sign' ? .035 : .16, base: 0, bottom: 0, top: height[kind] ?? 5, crown: kind.endsWith('ree') ? 1.5 : undefined })
    const speed = kmh / 3.6, car = Object.assign(createDrive(course, undefined, i + 1, obstacles), { point: [0, 0], speed, forwardSpeed: speed, gear: 4 })
    const chain = [], man = []
    let now = 0, acts = 0, set = 0
    for (let k = 0; k < seconds * 120; k++) {
      stepDrive(course, car, coast, 1 / 120)
      if (car.wreck.endings !== now) for (const one of endings) if (one.bit & car.wreck.endings & ~now) chain.push(one)
      now = car.wreck.endings
      if (car.pilot.count !== acts) man.push(driverEvents[car.pilot.event])
      acts = car.pilot.count
      set ||= car.contactCount && car.harm.outcomes
    }
    const first = car.contacts[0], outcome = kinds[kind].outcomes.find(({ bit }) => bit === first?.outcome)
    results.push({ kind, kmh, outcome: outcome?.id, chain, man, rest: car.wreck.rest, cause: car.wreck.cause, wreck: car.wreck, combos: car.crashCombos.begun, touches: car.crashTouches.begun, first, set, blasts: car.wreck.blasts })
  }
  return results
}

// Draws crashes through the real functions, and counts how many different ones of the smallest kind come up: what was hit and did, and the set of damage.
export function drawBlows(times) {
  const found = new Set()
  let state = 1
  const next = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296
  for (let i = 0; i < times; i++) {
    const kind = things[Math.floor(next() * things.length)], kmh = 6 + next() * (topSpeed - 6), entries = kinds[kind].outcomes.filter(({ from, to }) => kmh >= from && kmh < to)
    let left = next() * entries.reduce((sum, { weight }) => sum + weight, 0)
    const outcome = entries.find(({ weight }) => (left -= weight) < 0) ?? entries.at(-1), { heft = 1, torn } = kinds[kind]
    const zone = zones[Math.floor(next() * zones.length)], tier = harmTier(kmh * heft * (torn && gave(outcome.id) ? .8 : 1))
    const mask = drawHarm({ zone, band: 'bumper', top: height[kind] ?? 2.5, tier, seed: Math.floor(next() * 4294967296) })
    found.add(`${kind}:${outcome.id}:${mask}`)
  }
  return found
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const show = value => value.toLocaleString('en-US')
  for (const zoned of [false, true]) {
    const { rows, all } = countAll(zoned)
    console.log(zoned ? '\nWith the contact zone counted' : 'Without the contact zone')
    console.log('| Thing | Outcomes | With car damage | With endings | With the driver | With combos | With touches | Stories |\n| --- | --- | --- | --- | --- | --- | --- | --- |')
    for (const [kind, row] of Object.entries(rows)) console.log(`| \`${kind}\` | ${row.outcomes} | ${columns.map(name => show(row[name])).join(' | ')} |`)
    console.log(`| **All** | **${Object.values(rows).reduce((sum, { outcomes }) => sum + outcomes, 0)}** | ${columns.map(name => `**${show(all[name])}**`).join(' | ')} |`)
  }
  console.log()
  for (const times of [10_000, 100_000, 1_000_000]) console.log(`${show(times)} blows drawn: ${show(drawBlows(times).size)} different, by what the thing did and the set of damage`)
  const played = playCrashes(5000), ended = played.filter(({ chain, man }) => chain.length || man.length), ids = list => list.map(({ id }) => id).join('>')
  const stories = new Set(ended.map(one => [one.kind, one.outcome, one.rest, ids(one.chain), ids(one.man), one.combos].join())), scenes = new Set(ended.map(one => [ids(one.chain), ids(one.man)].join()))
  console.log(`${show(played.length)} crashes played from 60 to 210 km/h: ${show(ended.length)} ended the race, with ${show(stories.size)} different stories, and ${show(scenes.size)} without what was struck and the combos`)
}
