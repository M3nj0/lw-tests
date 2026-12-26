import type { ScoreSummary, Standings } from './score.ts'

type Board = ScoreSummary['times']
type Cue = 'count' | 'lock' | 'done'

const timing = {
  tally: 1, title: .28, lineGap: .9, lineDuration: .46, bonusDuration: .56,
  fade: 5.85, boards: 6.15, newMarks: 6.74, rank: 7.55, done: 8.44,
}
const numberFormat = new Intl.NumberFormat('en-US')

function html<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, name: string, text?: string) {
  const element = document.createElement(tag)
  element.className = `srb-score-${name}`
  if (text !== undefined) element.textContent = text
  return element
}

function put(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value
}

function points(value: number, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  return `${sign}${numberFormat.format(Math.abs(value))}`
}

function duration(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60000)
  const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')
  return `${minutes}:${seconds}.${String(milliseconds % 1000).padStart(3, '0')}`
}

function progress(age: number, start: number, end: number) {
  const linear = Math.max(0, Math.min(1, (age - start) / (end - start)))
  return 1 - (1 - linear) ** 2
}

function status(row: HTMLElement, age: number, start: number, end: number) {
  const next = age < start - timing.title ? 'waiting' : age < start ? 'title' : age < end ? 'rolling' : 'locked'
  if (row.dataset.stage !== next) row.dataset.stage = next
  return next
}

function trophy() {
  const namespace = 'http://www.w3.org/2000/svg'
  const icon = document.createElementNS(namespace, 'svg')
  icon.setAttribute('class', 'srb-score-trophy')
  icon.setAttribute('viewBox', '0 0 116 100')
  icon.setAttribute('aria-hidden', 'true')
  const drawing = [
    ['trophy-sweep', 'M10 72h22M4 81h38M84 23h21m-16-9h22M2 32h20m73 39h15'],
    ['trophy-handles', 'M35 21H17l3 15c2 11 8 15 21 17m40-32h18l-3 15c-2 11-8 15-21 17'],
    ['trophy-body', 'M33 13h50l-5 29c-2 11-8 18-16 20v12h11l6 10v5H37v-5l6-10h11V62c-8-2-14-9-16-20z'],
    ['trophy-star', 'm58 22 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z'],
    ['trophy-glint', 'M30 7v12m-6-6h12m53 39v14m-7-7h14M49 85h18'],
  ]
  for (const [name, path] of drawing) {
    const shape = document.createElementNS(namespace, 'path')
    shape.setAttribute('class', `srb-score-${name}`)
    shape.setAttribute('d', path)
    icon.append(shape)
  }
  return icon
}

function calculation(summary: ScoreSummary) {
  const panel = html('section', 'tally')
  panel.setAttribute('aria-label', 'Score calculation')
  const badge = html('div', 'trophy-frame')
  badge.append(trophy())
  const list = html('ol', 'lines')
  const bonusList = html('ul', 'bonuses')
  const total = html('div', 'total')
  const totalValue = html('span', 'total-value', '0')
  total.append(html('span', 'total-label', 'Total'), totalValue)

  const lines = summary.lines.map(({ label, points: score }, index) => {
    const row = html('li', 'point-row')
    const star = html('span', 'star', score > 0 ? '★' : '')
    star.setAttribute('aria-hidden', 'true')
    row.dataset.loss = String(score < 0)
    row.dataset.stage = 'waiting'
    const value = html('span', 'row-value')
    row.append(star, html('span', 'row-label', label), value)
    list.append(row)
    const start = timing.tally + index * timing.lineGap + timing.title
    return { row, value, score, start, end: start + timing.lineDuration }
  })

  const cleanRun = summary.bonuses[0]
  const bonus = cleanRun ? html('li', 'bonus-row') : undefined
  if (cleanRun && bonus) {
    bonus.dataset.stage = 'waiting'
    bonus.append(html('span', 'bonus-label', cleanRun.label), html('span', 'bonus-value', `×${cleanRun.factor}`))
    bonusList.append(bonus)
  }

  const lineEnd = lines.at(-1)?.end ?? timing.tally
  const bonusStart = timing.tally + lines.length * timing.lineGap + timing.title
  const bonusEnd = bonusStart + timing.bonusDuration
  const lockTimes = lines.map(({ end }) => end)
  if (bonus) lockTimes.push(bonusEnd)
  const body = html('div', 'tally-body')
  body.append(list, bonusList, total)
  panel.append(badge, body)

  return {
    panel, lockTimes,
    advance(age: number) {
      let sum = 0, rolling = false
      for (const { row, value, score, start, end } of lines) {
        const stage = status(row, age, start, end)
        if (stage === 'waiting' || stage === 'title') continue
        const earned = Math.round(score * progress(age, start, end))
        put(value, points(earned, true))
        sum += earned
        rolling ||= stage === 'rolling'
      }
      const base = Math.max(0, sum)
      sum = age >= lineEnd && !bonus ? summary.total : base
      let totalStage = age < lineEnd ? 'base' : 'locked-base'
      if (bonus) {
        const stage = status(bonus, age, bonusStart, bonusEnd)
        if (stage === 'rolling' || stage === 'locked') {
          const share = progress(age, bonusStart, bonusEnd)
          sum = Math.round(base + (summary.total - base) * share)
          totalStage = stage === 'rolling' ? 'multiplying' : 'locked-bonus'
          rolling ||= stage === 'rolling'
        }
      }
      put(totalValue, points(sum))
      if (total.dataset.stage !== totalStage) total.dataset.stage = totalStage
      return rolling
    },
  }
}

const boardDetails = {
  times: { title: 'Best Time Ever', column: 'Time', format: duration },
  scores: { title: 'Top Players', column: 'Points', format: points },
}

function leaderboardTable(kind: keyof Standings, entries: Standings['times']) {
  const { title, column, format } = boardDetails[kind]
  const table = html('table', 'board')
  const caption = html('caption', 'board-title', title)
  const columns = document.createElement('colgroup')
  columns.append(html('col', 'rank-col'), html('col', 'nickname-col'), html('col', 'plate-col'), html('col', 'value-col'))
  const header = html('thead', 'board-header')
  const heading = document.createElement('tr')
  for (const label of ['Rank', 'Driver', 'Plate', column]) {
    const cell = html('th', 'visually-hidden', label)
    cell.setAttribute('scope', 'col')
    heading.append(cell)
  }
  header.append(heading)
  const body = document.createElement('tbody')
  table.append(caption, columns, header, body)
  const rows = entries.map(({ nickname, plate, value, player }, index) => {
    const row = html('tr', 'board-row')
    if (player) row.dataset.player = 'true'
    const rank = html('td', 'rank', String(index + 1))
    const name = html('th', 'nickname', nickname)
    name.setAttribute('scope', 'row')
    const mark = html('td', 'board-value', value === null ? '—' : format(value))
    row.append(rank, name, html('td', 'plate', plate), mark)
    body.append(row)
    return { row, rank, mark, index }
  })
  return { table, body, rows, format }
}

function leaderboard(kind: keyof Standings, board: Board, reduced: boolean) {
  const entries = reduced ? board.after : board.before
  const { table, body, rows, format } = leaderboardTable(kind, entries)
  const before = entries.findIndex(entry => entry.player)
  const after = board.after.findIndex(entry => entry.player)
  const player = rows[before]
  const previous = entries[before]?.value
  const next = board.after[after]?.value
  let settled = reduced

  function rise(animate: boolean) {
    const ordered = [...rows]
    ordered.splice(before, 1)
    ordered.splice(after, 0, player)
    ordered.forEach(({ row, rank, index }, position) => {
      put(rank, String(position + 1))
      if (!animate || position === index) return
      row.style.setProperty('--srb-score-move', String(index - position))
      row.dataset.moving = 'true'
    })
    body.replaceChildren(...ordered.map(({ row }) => row))
  }

  return {
    table,
    advance(age: number, animate: boolean) {
      if (settled || !player || age < timing.newMarks) return false
      if (age >= timing.rank) {
        settled = true
        put(player.mark, next == null ? '—' : format(next))
        if (animate) player.row.dataset.markLocked = 'true'
        if (after >= 0 && after < before) rise(animate)
        return false
      }
      if (next == null || next === previous) return false
      const start = previous ?? 0
      put(player.mark, format(Math.round(start + (next - start) * progress(age, timing.newMarks, timing.rank))))
      return true
    },
  }
}

export function scoreMenu(menu: HTMLElement) {
  const section = html('div', 'menu')
  const boards = html('div', 'boards')
  section.append(boards)
  menu.append(section)
  return (standings: Standings) => {
    boards.replaceChildren(leaderboardTable('times', standings.times).table, leaderboardTable('scores', standings.scores).table)
  }
}

export function scoreShow(report: HTMLElement, summary: ScoreSummary, reduced: boolean) {
  const stage = html('div', 'show')
  const boards = html('div', 'boards')
  const times = leaderboard('times', summary.times, reduced)
  const scores = leaderboard('scores', summary.scores, reduced)
  const tally = reduced ? undefined : calculation(summary)
  boards.append(times.table, scores.table)
  boards.hidden = !reduced
  if (tally) stage.append(tally.panel)
  stage.append(boards)
  stage.dataset.phase = reduced ? 'boards' : 'waiting'
  if (reduced) stage.dataset.reduced = 'true'
  report.classList.add('srb-score-report')
  report.append(stage)

  let age = 0, lastSound = 0, done = reduced
  return {
    advance(seconds: number): Cue | undefined {
      if (!tally || done) return
      const previous = age
      age += seconds
      let rolling = false
      if (age >= timing.boards) {
        if (stage.dataset.phase !== 'boards') {
          stage.dataset.phase = 'boards'
          tally.panel.hidden = true
          boards.hidden = false
        }
        const animate = age < timing.done
        const timeRolling = times.advance(age, animate)
        const scoreRolling = scores.advance(age, animate)
        rolling = timeRolling || scoreRolling
      } else if (age >= timing.tally) {
        const phase = age >= timing.fade ? 'fading' : 'tally'
        if (stage.dataset.phase !== phase) stage.dataset.phase = phase
        rolling = tally.advance(age)
      }
      if (age >= timing.done) {
        done = true
        return 'done'
      }
      const crossed = (time: number) => previous < time && age >= time
      if (crossed(timing.boards) || crossed(timing.rank) || tally.lockTimes.some(crossed)) {
        lastSound = age
        return 'lock'
      }
      if (rolling && age - lastSound >= .058) {
        lastSound = age
        return 'count'
      }
    },
    dispose() {
      done = true
      stage.remove()
      report.classList.remove('srb-score-report')
    },
  }
}
