import { useSyncExternalStore } from 'react'

/** Same width as Tailwind's `lg:`. */
const QUERY = '(min-width: 1024px)'

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

/**
 * True on the desktop layout. For big lists: only the layout on screen is
 * rendered, instead of both with one hidden by CSS.
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false)
}
