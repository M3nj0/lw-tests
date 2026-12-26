import type { Route } from './ai/route.ts'
import type { Track, TrackPoint } from '../track.ts'
import type { ShiftGrade } from './shift-grade.ts'
import type { ScoreSummary } from './score.ts'
import { scoreShow } from './score-show.ts'
import { trackBackdrop } from './track-backdrop.ts'

export type RaceFrame = {
  point: TrackPoint
  heading: number
  elapsed: number
  remaining: number
  budget: number
  countdown?: number
  checkpoint: number
  turn?: 'left' | 'right'
  offTrack?: boolean
}

export type RaceResult = {
  outcome: 'finish' | 'wreck' | 'timeout' | 'falseStart' | 'engine'
  elapsed: number
  splits: readonly number[]
  topSpeed: number
  distance: number
}

const svgNamespace = 'http://www.w3.org/2000/svg'
const checkpointNoticeSeconds = 1.05
const turnNoticeSeconds = 1.5
const shiftNoticeMilliseconds = 1120

function html<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, name: string, text?: string) {
  const element = document.createElement(tag)
  element.className = `srb-race-${name}`
  if (text !== undefined) element.textContent = text
  return element
}

function svg<Tag extends keyof SVGElementTagNameMap>(tag: Tag, name: string, attributes: Record<string, string> = {}) {
  const element = document.createElementNS(svgNamespace, tag)
  element.setAttribute('class', `srb-race-${name}`)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  return element
}

function clockText(seconds: number) {
  const milliseconds = Math.max(0, Math.round(seconds * 1000))
  const minutes = Math.floor(milliseconds / 60000)
  const wholeSeconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')
  const fraction = String(milliseconds % 1000).padStart(3, '0')
  return `${minutes}:${wholeSeconds}.${fraction}`
}

function coursePoints(track: Track) {
  return track.legs.map(leg => {
    const steps = Math.min(600, Math.ceil(leg.lengthMeters / 4))
    return Array.from({ length: steps + 1 }, (_, step) => leg.sample(leg.lengthMeters * step / steps).point)
  })
}

function courseMap(track: Track, legs: TrackPoint[][], project: (point: TrackPoint) => TrackPoint) {
  const course = svg('g', 'map-course')
  const route = legs.map(points => points.map((point, index) => {
    const [x, y] = project(point)
    return `${index ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`
  }).join('')).join('')
  course.append(svg('path', 'route-edge', { d: route }), svg('path', 'route', { d: route }))

  const marker = (name: string, point: TrackPoint) => {
    const [x, y] = project(point)
    const mark = svg('g', name, { transform: `translate(${x} ${y})` })
    course.append(mark)
    return mark
  }
  const checkpoints = track.checkpoints.map(({ point }) => {
    const mark = marker('checkpoint', point)
    mark.append(svg('path', 'checkpoint-shape', { d: 'M0,-4.4 4.4,0 0,4.4 -4.4,0Z' }))
    return mark
  })
  marker('start', track.start.point).append(svg('circle', 'start-shape', { r: '3.2' }))
  const finish = marker('finish', track.finish.point)
  if ('lengthMeters' in track) {
    const [dx, dz] = track.finish.direction
    const degrees = Math.atan2(dz, dx) * 180 / Math.PI
    finish.append(svg('path', 'finish-line', {
      d: 'M0 -5.6V5.6', transform: `rotate(${degrees})`, fill: 'none',
      stroke: 'var(--race-ink)', 'stroke-width': '1.8', 'stroke-linecap': 'round',
    }))
  }
  finish.append(
    svg('path', 'finish-pole', { d: 'M0 0V-10', stroke: '#09121d', 'stroke-width': '1.8' }),
    svg('rect', 'finish-shape', { x: '0', y: '-10', width: '8.4', height: '6.6', rx: '.6' }),
    svg('path', 'finish-checks', { transform: 'translate(4.2 -6.7)', d: 'M-3.3,-2.4h2.2V0h-2.2ZM1.1,-2.4h2.2V0H1.1ZM-1.1,0h2.2v2.4h-2.2Z' }),
  )
  return { course, checkpoints }
}

function overviewMap(track: Track, legs: TrackPoint[][], width: number, height: number, padding: number) {
  let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity
  for (const leg of legs) for (const [x, z] of leg) {
    west = Math.min(west, x)
    east = Math.max(east, x)
    north = Math.min(north, z)
    south = Math.max(south, z)
  }
  const scale = Math.min((width - padding * 2) / (east - west), (height - padding * 2) / (south - north))
  const centreX = (east + west) / 2, centreZ = (south + north) / 2
  const map = svg('svg', 'map-outline', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' })
  const project = ([x, z]: TrackPoint): TrackPoint => [
    width / 2 + (x - centreX) * scale,
    height / 2 + (z - centreZ) * scale,
  ]
  const name = track.name.toLowerCase()
  if (name === 'track 1' || name === 'track 2') map.append(trackBackdrop(project, name))
  map.append(courseMap(track, legs, project).course)
  return map
}

export function trackDistance(route: Route) {
  const metres = Math.min(...route.branches.map(branch => branch.length))
  return (metres / 1000).toFixed(2) + ' km'
}

export function trackPreview(track: Track): SVGSVGElement {
  return overviewMap(track, coursePoints(track), 480, 340, 30)
}

function liveMap(track: Track) {
  const map = svg('svg', 'live-map', { viewBox: '0 0 250 222', 'aria-hidden': 'true' })
  const legs = coursePoints(track)
  const project = ([x, z]: TrackPoint): TrackPoint => [x * .14, z * .14]
  const { course, checkpoints } = courseMap(track, legs, project)
  const bounds = legs.flat().map(project)
  const centreX = 125, centreY = 130
  const car = svg('g', 'car', { transform: `translate(${centreX} ${centreY + 8})` })
  car.append(svg('path', 'car-pointer', { d: 'M0,-10 6,7 0,4 -6,7Z' }))
  map.append(course, car)
  return {
    map,
    move(point: TrackPoint, heading: number) {
      const [x, y] = project(point)
      const degrees = -90 - heading * 180 / Math.PI
      // Fit the complete outline around the fixed player, with more room ahead than behind.
      const cos = Math.cos(heading), sin = Math.sin(heading)
      let extent = .65
      for (const [px, py] of bounds) {
        const dx = px - x, dy = py - y
        const across = dy * cos - dx * sin, ahead = dx * cos + dy * sin
        extent = Math.max(extent, Math.abs(across) / 116, ahead / 121, -ahead / 83)
      }
      const zoom = 1 / extent
      course.setAttribute('transform', `translate(${centreX} ${centreY}) rotate(${degrees}) scale(${zoom}) translate(${-x} ${-y})`)
    },
    mark(completed: number) {
      checkpoints.forEach((mark, index) => mark.setAttribute('data-state', index < completed ? 'passed' : index === completed ? 'next' : 'pending'))
    },
  }
}

// Drive the digits and their clicks from the same clock. A slow frame skips clicks instead of queuing them.
function tallyResults(result: RaceResult, time: HTMLElement, splits: HTMLElement, statistics: HTMLElement) {
  const values: { field: HTMLElement; start: number; duration: number; format: (share: number) => string }[] = [
    { field: time, start: .21, duration: 1.18, format: share => clockText(result.elapsed * share) },
  ]
  function row(label: string, start: number, format: (share: number) => string) {
    const row = html('div', 'result-row')
    const field = html('dd', 'result-value')
    row.style.animationDelay = `${start - .18}s`
    row.append(html('dt', 'label', label), field)
    values.push({ field, start, duration: .83, format })
    return row
  }
  splits.replaceChildren(...result.splits.map((split, index) =>
    row(`Checkpoint ${index + 1}`, .88 + index * .24, share => clockText(split * share))))
  statistics.replaceChildren(
    row('Top speed', .48, share => `${Math.round(result.topSpeed * 3.6 * share)} km/h`),
    row('Distance', .66, share => result.distance < 1000
      ? `${Math.round(result.distance * share)} m` : `${(result.distance * share / 1000).toFixed(2)} km`),
  )
  for (const { field } of values) field.dataset.settled = 'false'
  let age = 0, lastSound = 0, done = false
  return (seconds: number): 'count' | 'lock' | 'done' | undefined => {
    if (done) return
    age += seconds
    let rolling = false, locked = false
    for (const { field, start, duration, format } of values) {
      if (field.dataset.settled === 'true') continue
      const share = Math.max(0, Math.min(1, (age - start) / duration))
      const value = format(1 - (1 - share) ** 2)
      if (field.textContent !== value) field.textContent = value
      if (share === 1) {
        field.dataset.settled = 'true'
        locked = true
      }
      else rolling = true
    }
    done = !rolling
    if (done) return 'done'
    if (locked || age > .21 && age - lastSound >= .055) {
      lastSound = age
      return locked ? 'lock' : 'count'
    }
  }
}

const resultTitles = {
  finish: 'FINISH', wreck: 'WRECKED', timeout: 'TIME UP', falseStart: 'FALSE START', engine: 'ENGINE BLOWN',
}

export function createRaceHud(root: HTMLElement, track: Track) {
  const hud = html('div', 'hud')
  const live = html('div', 'live')
  const timers = html('div', 'timers')
  const total = html('div', 'total')
  const totalTime = html('span', 'total-time')
  const remaining = html('div', 'remaining')
  const runningTime = html('div', 'running-time')
  const secondsUnit = html('span', 'seconds', 's')
  const remainingTime = html('span', 'remaining-time')
  const drain = html('div', 'drain')
  const fill = html('div', 'drain-fill')
  let outline = liveMap(track)

  total.append(html('span', 'label', 'LAP'), totalTime)
  runningTime.append(remainingTime, secondsUnit)
  drain.setAttribute('aria-hidden', 'true')
  drain.append(fill)
  remaining.append(html('span', 'label', 'Time'), runningTime, drain)
  timers.append(remaining, total)

  const notice = html('div', 'notice')
  notice.setAttribute('role', 'status')
  const turn = html('div', 'turn')
  const arrow = svg('svg', 'turn-arrow', { viewBox: '0 0 80 64', 'aria-hidden': 'true' })
  arrow.append(svg('path', 'arrow-shape', { d: 'M13,56V38Q13,19 33,19H47V7L70,27 47,47V35H33Q29,35 29,39V56Z' }))
  turn.append(arrow)
  const shiftFeedback = html('div', 'shift-feedback')
  shiftFeedback.setAttribute('role', 'status')
  const piston = html('img', 'broken-piston')
  piston.decoding = 'async'
  piston.alt = ''
  piston.src = new URL('./angry-broken-piston.png', import.meta.url).href
  live.append(timers, outline.map, notice, turn)

  const report = html('section', 'results')
  const resultTitle = html('h2', 'result-title')
  const resultTime = html('p', 'result-time')
  const splits = html('dl', 'splits')
  const statistics = html('dl', 'statistics')
  const resultDetails = html('div', 'result-detail')
  const resultHeader = html('div', 'result-header')
  report.setAttribute('aria-label', 'Race results')
  resultHeader.append(resultTitle, resultTime)
  resultDetails.append(splits, statistics)
  report.append(resultHeader, resultDetails)
  // The shift stamp can outlive the instruments while a blown engine plays out.
  hud.append(live, shiftFeedback, report)
  root.append(hud)

  let tally: ReturnType<typeof tallyResults> | undefined
  let scores: ReturnType<typeof scoreShow> | undefined
  let shiftTimer: ReturnType<typeof setTimeout> | undefined
  let checkpoint = 0, checkpointUntil = 0, turnUntil = 0
  let lastTurn: RaceFrame['turn']
  let noticeText = ''
  let previousX: number | undefined, previousZ: number | undefined, previousHeading: number | undefined
  outline.mark(0)
  setState('hidden')

  function setState(state: 'hidden' | 'driving' | 'brokenShift' | 'results') {
    if (hud.dataset.state === state) return
    if (state !== 'driving') clearShiftFeedback()
    hud.dataset.state = state
    live.setAttribute('aria-hidden', String(state !== 'driving'))
    report.setAttribute('aria-hidden', String(state !== 'results'))
  }

  function clearShiftFeedback() {
    clearTimeout(shiftTimer)
    shiftTimer = undefined
    shiftFeedback.replaceChildren()
  }

  function showShift(content: HTMLElement) {
    clearTimeout(shiftTimer)
    shiftFeedback.replaceChildren(content)
    shiftTimer = setTimeout(clearShiftFeedback, shiftNoticeMilliseconds)
  }

  function showNotice(text: string, kind?: 'count' | 'go' | 'checkpoint' | 'outside') {
    if (text === noticeText) return
    noticeText = text
    if (kind) {
      const stamp = html('span', 'stamp', text)
      stamp.dataset.kind = kind
      notice.replaceChildren(stamp)
    } else notice.replaceChildren()
  }

  function hide() {
    scores?.dispose()
    scores = undefined
    tally = undefined
    setState('hidden')
    checkpoint = checkpointUntil = turnUntil = 0
    lastTurn = undefined
    turn.dataset.visible = 'false'
    showNotice('')
    outline.mark(0)
  }

  return {
    hide,
    setTrack(next: Track) {
      if (next === track) return
      track = next
      outline = liveMap(next)
      live.replaceChildren(timers, outline.map, notice, turn)
      previousX = previousZ = previousHeading = undefined
      hide()
    },

    update(frame: RaceFrame) {
      if (hud.dataset.state === 'results') return
      setState('driving')
      const elapsedText = clockText(frame.elapsed)
      const unlimited = frame.remaining === Infinity
      if (secondsUnit.hidden !== unlimited) secondsUnit.hidden = unlimited
      const remainingText = unlimited ? '\u221e' : String(Math.ceil(Math.max(0, frame.remaining)))
      if (totalTime.textContent !== elapsedText) totalTime.textContent = elapsedText
      if (remainingTime.textContent !== remainingText) remainingTime.textContent = remainingText
      const critical = String(frame.elapsed > 0 && frame.remaining <= 5)
      if (remaining.dataset.critical !== critical) remaining.dataset.critical = critical
      const fraction = unlimited ? 1 : frame.budget > 0 ? Math.max(0, Math.min(1, frame.remaining / frame.budget)) : 0
      fill.style.transform = `scaleX(${fraction})`
      const [x, z] = frame.point
      if (previousX !== x || previousZ !== z || previousHeading !== frame.heading) {
        outline.move(frame.point, frame.heading)
        previousX = x
        previousZ = z
        previousHeading = frame.heading
      }
      if (frame.checkpoint !== checkpoint) {
        if (frame.checkpoint > checkpoint) {
          checkpointUntil = frame.elapsed + checkpointNoticeSeconds
          if (turnUntil > frame.elapsed) turnUntil += checkpointNoticeSeconds
        }
        checkpoint = frame.checkpoint
        outline.mark(checkpoint)
      }
      if (frame.offTrack) showNotice('OFF TRACK', 'outside')
      else if (frame.countdown === 0) showNotice('GO', 'go')
      else if (frame.countdown !== undefined) showNotice(String(frame.countdown), 'count')
      else if (frame.elapsed < checkpointUntil) showNotice('CHECKPOINT', 'checkpoint')
      else showNotice('')

      if (frame.offTrack) turnUntil = 0
      else {
        if (frame.turn && frame.turn !== lastTurn) turnUntil = Math.max(frame.elapsed, checkpointUntil) + turnNoticeSeconds
        lastTurn = frame.turn
      }
      const direction = frame.elapsed < turnUntil ? frame.turn ?? '' : ''
      // Leave the last direction in place until the fade has finished.
      if (direction && turn.dataset.direction !== direction) turn.dataset.direction = direction
      const visible = String(!!direction && frame.elapsed >= checkpointUntil)
      if (turn.dataset.visible !== visible) turn.dataset.visible = visible
    },

    clearShift: clearShiftFeedback,
    shift(grade: ShiftGrade) {
      if (hud.dataset.state !== 'driving') return
      const stamp = html('span', 'shift-stamp', grade === 'okay' ? 'GOOD ENOUGH!' : `${grade.toUpperCase()} SHIFT!`)
      stamp.dataset.grade = grade
      const sparks = html('span', 'shift-sparks')
      sparks.setAttribute('aria-hidden', 'true')
      stamp.append(sparks)
      stamp.style.animationDuration = `${shiftNoticeMilliseconds}ms`
      showShift(stamp)
    },
    brokenShift() {
      setState('brokenShift')
      showShift(piston)
    },

    results(result: RaceResult, reduced = false, summary?: ScoreSummary) {
      scores?.dispose()
      scores = summary && result.outcome === 'finish' ? scoreShow(report, summary, reduced) : undefined
      report.dataset.outcome = result.outcome
      resultTitle.textContent = resultTitles[result.outcome]
      tally = tallyResults(result, resultTime, splits, statistics)
      tally(reduced ? Infinity : 0)
      setState('results')
    },
    get resultsComplete() { return scores?.complete ?? true },
    advanceResults(seconds: number) {
      const cue = tally?.(seconds)
      return scores?.advance(seconds) ?? cue
    },
  }
}
