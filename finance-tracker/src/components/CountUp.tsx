import type { ReactNode } from 'react'
import { useCountUp } from '../hooks/useCountUp'

/** A counting-up figure that redraws only itself, never the page around it. */
export function CountUp({ value, duration = 800, children }: { value: number; duration?: number; children: (shown: number) => ReactNode }) {
  return <>{children(useCountUp(value, duration))}</>
}
