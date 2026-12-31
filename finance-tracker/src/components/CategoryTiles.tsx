// The one look of a category with an amount, used wherever categories are
// listed with a sum (owner, 2026-12-31: everywhere as in Prehľad / Rozpočet):
// rings on the phone, tiles with a bar on desktop.
import { Fragment, type ReactNode } from 'react'
import { Tag, Users } from 'lucide-react'
import { CategoryIconTile } from './CategoryIconTile'
import { useIsDesktop } from '../hooks/useIsDesktop'
import { useTranslation } from '../i18n'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import type { FigurePart } from '../utils/categoryFigure'

export interface CategoryFigure {
  id: string
  name: string
  icon?: string | null
  color: string
  /** What the ring / bar is filled with, in percent of the whole. */
  parts: FigurePart[]
  /** Past the limit: where on the bar the limit was, in percent. */
  limitAt?: number
  /** Under the ring: short, whole euros. */
  short: string
  /** At the end of the tile's first line. */
  text: ReactNode
  /** The figure in words, for the tooltip of a tile and for screen readers. */
  label: string
  title?: string
  /** Colour of a category that needs attention: tints the tile and the sum. */
  tone?: string
  shared?: boolean
  onSelect?: () => void
  /** Shown under the ring's row or inside the tile while `open`. */
  detail?: ReactNode
  open?: boolean
}

function Ring({ x }: { x: CategoryFigure }) {
  const Icon = CATEGORY_ICON_MAP[x.icon ?? ''] ?? Tag
  // Past the limit the ring is simply full; only the bar has room for the limit mark
  const arcs: FigurePart[] = x.limitAt !== undefined
    ? [{ id: 'over', percent: 100, color: x.parts[x.parts.length - 1].color }]
    : x.parts.filter(p => p.percent > 0)
  // Several arcs (members) are split by a small gap, a single one has round ends
  const split = arcs.length > 1
  const startOf = (i: number) => arcs.slice(0, i).reduce((sum, p) => sum + p.percent, 0)
  const content = (
    <>
      <span className="budget-ring-dial">
        <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden>
          <circle cx="28" cy="28" r="25" fill="none" stroke="var(--aurora-track)" strokeWidth="4.5" />
          {arcs.map((p, i) => (
            <circle key={p.id} cx="28" cy="28" r="25" fill="none" stroke={p.color} strokeWidth="4.5" strokeLinecap={split ? 'butt' : 'round'} pathLength={100}
              strokeDasharray={`${split ? Math.max(p.percent - 1.5, 0.5) : p.percent} 100`} transform={`rotate(${-90 + startOf(i) * 3.6} 28 28)`} />
          ))}
        </svg>
        <Icon size={21} color={x.color} strokeWidth={1.8} aria-hidden />
      </span>
      <span className="budget-ring-name">{x.name}</span>
      <span className="budget-ring-sum" style={x.tone ? { color: x.tone, fontWeight: 700 } : undefined}>{x.short}</span>
    </>
  )
  return x.onSelect
    ? <button type="button" data-cat-id={x.id} className={x.open ? 'budget-ring is-open' : 'budget-ring'} aria-label={`${x.name}: ${x.label}`} aria-expanded={x.detail ? !!x.open : undefined} onClick={x.onSelect}>{content}</button>
    : <div role="img" className="budget-ring" aria-label={`${x.name}: ${x.label}`}>{content}</div>
}

function Tile({ x }: { x: CategoryFigure }) {
  const { t } = useTranslation()
  const split = x.parts.length > 1 && x.limitAt === undefined
  const content = (
    <>
      <CategoryIconTile icon={x.icon ?? undefined} color={x.color} />
      <span className="cat-row-main">
        <span className="cat-row-top">
          <span className="cat-row-name">{x.name}{x.shared && <Users size={13} color="var(--aurora-faint)" aria-label={t.expenses.categories.sharedBadge} style={{ display: 'inline', marginLeft: 6, verticalAlign: '-1px' }} />}</span>
          <span className="cat-row-sum" style={{ color: x.tone ?? 'var(--aurora-lo)' }}>{x.text}</span>
        </span>
        <span aria-hidden style={{ position: 'relative', height: 7, borderRadius: 9, background: 'var(--aurora-track)', overflow: 'hidden', display: 'flex', gap: split ? 2 : 0 }}>
          {x.parts.map(p => <span key={p.id} style={{ height: '100%', width: `${p.percent}%`, background: p.color, opacity: p.opacity, borderRadius: x.parts.length === 1 ? 9 : 0 }} />)}
          {x.limitAt !== undefined && <span style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${x.limitAt}% - 1px)`, width: 2, background: 'var(--aurora-hi)' }} />}
        </span>
      </span>
    </>
  )
  return (
    <div className="budget-tile" style={x.tone ? { background: `color-mix(in srgb, ${x.tone} 10%, transparent)` } : undefined}>
      {x.onSelect
        ? <button type="button" className="cat-row" title={x.title} aria-expanded={x.detail ? !!x.open : undefined} onClick={x.onSelect}>{content}</button>
        : <div className="cat-row" title={x.title} style={{ cursor: 'default' }}>{content}</div>}
      {x.open && x.detail}
    </div>
  )
}

/** Rings, as many in a row as fit; an open detail spans the width under its ring's row. */
export function CategoryRings({ items }: { items: CategoryFigure[] }) {
  return (
    <div className="budget-rings">
      {items.map(x => (
        <Fragment key={x.id}>
          <Ring x={x} />
          {x.open && x.detail && <div className="budget-ring-detail" data-cat-id={x.id}>{x.detail}</div>}
        </Fragment>
      ))}
    </div>
  )
}

/** Rings on the phone, tiles on desktop. */
export function CategoryTiles({ items }: { items: CategoryFigure[] }) {
  const isDesktop = useIsDesktop()
  return isDesktop
    ? <div className="budget-tiles">{items.map(x => <Tile key={x.id} x={x} />)}</div>
    : <CategoryRings items={items} />
}
