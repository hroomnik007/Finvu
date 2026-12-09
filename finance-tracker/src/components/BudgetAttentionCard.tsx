import type { ReactNode } from 'react'
import { Tag } from 'lucide-react'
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
 * Dashboard "Rozpočet": every category with a limit, one row each in the same
 * shape — icon, name, "52 % · 59,20 / 113,20" and a bar — fullest first. Over
 * the limit the row is red and its bar shows the limit part dimmed, the
 * overspend in full and a mark at the limit (as in the approved mockup).
 * Categories whose limit is only their fixed payments are always listed apart
 * at the end under "Podľa plánu": "čaká 450 €" until the payments are in, then
 * "✓ zaplatené" (O13). Only past their limit do they join the rows above.
 */
export function BudgetAttentionCard({ title, items, categories, empty, wide }: {
  title: string
  items: BudgetAttentionItem[]
  categories: Category[]
  /** Shown when no category has a limit. */
  empty?: ReactNode
  /** Desktop, under the charts (D1): the limit rows left, "Podľa plánu" right. */
  wide?: boolean
}) {
  const { t, locale } = useTranslation()
  const { formatAmount, formatPercent } = useFormatters()
  const key = (n: string) => n.trim().toLowerCase()
  const catOf = (b: BudgetAttentionItem) => categories.find(c => c.id === b.categoryId) ?? categories.find(c => key(c.name) === key(b.categoryName))
  const levelOf = (b: BudgetAttentionItem) => budgetLevel(b.spent, b.limit, limitIsFixedOnly(catOf(b)))
  const overCount = items.filter(b => levelOf(b) === 'over').length
  const cents = (n: number) => Math.round(n * 100)
  const inPlan = (b: BudgetAttentionItem) => limitIsFixedOnly(catOf(b)) && cents(b.spent) <= cents(b.limit)
  const rows = items.filter(b => !inPlan(b)).sort((a, b) => b.spent / b.limit - a.spent / a.limit || b.spent - a.spent)
  const planned = items.filter(inPlan)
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
  // "570,68 / 300": plain numbers, decimals only where there are some
  const num = (v: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }).format(v)

  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <h3 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: 0 }}>{title}</h3>
        {overCount > 0 && (
          <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11, fontWeight: 700, color: 'var(--aurora-over)', background: 'color-mix(in srgb, var(--aurora-over) 14%, transparent)', padding: '2px 9px', borderRadius: 99, whiteSpace: 'nowrap' }}>
            {t.dashboard.budgetOverCount.replace('{n}', String(overCount))}
          </span>
        )}
      </div>

      {items.length === 0 ? empty : (() => {
      const split = !!wide && rows.length > 0 && planned.length > 0
      const rowsEl = rows.map(b => {
        const level = levelOf(b)
        const color = BUDGET_LEVEL_COLOR[level]
        const pct = (b.spent / b.limit) * 100
        // Past the limit the bar is the spend; the white mark shows where the limit was
        const limitAt = level === 'over' ? Math.min((b.limit / b.spent) * 100, 100) : null
        return (
          <div key={b.categoryId} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0' }}>
            {iconTile(b)}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 5 }}>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{b.categoryName}</span>
                <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  <b style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color }}>{formatPercent(pct)}</b>
                  {' · '}{num(b.spent)} / {num(b.limit)}
                </span>
              </div>
              <div style={{ position: 'relative', height: 6, borderRadius: 9, background: 'var(--aurora-gline)', overflow: 'hidden', display: 'flex' }}>
                {limitAt !== null ? (
                  <>
                    <div style={{ height: '100%', width: `${limitAt}%`, background: color, opacity: 0.55 }} />
                    <div style={{ height: '100%', width: `${100 - limitAt}%`, background: color }} />
                    <div style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${limitAt}% - 1px)`, width: 2, background: 'var(--aurora-hi)' }} />
                  </>
                ) : (
                  <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: color, borderRadius: 9 }} />
                )}
              </div>
            </div>
          </div>
        )
      })

      const plannedEl = planned.length > 0 && (
        <>
          <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11.5, color: 'var(--aurora-faint)', margin: rows.length > 0 && !split ? '10px 0 2px' : '7px 0 2px', paddingTop: rows.length > 0 && !split ? 10 : 0, borderTop: rows.length > 0 && !split ? '1px solid var(--aurora-gline)' : 'none' }}>{t.dashboard.budgetPlanned}</p>
          {planned.map(b => (
            <div key={b.categoryId} title={cents(b.spent) < cents(b.limit) ? undefined : t.expenses.categories.paidAsPlanned} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
              {iconTile(b)}
              <span style={{ flex: 1, minWidth: 0, fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.categoryName}</span>
              <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 11, fontWeight: 700, color: 'var(--aurora-lo)', background: 'color-mix(in srgb, var(--aurora-lo) 16%, transparent)', padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', flexShrink: 0 }}>
                {cents(b.spent) < cents(b.limit)
                  ? t.dashboard.fixedWaiting.replace('{amount}', formatAmount(b.limit - b.spent))
                  : `✓ ${t.expenses.fixed.statusPaid}`}
              </span>
            </div>
          ))}
        </>
      )

      return split ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', columnGap: 32, alignItems: 'start' }}>
          <div style={{ minWidth: 0 }}>{rowsEl}</div>
          <div style={{ minWidth: 0 }}>{plannedEl}</div>
        </div>
      ) : <>{rowsEl}{plannedEl}</>
      })()}
    </GlassCard>
  )
}
