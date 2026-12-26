import type { Board } from './score.ts'
import { leaderboard } from './score-show.ts'
import type { MenuPage } from './track-records.ts'

const riseSeconds = 2.29
const pageMilliseconds = 10000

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
  let dots: HTMLButtonElement[] = []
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
    page.setAttribute('aria-label', current.title)
    dots.forEach((dot, i) => dot.setAttribute('aria-current', String(index === i)))
    boards.dataset.single = String(current.tables.length === 1)
    const tables = current.tables.map(({ title, board, format }) => leaderboard(title, board, format, !animate || !rises(board)))
    boards.replaceChildren(...tables.map(({ table }) => table))
    return tables
  }

  // Replay improved pages once, then cycle through the complete set.
  let pending: number[] = []
  function play(position: number, animate = false) {
    stop()
    const tables = draw(position, animate && !motion.matches)
    const start = view.performance.now()
    function advance(now: number) {
      animation = undefined
      if (!visible()) return
      const age = (now - start) / 1000
      for (const table of tables) table.advance(age, age < riseSeconds)
      if (age < riseSeconds) animation = view.requestAnimationFrame(advance)
    }
    if (animate && !motion.matches) animation = view.requestAnimationFrame(advance)
    if (pages.length > 1) {
      pause = view.setTimeout(() => {
        if (!visible()) return
        const next = pending.shift()
        play(next ?? (index + 1) % pages.length, next !== undefined)
      }, pageMilliseconds)
    }
  }

  function navigate(position: number) {
    if (!visible() || pages.length <= 1) return
    pending = []
    play((position + pages.length) % pages.length)
  }

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (!visible() || pages.length <= 1) return
    const target = event.target as Element | null
    if (target?.closest?.('input, select, textarea, [contenteditable], [role="dialog"]')) return
    event.preventDefault()
    navigate(index + (event.key === 'ArrowLeft' ? -1 : 1))
    if (dots.includes(document.activeElement as HTMLButtonElement)) dots[index].focus({ preventScroll: true })
  }, { signal })
  motion.addEventListener('change', () => {
    if (!motion.matches || !visible()) return
    play(index)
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
    dots = pages.map(({ tables }, i) => {
      const dot = document.createElement('button')
      dot.type = 'button'
      dot.className = 'srb-score-page-dot'
      dot.setAttribute('aria-label', tables.map(table => table.title).join(', '))
      dot.addEventListener('click', () => navigate(i))
      return dot
    })
    navigation.replaceChildren(...dots)
    if (!pages.length) return
    pending = pages.flatMap(({ tables }, position) => tables.some(({ board }) => rises(board)) ? [position] : [])
    const first = pending.shift()
    play(first ?? 0, first !== undefined)
  }
}
