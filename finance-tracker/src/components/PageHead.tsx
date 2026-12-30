import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useShell } from '../context/ShellContext'
import { useTranslation } from '../i18n'
import { andNext, reducedMotion, slideIn } from '../utils/slideIn'
import { rememberScroll, takeScroll } from '../utils/scrollMemory'
import type { Page } from '../App'

const MONTH_TITLE: Page[] = ['dashboard', 'income', 'variable-expenses', 'fixed-expenses', 'household']
const RESTORE_MS = 1000

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n
  }
  return null
}

/**
 * First child of every page's scroller. On phones it holds the header, so it
 * scrolls away with the page and a one-line bar (page, month, sum) takes over.
 * On desktop the header stays in the shell and this is an invisible mark. On
 * both it slides the page in and returns to the same place after Back.
 */
export function PageHead({ summary, top = 20, side = 20, gap = 0 }: {
  /** The page's main figure for the one-line bar. */
  summary?: ReactNode
  /** Padding of the scroller around, and the gap between its children: the header has its own. */
  top?: number
  side?: number
  gap?: number
}) {
  const shell = useShell()
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLButtonElement>(null)
  const slide = shell?.slide ?? 0
  const view = shell ? `${shell.page}|${shell.year}-${shell.month}` : ''
  const viewRef = useRef(view)
  useLayoutEffect(() => { viewRef.current = view }, [view])
  const firstRun = useRef(true)

  useLayoutEffect(() => {
    if (!firstRun.current) return
    firstRun.current = false
    slideIn(andNext(ref.current, false), slide)
  }, [slide])

  // Back: return to the place this page was left at, once its list is long enough
  useLayoutEffect(() => {
    const el = ref.current && scrollerOf(ref.current)
    if (!el) return
    const save = () => rememberScroll(viewRef.current, el.scrollTop)
    el.addEventListener('scroll', save, { passive: true })
    const target = takeScroll(viewRef.current)
    let raf = 0
    const stop = () => cancelAnimationFrame(raf)
    if (target !== null) {
      const until = performance.now() + RESTORE_MS
      const go = () => {
        el.scrollTop = target
        if (Math.abs(el.scrollTop - target) > 2 && performance.now() < until) raf = requestAnimationFrame(go)
      }
      go()
      el.addEventListener('touchstart', stop, { passive: true, once: true })
      el.addEventListener('wheel', stop, { passive: true, once: true })
    }
    return () => {
      stop()
      el.removeEventListener('scroll', save)
      el.removeEventListener('touchstart', stop)
      el.removeEventListener('wheel', stop)
    }
  }, [])

  const hasHead = !!shell?.head
  useEffect(() => {
    const head = ref.current
    const bar = barRef.current
    const root = head && scrollerOf(head)
    if (!hasHead || !head || !bar || !root) return
    // Shown without a React render: this happens in the middle of a scroll
    const io = new IntersectionObserver(([entry]) => {
      bar.classList.toggle('is-shown', !entry.isIntersecting)
    }, { root, rootMargin: `-${bar.offsetHeight}px 0px 0px 0px` })
    io.observe(head)
    return () => io.disconnect()
  }, [hasHead])

  if (!shell) return null
  if (!shell.head) return <div ref={ref} className="page-head-mark" aria-hidden />

  const title: Record<Page, string> = {
    dashboard: t.nav.overview,
    income: t.nav.income,
    'variable-expenses': t.nav.expenses,
    'fixed-expenses': t.nav.fixed,
    categories: t.nav.categories,
    savings: t.nav.savings,
    annual: t.nav.annual,
    household: t.nav.household,
    search: t.nav.search,
    settings: t.nav.settings,
    'month-close': t.nav.overview,
  }
  return (
    <div ref={ref} className="page-head" style={{ margin: `-${top}px -${side}px ${top - gap}px` }}>
      {/* A shortcut to the top for a finger: the full header is right there for everyone else */}
      <button
        ref={barRef}
        type="button"
        className="page-bar"
        aria-hidden
        tabIndex={-1}
        onClick={() => { if (ref.current) scrollerOf(ref.current)?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }) }}
      >
        <span className="page-bar-title">
          {title[shell.page]}
          {MONTH_TITLE.includes(shell.page) && <span> · {t.months[shell.month - 1]}</span>}
        </span>
        {summary != null && <b>{summary}</b>}
      </button>
      {shell.head}
    </div>
  )
}
