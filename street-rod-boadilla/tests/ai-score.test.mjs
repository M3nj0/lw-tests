import assert from 'node:assert/strict'
import test from 'node:test'
import { driverConfig, stayOnRoad } from '../src/game/ai/config.ts'
import { runEpisode } from '../src/game/ai/episode.ts'
import { createRoute } from '../src/game/ai/route.ts'
import { endings, scoreOf, watchDrive } from '../src/game/ai/score.ts'
import { createSession, idleFrame } from '../src/game/ai/session.ts'
import { loadWorld } from '../tools/ai/node-world.mjs'

const world = await loadWorld(), route = createRoute(world.track, world.terrain), length = 2300

test('the score follows the formula', () => {
  assert.equal(scoreOf({ progress: 1000, centre: 0 }), 1000)
  assert.equal(scoreOf({ progress: 1000, centre: 1 }), 650)
  assert.equal(scoreOf({ progress: 2300, centre: .5, time: 100 }), 2300 * .825 + 1000 + 40 * 50)
})

test('beyond the edge a metre costs more up to three half widths, and with the first version no more than on the edge', () => {
  const centre = (version, widths) => {
    const at = 200, { halfWidth } = route.locate(route.pointAt(0, at)), heading = route.headingAt(0, at), [x, z] = route.pointAt(0, at), aside = widths * halfWidth
    const watch = watchDrive({ point: [x - aside * Math.sin(heading), z + aside * Math.cos(heading)] }, route, { ...driverConfig, score: { ...driverConfig.score, version } })
    watch.observe(1, false)
    return watch.result().centre
  }
  assert.equal(driverConfig.score.version, 'score-v2')
  for (const [widths, first, second] of [[0, 0, 0], [.5, .25, .25], [1, 1, 1], [-1.5, 1, 2.25], [1.5, 1, 2.25], [2, 1, 4], [3.5, 1, 9]]) {
    assert.ok(Math.abs(centre('score-v1', widths) - first) < .02, `${widths} half widths cost ${centre('score-v1', widths)}`)
    assert.ok(Math.abs(centre('score-v2', widths) - second) < .05, `${widths} half widths cost ${centre('score-v2', widths)}`)
  }
})

test('more road, a faster finish and the middle of the road are each worth more', () => {
  for (const centre of [0, .3, 1]) {
    assert.ok(scoreOf({ progress: 501, centre }) > scoreOf({ progress: 500, centre }))
    assert.ok(scoreOf({ progress: length, centre, time: 90 }) > scoreOf({ progress: length, centre, time: 90.1 }))
  }
  for (const time of [undefined, 90]) for (const progress of [10, length]) assert.ok(scoreOf({ progress, centre: .2, time }) > scoreOf({ progress, centre: .21, time }))
})

test('a finish within the par time beats every car that does not finish', () => {
  const most = scoreOf({ progress: length, centre: 0 })
  assert.ok(scoreOf({ progress: length, centre: 1, time: driverConfig.score.par }) > most)
  // On an equal line that holds up to 25 s over it.
  for (const centre of [0, .5, 1]) assert.ok(scoreOf({ progress: length, centre, time: 174 }) > scoreOf({ progress: length, centre }))
})

// A stand-in for a drive: only what the rules look at.
function stage(change = () => {}, { at = 0, along = 0, aside = 0, speed = 0, seconds = 200, config, pardoned = () => false } = {}) {
  const drive = { point: [0, 0], activeTime: 0, engineFailed: false, harm: { dead: false }, wreck: {}, pilot: { aboard: true } }
  const move = distance => {
    const [x, z] = route.pointAt(0, distance), heading = route.headingAt(0, distance)
    drive.point = [x - aside * Math.sin(heading), z + aside * Math.cos(heading)]
  }
  move(along)
  const watch = watchDrive(drive, route, config)
  for (let tick = 1; tick <= seconds * 120 && !watch.ending; tick++) {
    drive.activeTime = tick / 120
    move(along += (typeof speed === 'function' ? speed(drive.activeTime) : speed) / 120)
    if (drive.activeTime >= at) change(drive)
    watch.observe(0, tick % driverConfig.decisionTicks === 0, pardoned(drive.activeTime))
  }
  return { ending: watch.ending, seconds: drive.activeTime, ...watch.result() }
}

test('a dead engine, a wreck and an empty seat end the drive', () => {
  assert.equal(stage(drive => { drive.engineFailed = true }, { at: 1, speed: 10 }).ending, 'engine')
  assert.equal(stage(drive => { drive.harm.dead = true }, { at: 1, speed: 10 }).ending, 'wreck')
  assert.equal(stage(drive => { drive.wreck.rest = 'roof' }, { at: 1, speed: 10 }).ending, 'wreck')
  assert.equal(stage(drive => { drive.pilot.aboard = false }, { at: 1, speed: 10 }).ending, 'wreck')
})

test('a car that stands still, turns back or leaves the road is out', () => {
  const still = stage()
  assert.equal(still.ending, 'stalled')
  assert.ok(still.seconds >= 5 && still.seconds < 5.1, `after ${still.seconds} s`)
  const later = stage(undefined, { speed: time => time < 10 ? 10 : 0 })
  assert.equal(later.ending, 'stalled')
  assert.ok(Math.abs(later.seconds - 13.7) < .2 && Math.abs(later.progress - 100) < 1, `after ${later.seconds} s and ${later.progress} m`)
  const back = stage(undefined, { speed: time => time < 8 ? 10 : -20 })
  assert.equal(back.ending, 'backwards')
  assert.ok(Math.abs(back.progress - 80) < 1, 'it keeps its furthest point')
  const off = stage(undefined, { along: 200, aside: -18, speed: 10 })
  assert.equal(off.ending, 'offRoad')
  assert.ok(Math.abs(off.seconds - 2) < .1, `after ${off.seconds} s`)
})

const strict = { ...driverConfig, out: { ...driverConfig.out, stayOnRoad } }

test('with the rule a car beside the road is out after 0.3 s, and only with it', () => {
  // The right edge there is 4.25 m away, and pavement lies beyond it.
  const beside = { along: 303, speed: 10, seconds: 1.5 }
  const out = stage(undefined, { ...beside, aside: 5.4, config: strict })
  assert.equal(out.ending, 'leftRoad')
  assert.ok(out.seconds > .3 && out.seconds < .36, `after ${out.seconds} s`)
  assert.ok(out.progress > 305, 'it keeps its metres')
  assert.equal(stage(undefined, { ...beside, aside: 5.4 }).ending, undefined)
  assert.equal(stage(undefined, { ...beside, aside: 4.6, config: strict }).ending, undefined, 'less than 0.6 m')
  const pardoned = stage(undefined, { ...beside, aside: 5.4, config: strict, pardoned: time => time <= 1 })
  assert.ok(pardoned.ending === 'leftRoad' && pardoned.seconds > 1.3 && pardoned.seconds < 1.36, `after ${pardoned.seconds} s`)
})

test('in the last 80 m a car beside the road is out at once, and its finish does not count', () => {
  const { length } = route.branches[0], { strictMetres, ...earlier } = stayOnRoad, before = { ...driverConfig, out: { ...driverConfig.out, stayOnRoad: earlier } }
  assert.equal(strictMetres, 80)
  // Pavement on the left, further out than the rule allows. The car reaches the last 80 m after 0.1 s.
  const beside = { along: length - 81, aside: -route.leftAt(0, length - 80) - 1.5, speed: 10, seconds: .25 }
  const out = stage(undefined, { ...beside, config: strict })
  assert.equal(out.ending, 'leftRoad')
  assert.ok(Math.abs(out.seconds - .1) < .02, `after ${out.seconds} s`)
  assert.equal(stage(undefined, { ...beside, config: before }).ending, undefined, 'a run from before keeps its 0.3 s')
  assert.equal(stage(undefined, { ...beside, config: strict, pardoned: () => true }).ending, undefined, 'after a scare it still has its time')

  // Across the line on the first tick, on its left.
  const cross = drive => Object.assign(drive, { startedAt: 1, finishedAt: 91 }), left = route.leftAt(0, length - 1)
  const finish = (beyond, config, pardoned) => { const { ending, time } = stage(cross, { along: length - 1, aside: -left - beyond, config, pardoned }); return [ending, time] }
  assert.deepEqual(finish(1.5, strict), ['leftRoad', undefined])
  assert.deepEqual(finish(.4, strict), ['finished', 90])
  assert.deepEqual(finish(1.5, strict, () => true), ['finished', 90])
  assert.deepEqual(finish(1.5, before), ['finished', 90])
  assert.deepEqual(finish(1.5), ['finished', 90])
})

test('asphalt and stone are road on either side, however lopsided the road is', () => {
  const beyond = (distance, aside) => {
    const [x, z] = route.pointAt(0, distance), heading = route.headingAt(0, distance), point = [x - aside * Math.sin(heading), z + aside * Math.cos(heading)]
    return route.beyondRoad(point, { branch: 0, distance, offset: aside })
  }
  // The square before the finish: 2.75 m on the left and more than 8 m on the right.
  assert.ok(route.leftAt(0, 2202) < 3 && route.rightAt(0, 2202) === 8)
  assert.equal(beyond(2202, 7), 0)
  assert.equal(beyond(2202, 9), 0, 'the estimate ends at 8 m and the stone does not')
  // Half of both sides together would let a car drive 2 m deep on this pavement.
  assert.ok(beyond(2265, -3) > 1)
  for (const [branch, { length }] of route.branches.entries()) for (let distance = 0; distance <= length; distance++) {
    assert.equal(route.beyondRoad(route.pointAt(branch, distance), { branch, distance, offset: 0 }), 0, `the centreline at ${distance}`)
  }
})

test('a drive that never ends is cut off', () => {
  const slow = stage(undefined, { speed: 5 })
  assert.equal(slow.ending, 'timeout')
  assert.ok(Math.abs(slow.seconds - driverConfig.out.seconds) < .05)
  assert.equal(slow.time, undefined)
})

test('the finish only counts after the whole route', () => {
  const cross = drive => Object.assign(drive, { startedAt: 1, finishedAt: 91 })
  const whole = stage(cross, { at: 1, along: route.branches[0].length - 12, speed: 10 })
  assert.deepEqual([whole.ending, whole.time], ['finished', 90])
  const cut = stage(cross, { at: 1, along: 440, speed: 10 })
  assert.deepEqual([cut.ending, cut.time], ['shortcut', undefined])
  assert.deepEqual([...endings].sort(), ['backwards', 'engine', 'finished', 'leftRoad', 'offRoad', 'shortcut', 'stalled', 'timeout', 'wreck'])
})

test('watching a drive changes nothing, and every tick reaches the witness', () => {
  const policy = () => ({ ...idleFrame, throttle: true, shift: 1 }), seen = []
  const ran = runEpisode(world, route, policy, 3, driverConfig, (drive, frame) => seen.push(frame.shift))
  assert.ok(ran.ending && ran.ending !== 'finished')
  assert.equal(seen.length, ran.ticks)
  assert.deepEqual(seen.slice(0, 5), [1, undefined, undefined, undefined, 1])
  assert.deepEqual(runEpisode(world, route, policy, 3), ran)
  const alone = createSession(world, 3)
  for (const shift of seen) alone.step({ ...idleFrame, throttle: true, ...shift === undefined ? {} : { shift } })
  assert.ok(Math.abs(route.locate(alone.drive.point).distance - ran.progress) < 20)
})
