export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A short slide, seen from its first frame: with a fade from nothing the screen was
 * empty (black in the dark look) between two pages. Web Animations leave nothing behind, so no
 * transform stays on an ancestor of a fixed dialog.
 */
export function slideIn(els: Iterable<Element>, dir: -1 | 0 | 1, distance = 18): void {
  if (!dir || reducedMotion()) return
  for (const el of els) {
    el.animate(
      [{ transform: `translateX(${dir * distance}px)` }, { transform: 'none' }],
      { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    )
  }
}

/** The element and everything after it in the same parent. */
export function andNext(el: Element | null, includeSelf: boolean): Element[] {
  const out: Element[] = []
  for (let n = includeSelf ? el : el?.nextElementSibling ?? null; n; n = n.nextElementSibling) out.push(n)
  return out
}

/** A small menu React has just removed (position: fixed) fades out instead of vanishing. Run when it closes. */
export function fadeAway(...els: (HTMLElement | null)[]): void {
  queueMicrotask(() => {
    for (const el of els) {
      if (!el || el.isConnected || reducedMotion() || typeof el.animate !== 'function') continue
      el.inert = true
      el.setAttribute('aria-hidden', 'true')
      el.style.animation = 'none'
      el.style.pointerEvents = 'none'
      document.body.appendChild(el)
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' })
      setTimeout(() => el.remove(), 150)
    }
  })
}
