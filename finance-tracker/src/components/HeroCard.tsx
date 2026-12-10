import type { CSSProperties, ReactNode } from 'react'

type HeroCardVariant = 'neutral' | 'income' | 'expense' | 'fixed'

interface HeroCardProps {
  children: ReactNode
  variant?: HeroCardVariant
  style?: CSSProperties
  className?: string
  /** Sub-pages: tighter padding so the list starts higher; Dashboard keeps the full card. */
  compact?: boolean
  /** Phone: the one colour in the card's corner (defaults to the variant's) */
  tint?: string
}

// HM (2026-12-09): on a phone the blobs give way to one tint of the module's colour
const TINTS: Record<HeroCardVariant, string> = {
  neutral: 'var(--aurora-violet)',
  income: 'var(--aurora-emerald)',
  expense: 'var(--aurora-rose)',
  fixed: 'var(--aurora-amber)',
}

const BLOB_COLORS: Record<HeroCardVariant, { b1: string; b2: string }> = {
  neutral: { b1: 'var(--aurora-violet)', b2: 'var(--aurora-fuchsia)' },
  income: { b1: 'var(--aurora-emerald)', b2: 'var(--aurora-cyan)' },
  expense: { b1: 'var(--aurora-rose)', b2: 'var(--aurora-amber)' },
  fixed: { b1: 'var(--aurora-amber)', b2: '#f59e0b' },
}

export function HeroCard({ children, variant = 'neutral', style, className, compact, tint }: HeroCardProps) {
  const { b1, b2 } = BLOB_COLORS[variant]
  return (
    <div
      className={className ? `hero-card ${className}` : 'hero-card'}
      style={{
        position: 'relative',
        borderRadius: compact ? 22 : 28,
        padding: compact ? '16px 18px' : 24,
        overflow: 'hidden',
        flexShrink: 0,
        background: 'var(--aurora-hero-bg)',
        border: '1px solid transparent',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow: 'var(--aurora-hero-shadow)',
        ['--hero-tint' as string]: tint ?? TINTS[variant],
        ...style,
      }}
    >
      <div className="hero-blob" style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(40px)', opacity: 'var(--aurora-blob-opacity)', zIndex: 0, width: 180, height: 180, background: b1, top: -70, left: -50 }} />
      <div className="hero-blob" style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(40px)', opacity: 'var(--aurora-blob-opacity)', zIndex: 0, width: 150, height: 150, background: b2, bottom: -60, right: -40 }} />
      <div className="hero-blob" style={{ position: 'absolute', borderRadius: '50%', filter: 'blur(40px)', opacity: 'var(--aurora-blob-opacity-soft)', zIndex: 0, width: 110, height: 110, background: 'var(--aurora-cyan)', top: 20, right: 20 }} />
      <div style={{ position: 'relative', zIndex: 2 }}>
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
