export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A short slide with a fade. Web Animations leave nothing behind, so no
 * transform stays on an ancestor of a fixed dialog.
 */
export function slideIn(els: Iterable<Element>, dir: -1 | 0 | 1, distance = 18): void {
  if (!dir || reducedMotion()) return
  for (const el of els) {
    el.animate(
      [{ opacity: 0, transform: `translateX(${dir * distance}px)` }, { opacity: 1, transform: 'none' }],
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
