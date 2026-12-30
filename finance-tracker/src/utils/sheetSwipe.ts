/** Pull-down-to-close of a bottom sheet (`.dlg` on phones), driven by useModalA11y. */

const SLOP = 6
const FLICK_MIN = 30
const FLICK_SPEED = 0.5 // px per ms
const OUT_MS = 200

/** Far enough (a third of the sheet, at most 140 px) or a quick flick closes it. */
export function swipeCloses(distance: number, speed: number, height: number): boolean {
  return distance > Math.min(140, height / 3) || (distance > FLICK_MIN && speed > FLICK_SPEED)
}

export function sheetSwipe(panel: HTMLElement) {
  let mode: 'off' | 'wait' | 'drag' = 'off'
  let offset = 0, speed = 0, lastAt = 0
  let closing = false
  let timer: ReturnType<typeof setTimeout> | undefined
  // `translate`, not `transform`: the slide-in animation keeps hold of transform
  const place = (y: number, animate: boolean) => {
    panel.style.transition = animate ? `translate ${OUT_MS}ms ease-out` : 'none'
    panel.style.translate = y > 0 ? `0 ${y}px` : ''
  }
  return {
    start(allowed: boolean) {
      if (closing) return
      mode = allowed && panel.classList.contains('dlg') && window.matchMedia('(max-width: 767px)').matches ? 'wait' : 'off'
      offset = 0; speed = 0
    },
    /** True while the sheet follows the finger (the caller then blocks scrolling). */
    move(dx: number, dy: number, mayScroll: () => boolean): boolean {
      if (mode === 'wait') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return false
        mode = dy > Math.abs(dx) && !mayScroll() ? 'drag' : 'off'
        lastAt = performance.now()
      }
      if (mode !== 'drag') return false
      const next = Math.max(0, dy - SLOP)
      const now = performance.now()
      if (now > lastAt) { speed = 0.4 * speed + 0.6 * (next - offset) / (now - lastAt); lastAt = now } // smoothed: single steps are uneven
      offset = next
      place(offset, false)
      return true
    },
    /** `close` is left out when the browser cancelled the touch. */
    end(close?: () => void) {
      if (mode !== 'drag') { if (!closing) mode = 'off'; return }
      mode = 'off'
      // A finger that stopped before lifting is not a flick
      if (performance.now() - lastAt > 80) speed = 0
      if (!close || !swipeCloses(offset, speed, panel.offsetHeight)) { place(0, true); return }
      closing = true
      place(panel.offsetHeight, true)
      timer = setTimeout(() => {
        close()
        // Still open: a save is running or the dialog moved on to another step
        timer = setTimeout(() => { closing = false; place(0, true) }, 50)
      }, OUT_MS)
    },
    dispose() {
      clearTimeout(timer)
      panel.style.translate = ''
      panel.style.transition = ''
    },
  }
}
