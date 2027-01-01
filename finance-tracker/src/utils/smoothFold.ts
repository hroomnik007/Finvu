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
const MAX_STEP = 20
const FOLD = 'button[aria-expanded]:not([aria-haspopup])'
const END = 'main, .dlg'
const CARD = '.glass-card, .cat-board'

interface Level { parent: HTMLElement; self: HTMLElement; before: Map<HTMLElement, Box> }
/** A table beside the button: its rows, and a copy of it for the rows that go. */
interface Rows extends Level { copy: HTMLElement; at: Box; around: HTMLElement }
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

interface Fold { button: HTMLElement; was: string | null; card: HTMLElement | null; startHeight: number; levels: Level[]; rows: Rows[] }

function placesIn(parent: HTMLElement): Map<HTMLElement, Box> {
  const { top, left } = parent.getBoundingClientRect()
  return new Map(htmlChildren(parent).map(child => {
    const r = child.getBoundingClientRect()
    return [child, { top: r.top - top, left: r.left - left, width: r.width, height: r.height }]
  }))
}

/** "Ukázať celý rok": the earlier months come in above the ones already shown. */
function rowsBeside(button: HTMLElement): Rows[] {
  const around = button.parentElement!
  const places = placesIn(around)
  return htmlChildren(around).filter(el => el.tagName === 'TABLE').flatMap(table => {
    const body = table.querySelector('tbody')
    return body ? [{ parent: body, self: body, before: placesIn(body), copy: table.cloneNode(true) as HTMLElement, at: places.get(table)!, around }] : []
  })
}

/** Where everything around the button is now: its siblings on every level up to the page. */
function levelsOf(button: HTMLElement, scroller: HTMLElement | null): Level[] {
  const levels: Level[] = []
  for (let el = button; el.parentElement && el !== scroller && !el.matches(END); el = el.parentElement) {
    const parent = el.parentElement
    levels.push({ parent, self: el, before: placesIn(parent) })
  }
  return levels
}

function onClick(e: MouseEvent) {
  const button = e.target instanceof Element ? e.target.closest<HTMLElement>(FOLD) : null
  if (!button || !button.closest(END) || reducedMotion()) return
  const scroller = scrollerOf(button)
  const card = button.closest<HTMLElement>(CARD)
  // Cards side by side can open together (the members on desktop)
  const beside = Array.from(card?.parentElement?.querySelectorAll<HTMLElement>(FOLD) ?? []).filter(b => !card!.contains(b)).slice(0, 8)
  // Tapped again on the way: go on from where the cards are now
  const startScroll = scroller?.scrollTop ?? 0
  const folds: Fold[] = [button, ...beside].map(b => {
    const own = b.closest<HTMLElement>(CARD)
    return { button: b, was: b.getAttribute('aria-expanded'), card: own, startHeight: own?.getBoundingClientRect().height ?? 0, levels: [], rows: [] }
  })
  finish?.()
  for (const fold of folds) { fold.levels = levelsOf(fold.button, scroller); fold.rows = rowsBeside(fold.button) }
  requestAnimationFrame(now => {
    const cards = new Set([card])
    const moved = folds.filter((f, i) => {
      if (i === 0) return true
      if (!f.button.isConnected || f.button.getAttribute('aria-expanded') === f.was || cards.has(f.card)) return false
      cards.add(f.card)
      return true
    })
    play(now, moved, scroller, startScroll)
  })
}

interface Parts {
  moves: { el: HTMLElement; by: number }[]
  grows: { el: HTMLElement; by: number; fade: boolean; cut: boolean; late?: boolean }[]
  leaves: { el: HTMLElement; parent: HTMLElement; at: Box }[]
  boxes: { el: HTMLElement; from: number; to: number; gone: HTMLElement | null }[]
}

/** What changed around one button, in the final layout. Returns what it opened. */
function measure({ button, card, startHeight, levels, rows }: Fold, { moves, grows, leaves, boxes }: Parts): HTMLElement | null {
  // The card itself was exchanged for another one (a short and a full version)
  const exchanged = !button.isConnected
  const alive = levels.find(l => l.parent.isConnected)
  if (!alive) return null
  if (exchanged) {
    const fresh = htmlChildren(alive.parent).find(c => !alive.before.has(c))
    if (!fresh || alive.self.isConnected) return null
    const el = cardIn(fresh)
    const to = el.getBoundingClientRect().height
    boxes.push({ el, from: startHeight, to, gone: cardIn(alive.self) })
    return to > startHeight ? el : null
  }
  let opened: HTMLElement | null = null
  for (const { parent, self, before } of levels) {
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
    if (self === card || parent === card) break
  }
  for (const { parent, before, copy, at, around } of rows) {
    if (!parent.isConnected) continue
    const top = parent.getBoundingClientRect().top
    for (const row of htmlChildren(parent)) {
      const was = before.get(row)
      const now = row.getBoundingClientRect()
      // Seen once the rows shown before have moved out of its place
      if (!was) { grows.push({ el: row, by: now.height, fade: true, cut: false, late: true }); continue }
      const by = was.top - (now.top - top)
      if (Math.abs(by) > 0.5) moves.push({ el: row, by })
    }
    // The rows that went fade out on a copy of the table, the others are in the real one
    const old = [...before.keys()]
    if (old.every(row => row.isConnected)) continue
    const copies = copy.querySelector('tbody')!.children
    old.forEach((row, i) => { if (row.isConnected) (copies[i] as HTMLElement).style.visibility = 'hidden' })
    copy.querySelectorAll<HTMLElement>('thead, caption').forEach(el => { el.style.visibility = 'hidden' })
    leaves.push({ el: copy, parent: around, at })
  }
  if (card) boxes.push({ el: card, from: startHeight, to: card.getBoundingClientRect().height, gone: null })
  return button.getAttribute('aria-expanded') === 'true' ? opened : null
}

function play(start: number, folds: Fold[], scroller: HTMLElement | null, startScroll: number) {
  const parts: Parts = { moves: [], grows: [], leaves: [], boxes: [] }
  const [opened] = folds.map(f => measure(f, parts))
  const { moves, grows, leaves, boxes } = parts
  const target = wanted ?? opened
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
  for (const { el: box, from, to, gone } of boxes) {
    if (gone) ghost(gone, box, { top: `${-box.clientTop}px`, left: `${-box.clientLeft}px`, width: `${box.offsetWidth}px`, height: `${from}px`, boxShadow: 'none' })
    if (Math.abs(to - from) <= 0.5) continue
    styles.set(box, 'overflow', 'hidden')
    styles.set(box, 'flex', 'none')
    styles.set(box, 'min-height', '0')
    styles.set(box, 'box-sizing', 'border-box')
    // Height to spare on the way stays at the bottom: a grid would share it out and push its rows apart
    styles.set(box, 'align-content', 'start')
    if (getComputedStyle(box).flexDirection === 'column') styles.set(box, 'justify-content', 'flex-start')
  }
  // The browser would otherwise correct the scroll on its own on top of this
  if (scroller) styles.set(scroller, 'overflow-anchor', 'none')

  let steersScroll = true
  const release = () => { steersScroll = false }
  const frame = (t: number) => {
    // Starts and ends gently, so no frame covers a big part of the way
    const done = (1 - Math.cos(Math.PI * t)) / 2
    const left = 1 - done
    for (const { el, from, to } of boxes) if (Math.abs(to - from) > 0.5) styles.set(el, 'height', `${from + (to - from) * done}px`)
    for (const { el, by } of moves) styles.set(el, 'transform', `translateY(${by * left}px)`)
    for (const { el, by, fade, cut, late } of grows) {
      if (cut) styles.set(el, 'clip-path', `inset(-40px -40px ${by * left}px -40px)`)
      if (fade) styles.set(el, 'opacity', String(late ? Math.max(0, t * 2.5 - 1.5) : Math.min(1, t * 1.6)))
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
    // A frame that came late (drawing the new content takes a while on a slow phone)
    // makes the movement longer, never a leap
    passed += Math.min(MAX_STEP, Math.max(0, now - last))
    last = now
    if (passed >= MS) { stop(); return }
    frame(passed / MS)
    raf = requestAnimationFrame(tick)
  }
  let passed = 0
  let last = start
  tick(start)
}

export function smoothFolds(): () => void {
  document.addEventListener('click', onClick, true)
  return () => { document.removeEventListener('click', onClick, true); finish?.() }
}
