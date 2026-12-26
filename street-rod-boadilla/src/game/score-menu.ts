import type { Board } from './score.ts'
import { leaderboard } from './score-show.ts'
import type { MenuPage } from './track-records.ts'

const riseSeconds = 2.29
const readingMilliseconds = 2500

function rises({ before, after }: Board) {
  const previous = before.findIndex(entry => entry.player)
  const current = after.findIndex(entry => entry.player)
  return current >= 0 && current < previous
}

export function scoreMenu(modes: HTMLElement, signal: AbortSignal) {
  const document = modes.ownerDocument
  const view = document.defaultView!
  const motion = view.matchMedia('(prefers-reduced-motion: reduce)')

  const section = document.createElement('div')
  section.className = 'srb-score-menu'
  const page = document.createElement('div')
  page.className = 'srb-score-menu-page'
  page.setAttribute('role', 'group')
  const boards = document.createElement('div')
  boards.className = 'srb-score-boards'
  page.append(boards)

  const navigation = document.createElement('nav')
  navigation.className = 'srb-score-page-nav'
  navigation.setAttribute('aria-label', 'Leaderboard pages')
  function arrow(name: 'prev' | 'next', label: string, shortcut: string) {
    const button = document.createElement('button')
    button.className = `srb-score-page-${name}`
    button.type = 'button'
    button.setAttribute('aria-label', label)
    button.setAttribute('aria-keyshortcuts', shortcut)
    return button
  }
  const previous = arrow('prev', 'Previous leaderboard page', 'ArrowLeft')
  const next = arrow('next', 'Next leaderboard page', 'ArrowRight')
  const counter = document.createElement('span')
  counter.className = 'srb-score-page-count'
  counter.setAttribute('role', 'status')
  navigation.append(previous, counter, next)
  section.append(page, navigation)
  section.hidden = true
  modes.append(section)

  let pages: MenuPage[] = [], index = 0
  let animation: number | undefined, pause: number | undefined

  function stop() {
    if (animation !== undefined) view.cancelAnimationFrame(animation)
    view.clearTimeout(pause)
    animation = pause = undefined
  }

  function visible() {
    return !modes.hidden && !section.hidden && !signal.aborted && !document.querySelector('dialog[open]')
  }

  function draw(position: number, animate: boolean) {
    index = position
    const current = pages[index]
    const count = `${index + 1} / ${pages.length}`
    counter.textContent = count
    counter.setAttribute('aria-label', `${current.title}, page ${index + 1} of ${pages.length}`)
    page.setAttribute('aria-label', current.title)
    previous.setAttribute('aria-disabled', String(index === 0))
    next.setAttribute('aria-disabled', String(index === pages.length - 1))
    boards.dataset.single = String(current.tables.length === 1)
    const tables = current.tables.map(({ title, board, format }) => leaderboard(title, board, format, !animate || !rises(board)))
    boards.replaceChildren(...tables.map(({ table }) => table))
    return tables
  }

  function play(sequence: readonly number[], step: number) {
    const tables = draw(sequence[step], true)
    const start = view.performance.now()
    function advance(now: number) {
      animation = undefined
      if (!visible()) return
      const age = (now - start) / 1000
      for (const table of tables) table.advance(age, age < riseSeconds)
      if (age < riseSeconds) animation = view.requestAnimationFrame(advance)
      else if (step + 1 < sequence.length) {
        pause = view.setTimeout(() => {
          pause = undefined
          if (visible()) play(sequence, step + 1)
        }, readingMilliseconds)
      }
    }
    animation = view.requestAnimationFrame(advance)
  }

  function navigate(offset: number) {
    if (!visible() || pages.length <= 1) return
    stop()
    draw(Math.max(0, Math.min(pages.length - 1, index + offset)), false)
  }

  previous.addEventListener('click', () => navigate(-1), { signal })
  next.addEventListener('click', () => navigate(1), { signal })
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (!visible() || pages.length <= 1) return
    const target = event.target as Element | null
    if (target?.closest?.('input, select, textarea, [contenteditable], [role="dialog"]')) return
    event.preventDefault()
    navigate(event.key === 'ArrowLeft' ? -1 : 1)
  }, { signal })
  motion.addEventListener('change', () => {
    if (!motion.matches || !visible()) return
    stop()
    draw(index, false)
  }, { signal })

  const visibility = new view.MutationObserver(() => {
    if (modes.hidden) stop()
  })
  visibility.observe(modes, { attributes: true, attributeFilter: ['hidden'] })
  if (!signal.aborted) signal.addEventListener('abort', () => {
    stop()
    visibility.disconnect()
    section.hidden = true
  }, { once: true })
  else visibility.disconnect()

  return (nextPages: MenuPage[]) => {
    if (signal.aborted) return
    stop()
    pages = nextPages
    section.hidden = pages.length === 0
    navigation.hidden = pages.length <= 1
    if (!pages.length) return
    const improved = pages.flatMap(({ tables }, position) => tables.some(({ board }) => rises(board)) ? [position] : [])
    if (improved.length && !motion.matches) play(improved, 0)
    else draw(improved[0] ?? 0, false)
  }
}
