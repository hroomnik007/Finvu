import type { ReactNode } from 'react'
import { useReveal } from '../hooks/useReveal'

/** Wraps what appears only after a tap and brings all of it into view (`when`: it is always there and only grows). */
export function Reveal({ when = true, children }: { when?: boolean; children: ReactNode }) {
  const ref = useReveal<HTMLDivElement>(when)
  return <div ref={ref} className="reveal">{children}</div>
}
