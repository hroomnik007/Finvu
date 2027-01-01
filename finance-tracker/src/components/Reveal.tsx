import type { ReactNode } from 'react'
import { useReveal } from '../hooks/useReveal'

/** Wraps a card that appears only after its row was tapped and brings all of it into view. */
export function Reveal({ children }: { children: ReactNode }) {
  const ref = useReveal<HTMLDivElement>(true)
  return <div ref={ref} className="reveal">{children}</div>
}
