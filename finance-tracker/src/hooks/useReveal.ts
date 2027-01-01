import { useEffect, useRef } from 'react'
import { requestReveal } from '../utils/smoothFold'

/**
 * A card that unfolds near the bottom of the screen: once `open`, the page moves
 * just enough to show all of it above the bottom bar (from its top when it is
 * taller than the screen).
 */
export function useReveal<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => { if (open && ref.current) requestReveal(ref.current) }, [open])
  return ref
}
