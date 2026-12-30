import type { CSSProperties, ReactNode } from 'react'

type HeroCardVariant = 'neutral' | 'income' | 'expense' | 'savings' | 'household'

interface HeroCardProps {
  children: ReactNode
  /** The page's colour; `neutral` is a plain card (Prehľad). */
  variant?: HeroCardVariant
  style?: CSSProperties
  className?: string
  /** Sub-pages: tighter padding so the list starts higher; Dashboard keeps the full card. */
  compact?: boolean
}

const TINTS: Record<Exclude<HeroCardVariant, 'neutral'>, string> = {
  income: 'var(--aurora-in)',
  expense: 'var(--aurora-out)',
  savings: 'var(--aurora-save)',
  household: 'var(--aurora-house)',
}

export function HeroCard({ children, variant = 'neutral', style, className, compact }: HeroCardProps) {
  const tint = variant === 'neutral' ? undefined : TINTS[variant]
  return (
    <div
      className={['hero-card', tint && 'is-tinted', className].filter(Boolean).join(' ')}
      style={{
        position: 'relative',
        borderRadius: 24,
        padding: compact ? '16px 18px' : 20,
        overflow: 'hidden',
        flexShrink: 0,
        boxShadow: tint ? undefined : 'var(--aurora-hero-shadow)',
        ...(tint ? { ['--hero-tint' as string]: tint } : {}),
        ...style,
      }}
    >
      <div style={{ position: 'relative' }}>
        {children}
      </div>
    </div>
  )
}

export interface LedgerSegment { value: number; color: string }
export interface LedgerCell {
  key: string
  label: ReactNode
  value: ReactNode
  /** Same colour as its part of the bar */
  dot?: string
  /** Colour of the value (gain / loss / warning) */
  color?: string
  onClick?: () => void
}

/** "9 442" + ",28 €": the whole figure in one colour, cents smaller and quieter */
export function HeroFigure({ main, rest }: { main: string; rest: string }) {
  return <div className="hero-figure">{main}<small>{rest}</small></div>
}

/**
 * HM (2026-12-09): figure, one line saying what it means, a bar that tells the
 * month and a ledger strip whose dots are the bar's parts. Since 2026-12-10 on
 * desktop too; a wide card puts the strip right of the figure (container query
 * on .hero-ledger-box, so a narrow column keeps the phone layout).
 */
export function HeroLedger({ figure, sub, segments, cells }: { figure: ReactNode; sub?: ReactNode; segments?: LedgerSegment[]; cells: LedgerCell[] }) {
  const parts = (segments ?? []).filter(p => p.value > 0)
  return (
    <div className="hero-ledger-box"><div className="hero-ledger">
      {figure}
      {sub && <div className="hero-sub">{sub}</div>}
      {parts.length > 0
        ? <div className="hero-bar" aria-hidden="true">{parts.map((p, i) => <i key={i} style={{ flex: p.value, background: p.color }} />)}</div>
        : <div className="hero-bar-gap" />}
      <div className="hero-strip">
        {cells.map(c => {
          const inner = (
            <>
              <span className="hs-l">{c.dot && <i style={{ background: c.dot }} />}{c.label}</span>
              <span className="hs-v" style={c.color ? { color: c.color } : undefined}>{c.value}</span>
            </>
          )
          return c.onClick
            ? <button key={c.key} type="button" onClick={c.onClick}>{inner}</button>
            : <div key={c.key}>{inner}</div>
        })}
      </div>
    </div></div>
  )
}
