/** A drag shorter than this springs back. */
export const SWIPE_MIN = 60
/** Room the phone's own Back gesture needs at the edges of the screen. */
export const EDGE = 24
const LOCK = 8

export interface SwipeHost {
  canGo: (step: -1 | 1) => boolean
  /** The direction is clear, the finger is still down. */
  onAim: (step: -1 | 1) => void
  onStep: (step: -1 | 1) => void
}

/** How far the card moves for a finger `dx` away: it resists where there is no month. */
export function dragOffset(dx: number, allowed: boolean): number {
  return allowed ? dx * 0.9 : dx * 0.2
}

/** Dragging left shows the next month, dragging right the previous one. */
export function swipeStep(dx: number): -1 | 1 {
  return dx < 0 ? 1 : -1
}

/** Moves `el` with the finger and reports a finished swipe. Returns a cleanup. */
export function followSwipe(el: HTMLElement, host: SwipeHost): () => void {
  let x0 = 0
  let y0 = 0
  let dx = 0
  let mode: 'off' | 'wait' | 'drag' = 'off'
  let swallowClick = false

  const start = (e: TouchEvent) => {
    const touch = e.touches[0]
    swallowClick = false
    mode = e.touches.length === 1 && touch.clientX > EDGE && touch.clientX < window.innerWidth - EDGE ? 'wait' : 'off'
    x0 = touch.clientX
    y0 = touch.clientY
    dx = 0
  }
  const move = (e: TouchEvent) => {
    if (mode === 'off') return
    dx = e.touches[0].clientX - x0
    const dy = e.touches[0].clientY - y0
    if (mode === 'wait') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK) return
      if (Math.abs(dx) < Math.abs(dy) * 1.3) { mode = 'off'; return }
      mode = 'drag'
      swallowClick = true
      const step = swipeStep(dx)
      if (host.canGo(step)) host.onAim(step)
    }
    // The page must not start its pull-to-refresh or scroll under a sideways drag
    e.stopPropagation()
    if (e.cancelable) e.preventDefault()
    el.style.transform = `translateX(${dragOffset(dx, host.canGo(swipeStep(dx)))}px)`
  }
  const end = (e: TouchEvent) => {
    if (mode !== 'drag') { mode = 'off'; return }
    mode = 'off'
    const from = el.style.transform
    el.style.transform = ''
    const step = swipeStep(dx)
    if (e.type === 'touchend' && Math.abs(dx) >= SWIPE_MIN && host.canGo(step)) { host.onStep(step); return }
    el.animate([{ transform: from }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' })
  }
  // The touch that dragged the card must not also press a button on it
  const click = (e: MouseEvent) => {
    if (!swallowClick) return
    swallowClick = false
    e.stopPropagation()
    e.preventDefault()
  }

  el.addEventListener('touchstart', start, { passive: true })
  el.addEventListener('touchmove', move, { passive: false })
  el.addEventListener('touchend', end)
  el.addEventListener('touchcancel', end)
  el.addEventListener('click', click, true)
  return () => {
    el.removeEventListener('touchstart', start)
    el.removeEventListener('touchmove', move)
    el.removeEventListener('touchend', end)
    el.removeEventListener('touchcancel', end)
    el.removeEventListener('click', click, true)
  }
}
