import type { MenuPage } from './track-records.ts'
import type { ScoreSummary, Standings } from './score.ts'

type Board = ScoreSummary['times']
type Cue = 'count' | 'lock' | 'done'

const firstAward = 2.5, awardSeconds = 1.2, countFrom = .32, countUntil = .88
const pageSeconds = 3.65, rankTime = 1.4, newMarks = .59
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

export function points(value: number, signed = false) {
  const sign = value < 0 ? '−' : signed && value > 0 ? '+' : ''
  return `${sign}${numberFormat.format(Math.abs(value))}`
}

export function duration(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60000)
  const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')
  return `${minutes}:${seconds}.${String(milliseconds % 1000).padStart(3, '0')}`
}

function progress(age: number, start: number, end: number) {
  const linear = Math.max(0, Math.min(1, (age - start) / (end - start)))
  return 1 - (1 - linear) ** 2
}

function calculation(summary: ScoreSummary) {
  const panel = html('section', 'tally')
  panel.setAttribute('aria-label', 'Score calculation')
  const row = html('div', 'point-row')
  const label = html('span', 'row-label')
  const amount = html('span', 'row-value')
  row.append(label, amount)
  const total = html('div', 'total')
  const value = html('span', 'total-value', '0')
  const sparks = html('span', 'stars')
  sparks.setAttribute('aria-hidden', 'true')
  total.append(value, sparks)
  const history = html('ol', 'history')
  panel.append(row, total, history)

  let sum = 0, current = -1
  const awards = summary.lines.filter(line => line.points !== 0).map(line => {
    const from = sum
    sum += line.points
    return { label: line.label, amount: points(line.points, true), from, to: sum }
  })
  for (const bonus of summary.bonuses) {
    if (!sum) break
    const from = sum
    sum *= bonus.factor
    awards.push({ label: bonus.label, amount: '\u00d7' + bonus.factor, from, to: sum })
  }
  const ends = awards.map((_, i) => firstAward + i * awardSeconds + countUntil)
  let recorded = 0
  function settle(index: number) {
    while (recorded < Math.min(index, awards.length)) {
      const award = awards[recorded]
      const line = html('li', 'earned')
      line.dataset.loss = String(award.to < award.from)
      line.append(html('span', 'earned-name', award.label), html('span', 'earned-amount', award.amount))
      history.append(line)
      // Measure only at the handoff. A late frame fills missed rows in place.
      if (recorded === current && line.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const from = row.getBoundingClientRect(), to = line.getBoundingClientRect()
        const x = from.left + from.width / 2 - to.left - to.width / 2
        const y = from.top + from.height / 2 - to.top - to.height / 2
        line.animate([
          { transform: 'translate(' + x + 'px,' + y + 'px) scale(1.25)', opacity: .5 },
          { transform: 'none', opacity: 1 },
        ], { duration: 330, easing: 'cubic-bezier(.16,.86,.3,1)' })
      }
      recorded++
    }
  }
  const finalAt = firstAward + awards.length * awardSeconds
  return {
    panel, finalAt, ends,
    advance(age: number) {
      const index = Math.floor((age - firstAward) / awardSeconds)
      settle(index)
      if (index >= awards.length) {
        put(label, 'Final score')
        put(amount, '')
        put(value, points(summary.total))
        panel.dataset.stage = 'final'
        panel.dataset.loss = 'false'
        return false
      }
      const award = awards[index]
      const time = age - firstAward - index * awardSeconds
      const state = time < countFrom ? 'title' : time < countUntil ? 'rolling' : 'locked'
      if (current !== index) {
        current = index
        put(label, award.label)
        put(amount, award.amount)
        panel.dataset.loss = String(award.to < award.from)
      }
      if (panel.dataset.stage !== state) panel.dataset.stage = state
      const earned = Math.round(award.from + (award.to - award.from) * progress(time, countFrom, countUntil))
      put(value, points(earned))
      return state === 'rolling'
    },
  }
}

export function mainPage({ times, scores }: Pick<ScoreSummary, 'times' | 'scores'>): MenuPage {
  return { title: 'All Time', tables: [
    { title: 'Best Time Ever', board: times, format: duration },
    { title: 'Top Players', board: scores, format: points },
  ] }
}

function leaderboardTable(title: string, entries: Standings['times'], format: (value: number) => string) {
  const column = format === duration ? 'Time' : format === points ? 'Points' : 'Mark'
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
  const rows: { row: HTMLTableRowElement; rank: HTMLTableCellElement; mark: HTMLTableCellElement; index: number }[] = []
  for (const { nickname, plate, value, player } of entries) {
    if (value === null) continue
    const index = rows.length
    const row = html('tr', 'board-row')
    if (player) row.dataset.player = 'true'
    const rank = html('td', 'rank', String(index + 1))
    const name = html('th', 'nickname', nickname)
    name.setAttribute('scope', 'row')
    const mark = html('td', 'board-value', format(value))
    row.append(rank, name, html('td', 'plate', plate), mark)
    body.append(row)
    rows.push({ row, rank, mark, index })
  }
  return { table, body, rows }
}

export function leaderboard(title: string, board: Board, format: (value: number) => string, reduced: boolean) {
  const standings = board.after.filter(entry => entry.value !== null)
  const after = standings.findIndex(entry => entry.player)
  const recorded = standings[after]
  const previous = board.before.find(entry => entry.player)?.value
  const next = recorded?.value
  let entries = board.before
  if (reduced || next == null) entries = standings
  else if (previous == null) entries = [...board.before.filter(entry => !entry.player), recorded]
  const { table, body, rows } = leaderboardTable(title, entries, format)
  const before = rows.findIndex(({ row }) => row.dataset.player === 'true')
  const player = rows[before]
  let settled = reduced || next == null || (previous == null && after === before)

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
      if (settled || !player || next == null || age < newMarks) return false
      if (age >= rankTime) {
        settled = true
        put(player.mark, format(next))
        if (animate) player.row.dataset.markLocked = 'true'
        if (after >= 0 && after !== before) rise(animate)
        return false
      }
      if (previous == null || next === previous) return false
      put(player.mark, format(Math.round(previous + (next - previous) * progress(age, newMarks, rankTime))))
      return true
    },
  }
}

export function scoreShow(report: HTMLElement, summary: ScoreSummary, reduced: boolean) {
  const stage = html('div', 'show')
  const boards = html('div', 'boards')
  const tally = calculation(summary)
  const pages = summary.pages ?? [mainPage(summary)]
  const changed = pages.flatMap(page => page.tables).filter(({ board }) =>
    board.before.findIndex(row => row.player) !== board.after.findIndex(row => row.player))
  const selected = changed.length ? changed : pages.find(page => page.daily)?.tables ?? mainPage(summary).tables
  const count = Math.ceil(selected.length / 2)
  const start = (reduced ? 0 : tally.finalAt) + 2.45
  const end = start + count * pageSeconds
  report.classList.add('srb-score-report')
  report.append(stage)
  stage.append(tally.panel, boards)
  boards.hidden = true
  stage.dataset.phase = 'waiting'
  let age = 0, lastSound = 0, done = false, page = -1
  let tables: ReturnType<typeof leaderboard>[] = []

  function display(index: number) {
    page = index
    stage.dataset.phase = 'boards'
    tally.panel.hidden = true
    boards.hidden = false
    tables = selected.slice(index * 2, index * 2 + 2).map(({ title, board, format }) =>
      leaderboard(title, board, format, reduced))
    boards.dataset.single = String(tables.length === 1)
    boards.replaceChildren(...tables.map(({ table }) => table))
  }

  if (reduced) {
    stage.dataset.reduced = 'true'
    stage.dataset.phase = 'tally'
    tally.advance(Infinity)
  }

  return {
    get complete() { return done },
    advance(seconds: number): Cue | undefined {
      if (done) return
      const previous = age
      age += seconds
      const crossed = (time: number) => previous < time && age >= time
      let rolling = false, lock = false
      if (age >= start) {
        const index = Math.min(count - 1, Math.floor((age - start) / pageSeconds))
        const opened = start + index * pageSeconds
        if (index !== page) display(index)
        const elapsed = age - opened
        const leaving = !reduced && index < count - 1 && elapsed >= pageSeconds - .25
        if (boards.dataset.leaving !== String(leaving)) boards.dataset.leaving = String(leaving)
        for (const table of tables) {
          if (table.advance(elapsed, elapsed < 2.29)) rolling = true
        }
        lock = crossed(opened) || crossed(opened + rankTime)
      } else if (!reduced && age >= firstAward) {
        stage.dataset.phase = age >= start - .3 ? 'fading' : 'tally'
        rolling = tally.advance(age)
        lock = tally.ends.some(crossed) || crossed(tally.finalAt)
      }
      if (age >= end) {
        done = true
        return reduced ? undefined : 'done'
      }
      if (reduced) return
      if (lock || rolling && age - lastSound >= .058) {
        lastSound = age
        return lock ? 'lock' : 'count'
      }
    },
    dispose() {
      done = true
      stage.remove()
      report.classList.remove('srb-score-report')
    },
  }
}
