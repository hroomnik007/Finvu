import { reducedMotion } from './slideIn'

const OUT_MS = 190
const EASE = 'cubic-bezier(.4, 0, 1, 1)'

/**
 * Dialogs leave with an animation: React takes the element away at once, so the
 * removed element is put back for a moment, out of reach of fingers, keyboard and
 * screen readers, and slides down (phone) or fades (desktop). Returns what to run
 * when the dialog closes.
 */
export function dialogExit(panel: HTMLElement): () => void {
  const overlay = panel.closest<HTMLElement>('.dlg-overlay')
  if (!overlay || typeof overlay.animate !== 'function') return () => {}
  // A removed element forgets how far it was scrolled
  const scrolled = new Map<Element, number>()
  const onScroll = (e: Event) => { if (e.target instanceof Element) scrolled.set(e.target, e.target.scrollTop) }
  overlay.addEventListener('scroll', onScroll, { capture: true, passive: true })
  return () => {
    overlay.removeEventListener('scroll', onScroll, true)
    const pulledAway = panel.style.translate !== ''
    queueMicrotask(() => {
      // Still there: only a step of the dialog changed
      if (overlay.isConnected || reducedMotion()) return
      overlay.inert = true
      overlay.setAttribute('aria-hidden', 'true')
      overlay.style.pointerEvents = 'none'
      overlay.classList.remove('fade-in')
      panel.classList.remove('dlg-in')
      panel.removeAttribute('role')
      for (const el of overlay.querySelectorAll('input[id], select[id], textarea[id]')) el.removeAttribute('id')
      if (pulledAway) panel.style.visibility = 'hidden'
      document.body.appendChild(overlay)
      // Under a dialog that opens in its place
      overlay.style.zIndex = String((Number(getComputedStyle(overlay).zIndex) || 1000) - 1)
      for (const [el, top] of scrolled) el.scrollTop = top
      const sheet = window.matchMedia('(max-width: 767px)').matches
      const timing: KeyframeAnimationOptions = { duration: OUT_MS, easing: EASE, fill: 'forwards' }
      panel.animate([{ transform: 'none' }, { transform: sheet ? 'translateY(100%)' : 'scale(.97)' }], timing)
      // The sheet leaves solid, only the dimming behind it fades
      overlay.animate(sheet ? [{}, { backgroundColor: 'transparent' }] : [{ opacity: 1 }, { opacity: 0 }], timing)
      setTimeout(() => overlay.remove(), OUT_MS)
    })
  }
}
