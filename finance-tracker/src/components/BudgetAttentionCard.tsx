import type { ReactNode } from 'react'
import type { Category } from '../types'
import { GlassCard } from './GlassCard'
import { CategoryTiles, type CategoryFigure } from './CategoryTiles'
import { SplitBar, type MemberShare } from './CategoryBudget'
import { useFormatters } from '../hooks/useFormatters'
import { useTranslation } from '../i18n'
import { limitFigure } from '../utils/categoryFigure'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'

export interface BudgetAttentionItem {
  categoryId: string
  categoryName: string
  spent: number
  limit: number
}

/** One budget with its own total: the user's categories, or the ones shared with the family. */
export interface BudgetPart {
  id: 'own' | 'shared'
  items: BudgetAttentionItem[]
  /** Spent by today at an even pace (running month only): on pace or ahead. */
  expected?: number
  /** Fixed payments of these categories that are still to come this month. */
  fixedToCome?: number
  /** "Moje", shared categories: the figures are the family's, so the bar says who spent how much. */
  split?: MemberShare[]
}

const FALLBACK_COLOR = '#6b7280'

/**
 * Dashboard "Rozpočet": what is left in total, then every category the same way,
 * the worst first: small rings on the phone (the card stays short), tiles with
 * a bar on desktop. A tap opens the category in Kategórie.
 * Own and shared categories never add up: their limits belong to someone else.
 * Categories whose limit is only their fixed payments never warn: "čaká 450 €" until the payments are in, then "✓ zaplatené" (O13).
 */
export function BudgetAttentionCard({ title, parts, categories, empty, daysLeft, onOpenCategory }: {
  title: string
  /** Parts without a category are left out. */
  parts: BudgetPart[]
  categories: Category[]
  /** Shown when no category has a limit. */
  empty?: ReactNode
  /** Days after today to the end of the month (running month only), for the sum a day. */
  daysLeft?: number
  onOpenCategory: (categoryId: string) => void
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPair, formatPercent } = useFormatters()
  const key = (n: string) => n.trim().toLowerCase()
  const catOf = (b: BudgetAttentionItem) => categories.find(c => c.id === b.categoryId) ?? categories.find(c => key(c.name) === key(b.categoryName))
  const levelOf = (b: BudgetAttentionItem) => budgetLevel(b.spent, b.limit, limitIsFixedOnly(catOf(b)))
  const cents = (n: number) => Math.round(n * 100)
  const inPlan = (b: BudgetAttentionItem) => limitIsFixedOnly(catOf(b)) && cents(b.spent) <= cents(b.limit)
  const loud = (b: BudgetAttentionItem) => levelOf(b) === 'over' || levelOf(b) === 'near'
  const orderOf = (items: BudgetAttentionItem[]) => {
    const rows = items.filter(b => !inPlan(b)).sort((a, b) => b.spent / b.limit - a.spent / a.limit || b.spent - a.spent)
    return [...rows.filter(loud), ...rows.filter(b => !loud(b)), ...items.filter(inPlan)]
  }

  const status = (b: BudgetAttentionItem) => cents(b.spent) > cents(b.limit)
    ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(b.spent - b.limit))
    : inPlan(b) && cents(b.spent) >= cents(b.limit) ? `✓ ${t.expenses.fixed.statusPaid}`
    : (inPlan(b) ? t.dashboard.fixedWaiting : t.dashboard.budgetLeft).replace('{amount}', formatAmount(b.limit - b.spent))

  // Under the ring what is left (minus = over the limit)
  const figure = (b: BudgetAttentionItem, inShared: boolean): CategoryFigure => {
    const color = BUDGET_LEVEL_COLOR[levelOf(b)]
    const paid = inPlan(b) && cents(b.spent) >= cents(b.limit)
    return {
      id: b.categoryId, name: b.categoryName, icon: catOf(b)?.icon, color: catOf(b)?.color ?? FALLBACK_COLOR, shared: catOf(b)?.shared && !inShared,
      ...limitFigure(b.spent, b.limit, color),
      short: paid ? '✓' : formatAmountWhole(Math.round(b.limit - b.spent)),
      text: status(b), label: status(b), title: formatPair(b.spent, b.limit),
      tone: loud(b) ? color : undefined,
      onSelect: () => onOpenCategory(b.categoryId),
    }
  }
  const shown = parts.filter(p => p.items.length > 0)
  const spentOf = (p: BudgetPart) => p.items.reduce((n, b) => n + b.spent, 0)
  const limitOf = (p: BudgetPart) => p.items.reduce((n, b) => n + b.limit, 0)
  const overCount = shown.flatMap(p => p.items).filter(b => !inPlan(b) && levelOf(b) === 'over').length
  // 2 % of the budget is noise, not a faster pace
  const ahead = shown.some(p => p.expected !== undefined && spentOf(p) > p.expected + limitOf(p) * 0.02)
  const chip = overCount > 0 ? { text: t.dashboard.budgetOverCount.replace('{n}', String(overCount)), color: 'var(--aurora-over)' }
    : shown.every(p => p.expected === undefined) ? null
    : ahead ? { text: t.dashboard.budgetAhead, color: 'var(--aurora-amber)' }
    : { text: t.dashboard.budgetOnPace, color: 'var(--aurora-emerald)' }

  const partOf = (p: BudgetPart, i: number) => {
    const { split } = p
    const spent = spentOf(p)
    const limit = limitOf(p)
    const left = limit - spent
    // What can be spent a day: fixed payments still to come are not free money (on the last day it is just the sum above)
    const perDay = daysLeft && daysLeft > 1 ? (left - (p.fixedToCome ?? 0)) / daysLeft : null
    const label = split ? (left < 0 ? t.dashboard.budgetFamilyOver : t.dashboard.budgetFamilyLeft)
      : shown.length > 1 ? (left < 0 ? t.dashboard.budgetOwnOver : t.dashboard.budgetOwnLeft)
      : left < 0 ? t.dashboard.budgetOverTotal : daysLeft === undefined ? t.dashboard.budgetRemaining : t.dashboard.budgetLeftMonth
    return (
      <div key={p.id} className="bp" style={{ ['--rows' as string]: Math.ceil(p.items.length / 2), ...(i > 0 && { marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--aurora-gline)' }) }}>
        <div className="bp-sum">
        <div className="quiet-line">{label}</div>
        <div className="big-sum" style={left < 0 ? { color: 'var(--aurora-over)' } : undefined}>{formatAmount(Math.abs(left))}</div>
        {split ? <div style={{ margin: '14px 0 10px', borderRadius: 99, overflow: 'hidden' }}><SplitBar parts={split} spent={spent} limit={limit} height={14} /></div> : (
          <div style={{ height: 14, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden', margin: '14px 0 10px' }}>
            <div style={{ height: '100%', width: `${Math.min((spent / limit) * 100, 100)}%`, borderRadius: 99, background: left < 0 ? 'var(--aurora-over)' : 'var(--aurora-out)' }} />
          </div>
        )}
        <div className="quiet-line" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0 12px' }}>
          <span>{formatPair(spent, limit)}</span>
          {perDay !== null && perDay > 0 && <b style={{ color: 'var(--aurora-hi)' }}>{t.dashboard.budgetPerDay.replace('{amount}', formatAmount(perDay))}</b>}
        </div>
        {split && (
          <div style={{ marginTop: 8 }}>
            {split.map(m => <span key={m.id} className="member-line"><i style={{ background: m.color }} /><span>{m.me ? t.expenses.categories.you : m.name}</span><small>{formatPercent(spent > 0 ? Math.round((m.amount / spent) * 100) : 0)}</small><b>{formatAmount(m.amount)}</b></span>)}
          </div>
        )}
        </div>
        <div className="bp-tiles"><CategoryTiles items={orderOf(p.items).map(b => figure(b, !!split))} /></div>
      </div>
    )
  }

  return (
    <GlassCard radius={20} className={shown.length > 1 ? 'bp-card is-two' : 'bp-card'}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 28, marginBottom: 10 }}>
        <h3 className="card-title">{title}</h3>
        {chip && shown.length > 0 && (
          <span className="over-chip" style={{ color: chip.color, background: `color-mix(in srgb, ${chip.color} 14%, transparent)` }}>{chip.text}</span>
        )}
      </div>

      {shown.length === 0 ? empty : shown.map(partOf)}
    </GlassCard>
  )
}
