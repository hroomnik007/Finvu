import { reducedMotion } from './slideIn'

const TIMING: KeyframeAnimationOptions = { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' }
const FOLD = 'button[aria-expanded]:not([aria-haspopup])'

/**
 * Anything that unfolds in a page (every button with aria-expanded): what is below
 * glides to its new place instead of jumping, the opened part fades in. Only
 * transforms are animated, so the page is laid out once.
 */
export function smoothFolds(): () => void {
  const onClick = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>(FOLD) : null
    if (!button || !button.closest('main, .dlg') || reducedMotion()) return
    const levels: { parent: HTMLElement; self: HTMLElement; before: Map<Element, number> }[] = []
    for (let el: HTMLElement = button; el.parentElement && !el.matches('main, .dlg'); el = el.parentElement) {
      const before = new Map<Element, number>()
      for (const child of el.parentElement.children) before.set(child, child.getBoundingClientRect().top)
      levels.push({ parent: el.parentElement, self: el, before })
      // Above the element that scrolls nothing moves
      if (/(auto|scroll)/.test(getComputedStyle(el.parentElement).overflowY)) break
    }
    requestAnimationFrame(() => {
      const still = levels.find(l => l.self.isConnected)
      if (!still) return
      // Counted from the tapped row, so a page scrolling at the same time does not matter
      const scrolledBy = still.self.getBoundingClientRect().top - still.before.get(still.self)!
      for (const { parent, before } of levels) {
        if (!parent.isConnected) continue
        for (const child of parent.children) {
          const was = before.get(child)
          if (was === undefined) { child.animate([{ opacity: 0 }, { opacity: 1 }], TIMING); continue }
          const moved = child.getBoundingClientRect().top - was - scrolledBy
          if (Math.abs(moved) > 1) child.animate([{ transform: `translateY(${-moved}px)` }, { transform: 'none' }], TIMING)
        }
      }
    })
  }
  document.addEventListener('click', onClick, true)
  return () => document.removeEventListener('click', onClick, true)
}
