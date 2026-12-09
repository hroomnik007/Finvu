import type { CSSProperties } from 'react'

/**
 * V2 (Revolut-like): a selected filter chip is the light text colour with dark
 * text (white on the dark theme, ink on the light one); an unselected chip is
 * only a fill, no outline. The 1px transparent border keeps every chip the same size.
 */
export function chipColors(active: boolean): Pick<CSSProperties, 'background' | 'color' | 'border'> {
  return active
    ? { background: 'var(--aurora-hi)', color: 'var(--aurora-bg)', border: '1px solid transparent' }
    : { background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', border: '1px solid transparent' }
}
