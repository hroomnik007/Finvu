import { useEffect, useRef } from 'react'
import { reducedMotion } from '../utils/slideIn'

/**
 * A card that unfolds near the bottom of the screen: once `open`, the page moves
 * just enough to show all of it above the bottom bar (from its top when it is
 * taller than the screen). The margins are `.reveal` in index.css.
 */
export function useReveal<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const margin = getComputedStyle(el)
    const room = window.innerHeight - parseFloat(margin.scrollMarginTop) - parseFloat(margin.scrollMarginBottom)
    el.scrollIntoView({ block: el.offsetHeight > room ? 'start' : 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [open])
  return ref
}
