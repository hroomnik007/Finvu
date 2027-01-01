import { reducedMotion } from './slideIn'

/**
 * Anything that unfolds in a page (every button with aria-expanded). React puts the
 * new content in place at once; from the same frame on this plays the way there:
 * the card grows or shrinks, what is under the opened part moves with its edge, the
 * part that closes fades where it was, and the page scrolls along. All of it is set
 * together in each frame, so the page never jumps, not even at its very end, where a
 * shorter card leaves it nothing to scroll.
 */
const MS = 280
const FOLD = 'button[aria-expanded]:not([aria-haspopup])'
const END = 'main, .dlg'

interface Level { parent: HTMLElement; self: HTMLElement; before: Map<HTMLElement, Box> }
interface Box { top: number; left: number; width: number; height: number }

/** How far the scroller has to move so the box is seen whole, from its top when it is taller than the room. */
export function revealBy(top: number, bottom: number, roomTop: number, roomBottom: number): number {
  if (top < roomTop || bottom - top > roomBottom - roomTop) return top - roomTop
  return Math.max(0, bottom - roomBottom)
}

// ── What has to be seen after a tap ───────────────────────────────────────

let wanted: HTMLElement | null = null

/** Brings the element into view: together with the card that unfolds, or on its own. */
export function requestReveal(el: HTMLElement): void {
  wanted = el
  requestAnimationFrame(() => {
    if (wanted !== el) return
    wanted = null
    const scroller = scrollerOf(el)
    if (scroller) scroller.scrollBy({ top: distanceTo(el, scroller), behavior: reducedMotion() ? 'auto' : 'smooth' })
  })
}

let playing = false
/** True while a card unfolds: the page scrolls by itself, not by a finger. */
export const isFolding = () => playing

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n
  }
  return null
}

/** Room kept clear: the one-line bar on top and the floating menu at the bottom of a phone. */
function distanceTo(el: HTMLElement, scroller: HTMLElement): number {
  const box = el.getBoundingClientRect()
  const room = scroller.getBoundingClientRect()
  const nav = scroller.closest('.dlg') ? null : document.querySelector('.bottom-nav-bar')?.getBoundingClientRect()
  return revealBy(box.top, box.bottom, room.top + (nav ? 64 : 16), Math.min(room.bottom - 24, nav ? nav.top - 14 : window.innerHeight - 24))
}

// ── The movement ──────────────────────────────────────────────────────────

/** Sets styles for the time of the movement and puts the original ones back. */
function styleKeeper() {
  const kept = new Map<HTMLElement, Map<string, string>>()
  return {
    set(el: HTMLElement, prop: string, value: string) {
      let was = kept.get(el)
      if (!was) kept.set(el, was = new Map())
      if (!was.has(prop)) was.set(prop, el.style.getPropertyValue(prop))
      el.style.setProperty(prop, value)
    },
    restore() {
      for (const [el, props] of kept) for (const [prop, value] of props) {
        if (value) el.style.setProperty(prop, value); else el.style.removeProperty(prop)
      }
    },
  }
}

const htmlChildren = (el: HTMLElement) => Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement)
const cardIn = (el: HTMLElement) => el.matches('.glass-card') ? el : el.querySelector<HTMLElement>(':scope > .glass-card') ?? el
const outOfFlow = (el: HTMLElement) => /absolute|fixed/.test(getComputedStyle(el).position)

let finish: (() => void) | null = null

function onClick(e: MouseEvent) {
  const button = e.target instanceof Element ? e.target.closest<HTMLElement>(FOLD) : null
  if (!button || !button.closest(END) || reducedMotion()) return
  const scroller = scrollerOf(button)
  const card = button.closest<HTMLElement>('.glass-card')
  // Tapped again on the way: go on from where the card is now
  const startHeight = card?.getBoundingClientRect().height ?? 0
  const startScroll = scroller?.scrollTop ?? 0
  finish?.()

  const levels: Level[] = []
  for (let el = button; el.parentElement && el !== scroller && !el.matches(END); el = el.parentElement) {
    const parent = el.parentElement
    const top = parent.getBoundingClientRect().top
    const left = parent.getBoundingClientRect().left
    const before = new Map<HTMLElement, Box>()
    for (const child of htmlChildren(parent)) {
      const r = child.getBoundingClientRect()
      before.set(child, { top: r.top - top, left: r.left - left, width: r.width, height: r.height })
    }
    levels.push({ parent, self: el, before })
  }
  requestAnimationFrame(now => play(now, { button, card, scroller, startHeight, startScroll, levels }))
}

function play(start: number, { button, card, scroller, startHeight, startScroll, levels }: {
  button: HTMLElement; card: HTMLElement | null; scroller: HTMLElement | null
  startHeight: number; startScroll: number; levels: Level[]
}) {
  // The card itself was exchanged for another one (a short and a full version)
  const exchanged = !button.isConnected
  const alive = levels.findIndex(l => l.parent.isConnected)
  if (alive < 0) return
  let box = card
  let gone: HTMLElement | null = null
  if (exchanged) {
    const { parent, self, before } = levels[alive]
    const fresh = htmlChildren(parent).find(c => !before.has(c))
    if (!fresh || self.isConnected) return
    box = cardIn(fresh)
    gone = cardIn(self)
  }

  // Measured first, in the final layout
  const moves: { el: HTMLElement; by: number }[] = []
  const grows: { el: HTMLElement; by: number; fade: boolean; cut: boolean }[] = []
  const leaves: { el: HTMLElement; parent: HTMLElement; at: Box }[] = []
  let opened: HTMLElement | null = null
  for (const { parent, self, before } of exchanged ? [] : levels) {
    const top = parent.getBoundingClientRect().top
    for (const child of htmlChildren(parent)) {
      const was = before.get(child)
      const now = child.getBoundingClientRect()
      if (!was) {
        opened ??= child
        grows.push({ el: child, by: now.height, fade: true, cut: !outOfFlow(child) })
        continue
      }
      const by = was.top - (now.top - top)
      if (Math.abs(by) > 0.5) moves.push({ el: child, by })
      // A list next to the button that got longer
      if (child !== self && now.height - was.height > 1) { opened ??= child; grows.push({ el: child, by: now.height - was.height, fade: false, cut: true }) }
    }
    for (const [child, at] of before) if (!child.isConnected && at.height > 0) leaves.push({ el: child, parent, at })
    // Everything outside the card follows its height by itself
    if (self === box || parent === box) break
  }
  const endHeight = box?.getBoundingClientRect().height ?? 0
  const resizes = !!box && Math.abs(endHeight - startHeight) > 0.5
  const opens = exchanged ? endHeight > startHeight : button.getAttribute('aria-expanded') === 'true'
  const target = wanted ?? (opens ? opened : null)
  wanted = null
  let endScroll = 0
  if (scroller) {
    const most = scroller.scrollHeight - scroller.clientHeight
    const by = target?.isConnected && scroller.contains(target) ? distanceTo(target, scroller) : 0
    endScroll = Math.max(0, Math.min(most, (by ? scroller.scrollTop : startScroll) + by))
  }

  const styles = styleKeeper()
  const ghosts: HTMLElement[] = []
  const ghost = (el: HTMLElement, parent: HTMLElement, css: Partial<CSSStyleDeclaration>) => {
    el.inert = true
    el.setAttribute('aria-hidden', 'true')
    Object.assign(el.style, { position: 'absolute', margin: '0', boxSizing: 'border-box', pointerEvents: 'none', ...css })
    if (getComputedStyle(parent).position === 'static') styles.set(parent, 'position', 'relative')
    parent.appendChild(el)
    ghosts.push(el)
  }
  for (const { el, parent, at } of leaves) {
    ghost(el, parent, { top: `${at.top - parent.clientTop}px`, left: `${at.left - parent.clientLeft}px`, width: `${at.width}px`, height: `${at.height}px` })
  }
  if (gone && box) ghost(gone, box, { top: `${-box.clientTop}px`, left: `${-box.clientLeft}px`, width: `${box.offsetWidth}px`, height: `${startHeight}px`, boxShadow: 'none' })
  if (box && resizes) {
    styles.set(box, 'overflow', 'hidden')
    styles.set(box, 'flex', 'none')
    styles.set(box, 'min-height', '0')
    styles.set(box, 'box-sizing', 'border-box')
  }
  // The browser would otherwise correct the scroll on its own on top of this
  if (scroller) styles.set(scroller, 'overflow-anchor', 'none')

  let steersScroll = true
  const release = () => { steersScroll = false }
  const frame = (t: number) => {
    const done = 1 - (1 - t) ** 3
    const left = 1 - done
    if (box && resizes) styles.set(box, 'height', `${startHeight + (endHeight - startHeight) * done}px`)
    for (const { el, by } of moves) styles.set(el, 'transform', `translateY(${by * left}px)`)
    for (const { el, by, fade, cut } of grows) {
      if (cut) styles.set(el, 'clip-path', `inset(-40px -40px ${by * left}px -40px)`)
      if (fade) styles.set(el, 'opacity', String(Math.min(1, t * 1.6)))
    }
    for (const el of ghosts) el.style.opacity = String(Math.max(0, 1 - t * 1.8))
    if (scroller && steersScroll) scroller.scrollTop = startScroll + (endScroll - startScroll) * done
  }

  let raf = 0
  playing = true
  const stop = () => {
    cancelAnimationFrame(raf)
    finish = null
    for (const el of ghosts) el.remove()
    styles.restore()
    if (scroller) {
      if (steersScroll) scroller.scrollTop = endScroll
      scroller.removeEventListener('touchmove', release)
      scroller.removeEventListener('wheel', release)
    }
    // The last scroll event comes a frame later
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!finish) playing = false }))
  }
  finish = stop
  scroller?.addEventListener('touchmove', release, { passive: true })
  scroller?.addEventListener('wheel', release, { passive: true })
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / MS))
    if (t >= 1) { stop(); return }
    frame(t)
    raf = requestAnimationFrame(tick)
  }
  tick(start)
}

export function smoothFolds(): () => void {
  document.addEventListener('click', onClick, true)
  return () => { document.removeEventListener('click', onClick, true); finish?.() }
}
