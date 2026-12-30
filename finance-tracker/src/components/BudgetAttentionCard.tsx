import { useState, type ReactNode } from 'react'
import { ChevronDown, Tag } from 'lucide-react'
import type { Category } from '../types'
import { GlassCard } from './GlassCard'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'

export interface BudgetAttentionItem {
  categoryId: string
  categoryName: string
  spent: number
  limit: number
}

const FALLBACK_COLOR = '#6b7280'

/**
 * Dashboard "Rozpočet": what needs attention first. Categories over the limit
 * or close to it say in money how much is over / left; the rest is within the
 * limit: folded on the phone, a two-column list on desktop (`wide`). The total on top carries a mark of an even pace.
 * Categories whose limit is only their fixed payments never warn: "čaká 450 €"
 * until the payments are in, then "✓ zaplatené" (O13).
 */
export function BudgetAttentionCard({ title, items, categories, empty, expected, wide, showScope }: {
  title: string
  items: BudgetAttentionItem[]
  categories: Category[]
  /** Shown when no category has a limit. */
  empty?: ReactNode
  /** Spent by today at an even pace (running month only): the mark on the total bar. */
  expected?: number
  /** Desktop, two columns wide: tinted tiles for the attention rows, the rest open in two columns. */
  wide?: boolean
  /** Family view: own categories count only the user, shared ones the family, so each says which. */
  showScope?: boolean
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPair } = useFormatters()
  const [open, setOpen] = useState(false)
  const key = (n: string) => n.trim().toLowerCase()
  const catOf = (b: BudgetAttentionItem) => categories.find(c => c.id === b.categoryId) ?? categories.find(c => key(c.name) === key(b.categoryName))
  const levelOf = (b: BudgetAttentionItem) => budgetLevel(b.spent, b.limit, limitIsFixedOnly(catOf(b)))
  const cents = (n: number) => Math.round(n * 100)
  const inPlan = (b: BudgetAttentionItem) => limitIsFixedOnly(catOf(b)) && cents(b.spent) <= cents(b.limit)
  const rows = items.filter(b => !inPlan(b)).sort((a, b) => b.spent / b.limit - a.spent / a.limit || b.spent - a.spent)
  const needsAttention = (b: BudgetAttentionItem) => levelOf(b) === 'over' || levelOf(b) === 'near'
  const attention = rows.filter(needsAttention)
  const calm = [...rows.filter(b => !needsAttention(b)), ...items.filter(inPlan)]
  const overCount = attention.filter(b => levelOf(b) === 'over').length

  const text13: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13 }
  const iconTile = (b: BudgetAttentionItem) => {
    const cat = catOf(b)
    const Icon = CATEGORY_ICON_MAP[cat?.icon ?? ''] ?? Tag
    const catColor = cat?.color ?? FALLBACK_COLOR
    return (
      <span style={{ width: 30, height: 30, borderRadius: 9, background: catColor + '26', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={15} color={catColor} strokeWidth={1.8} aria-hidden />
      </span>
    )
  }
  const name = (b: BudgetAttentionItem) => (
    <span style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0, flex: 1 }}>
      <span style={{ ...text13, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{b.categoryName}</span>
      {showScope && <span style={{ ...text13, color: 'var(--aurora-faint)', whiteSpace: 'nowrap', flexShrink: 0 }}>{catOf(b)?.shared ? t.dashboard.scopeFamily : t.dashboard.scopeOwn}</span>}
    </span>
  )
  const status = (b: BudgetAttentionItem) => cents(b.spent) > cents(b.limit)
    ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(b.spent - b.limit))
    : inPlan(b) && cents(b.spent) >= cents(b.limit) ? `✓ ${t.expenses.fixed.statusPaid}`
    : (inPlan(b) ? t.dashboard.fixedWaiting : t.dashboard.budgetLeft).replace('{amount}', formatAmount(b.limit - b.spent))

  // Past the limit the bar is the spend; the mark shows where the limit was
  const bar = (b: BudgetAttentionItem) => {
    const level = levelOf(b)
    const color = BUDGET_LEVEL_COLOR[level]
    const limitAt = level === 'over' ? Math.min((b.limit / b.spent) * 100, 100) : null
    return (
      <div style={{ position: 'relative', height: 6, borderRadius: 9, background: 'var(--aurora-gline)', overflow: 'hidden', display: 'flex' }}>
        {limitAt !== null ? (
          <>
            <div style={{ height: '100%', width: `${limitAt}%`, background: color, opacity: 0.55 }} />
            <div style={{ height: '100%', width: `${100 - limitAt}%`, background: color }} />
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${limitAt}% - 1px)`, width: 2, background: 'var(--aurora-hi)' }} />
          </>
        ) : (
          <div style={{ height: '100%', width: `${Math.min((b.spent / b.limit) * 100, 100)}%`, background: color, borderRadius: 9 }} />
        )}
      </div>
    )
  }
  const row = (b: BudgetAttentionItem) => {
    const loud = needsAttention(b)
    return (
      <div key={b.categoryId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', minWidth: 0 }}>
        {iconTile(b)}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 5 }}>
            {name(b)}
            <span title={formatPair(b.spent, b.limit)} style={{ ...text13, whiteSpace: 'nowrap', flexShrink: 0, fontVariantNumeric: 'tabular-nums', fontWeight: loud ? 700 : 500, color: loud ? BUDGET_LEVEL_COLOR[levelOf(b)] : 'var(--aurora-lo)' }}>{status(b)}</span>
          </div>
          {bar(b)}
        </div>
      </div>
    )
  }
  // Desktop: a category over or close to its limit gets a tile in its level's colour
  const tile = (b: BudgetAttentionItem) => {
    const color = BUDGET_LEVEL_COLOR[levelOf(b)]
    return (
      <div key={b.categoryId} style={{ minWidth: 0, padding: 14, borderRadius: 16, background: `color-mix(in srgb, ${color} 10%, transparent)` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>{iconTile(b)}{name(b)}</div>
        <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 18, fontWeight: 700, margin: '10px 0 8px', fontVariantNumeric: 'tabular-nums', color }}>{status(b)}</p>
        {bar(b)}
        <p style={{ ...text13, color: 'var(--aurora-lo)', margin: '8px 0 0', fontVariantNumeric: 'tabular-nums' }}>{formatPair(b.spent, b.limit)}</p>
      </div>
    )
  }
  // The whole budget: spent of all limits, and where an even pace would be today
  const spent = items.reduce((n, b) => n + b.spent, 0)
  const limit = items.reduce((n, b) => n + b.limit, 0)
  const left = limit - spent
  const markAt = expected !== undefined && limit > 0 ? Math.min((expected / limit) * 100, 100) : null
  // 2 % of the budget is noise, not a faster pace
  const ahead = expected !== undefined && spent > expected + limit * 0.02
  const chip = overCount > 0 ? { text: t.dashboard.budgetOverCount.replace('{n}', String(overCount)), color: 'var(--aurora-over)' }
    : expected === undefined ? null
    : ahead ? { text: t.dashboard.budgetAhead, color: 'var(--aurora-amber)' }
    : { text: t.dashboard.budgetOnPace, color: 'var(--aurora-emerald)' }
  const big: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 21, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: 'var(--aurora-hi)' }

  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <h3 className="card-title">{title}</h3>
        {chip && items.length > 0 && (
          <span style={{ ...text13, fontWeight: 700, color: chip.color, background: `color-mix(in srgb, ${chip.color} 14%, transparent)`, padding: '3px 10px', borderRadius: 99, whiteSpace: 'nowrap' }}>{chip.text}</span>
        )}
      </div>

      {items.length === 0 ? empty : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '6px 12px', marginBottom: 14 }}>
            <div>
              <div style={{ ...text13, color: 'var(--aurora-lo)' }}>{t.dashboard.budgetSpent}</div>
              <div style={big}>{formatAmount(spent)} <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--aurora-lo)' }}>/ {formatAmountWhole(limit)}</span></div>
            </div>
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
              <div style={{ ...text13, color: 'var(--aurora-lo)' }}>{left < 0 ? t.dashboard.budgetOverTotal : t.dashboard.budgetRemaining}</div>
              <div style={left < 0 ? { ...big, color: 'var(--aurora-over)' } : big}>{formatAmount(Math.abs(left))}</div>
            </div>
          </div>
          <div style={{ position: 'relative', paddingBottom: markAt !== null ? 28 : 10 }}>
            <div style={{ height: 12, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${Math.min((spent / limit) * 100, 100)}%`, borderRadius: 99, background: left < 0 ? 'var(--aurora-over)' : 'var(--aurora-out)' }} />
            </div>
            {markAt !== null && expected !== undefined && (
              <>
                <span aria-hidden style={{ position: 'absolute', top: -5, left: `calc(${markAt}% - 1.5px)`, width: 3, height: 22, borderRadius: 2, background: 'var(--aurora-hi)', boxShadow: '0 0 0 2px var(--aurora-card)' }} />
                {/* Under the mark, pushed inside the card near either end */}
                <span style={{ ...text13, position: 'absolute', top: 20, left: `${markAt}%`, transform: `translateX(-${markAt}%)`, color: 'var(--aurora-lo)', whiteSpace: 'nowrap' }}>{t.dashboard.budgetExpected.replace('{amount}', formatAmountWhole(Math.round(expected)))}</span>
              </>
            )}
          </div>
          {attention.length === 0 && <p style={{ ...text13, color: 'var(--aurora-hi)', margin: 0 }}>{t.dashboard.budgetAllOk}</p>}
          {wide
            ? attention.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 6 }}>{attention.map(tile)}</div>
            : attention.map(row)}
          {wide && calm.length > 0 && (
            <>
              <p style={{ ...text13, color: 'var(--aurora-lo)', margin: '16px 0 4px' }}>{t.dashboard.budgetInLimit}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 32 }}>{calm.map(row)}</div>
            </>
          )}
          {!wide && calm.length > 0 && (
            <>
              <button type="button" className="fold-btn" aria-expanded={open} onClick={() => setOpen(o => !o)} style={{ marginBottom: open ? 0 : -10 }}>
                <span style={{ fontSize: 13, color: 'var(--aurora-lo)' }}>{t.dashboard.budgetInLimit}</span>
                <span className="fold-count">{calm.length}</span>
                <ChevronDown size={16} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
              </button>
              {open && calm.map(row)}
            </>
          )}
        </>
      )}
    </GlassCard>
  )
}
