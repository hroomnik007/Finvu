import { useState, type ReactNode } from 'react'
import { Tag } from 'lucide-react'
import type { Category } from '../types'
import { GlassCard } from './GlassCard'
import { CategoryIconTile } from './CategoryIconTile'
import { pluralText } from '../utils/plural'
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
 * Dashboard "Rozpočet": what is left and how much that is a day, with a mark
 * of an even pace on the bar. Then what needs attention: categories over the
 * limit or close to it say in money how much is over / left. The rest is
 * within the limit and shows as small rings, all visible at once.
 * Categories whose limit is only their fixed payments never warn: "čaká 450 €"
 * until the payments are in, then "✓ zaplatené" (O13).
 */
export function BudgetAttentionCard({ title, items, categories, empty, expected, daysLeft, fixedToCome = 0, wide, showScope, onOpenCategory }: {
  title: string
  items: BudgetAttentionItem[]
  categories: Category[]
  /** Shown when no category has a limit. */
  empty?: ReactNode
  /** Spent by today at an even pace (running month only): the mark on the total bar. */
  expected?: number
  /** Days after today to the end of the month (running month only), for the sum a day. */
  daysLeft?: number
  /** Fixed payments of these categories that are still to come this month. */
  fixedToCome?: number
  /** Desktop, two columns wide: the total on the left, tinted tiles and rings on the right. */
  wide?: boolean
  /** Family view: own categories count only the user, shared ones the family, so each says which. */
  showScope?: boolean
  onOpenCategory: (categoryId: string) => void
}) {
  const { t, locale } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPair } = useFormatters()
  const [picked, setPicked] = useState<string | null>(null)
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

  const colorOf = (b: BudgetAttentionItem) => catOf(b)?.color ?? FALLBACK_COLOR
  const scopeOf = (b: BudgetAttentionItem) => showScope ? (catOf(b)?.shared ? t.dashboard.scopeFamily : t.dashboard.scopeOwn) : null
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
      <div style={{ position: 'relative', height: 7, borderRadius: 9, background: 'var(--aurora-track)', overflow: 'hidden', display: 'flex' }}>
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
  // Over the limit or close to it: a row on the phone, a tile in its level's colour on desktop
  const loudRow = (b: BudgetAttentionItem) => {
    const color = BUDGET_LEVEL_COLOR[levelOf(b)]
    return (
      <div key={b.categoryId} className={wide ? 'budget-tile' : undefined} style={wide ? { background: `color-mix(in srgb, ${color} 10%, transparent)` } : undefined}>
        <button type="button" className="cat-row" title={formatPair(b.spent, b.limit)} onClick={() => onOpenCategory(b.categoryId)}>
          <CategoryIconTile icon={catOf(b)?.icon} color={colorOf(b)} />
          <span className="cat-row-main">
            <span className="cat-row-top">
              <span className="cat-row-name">{b.categoryName}{scopeOf(b) && <small> {scopeOf(b)}</small>}</span>
              <span className="cat-row-sum" style={{ color }}>{status(b)}</span>
            </span>
            {bar(b)}
          </span>
        </button>
      </div>
    )
  }
  // Within the limit: a small ring that fills up; a tap says how much is left
  const ring = (b: BudgetAttentionItem) => {
    const on = picked === b.categoryId
    const pct = Math.min((b.spent / b.limit) * 100, 100)
    const Icon = CATEGORY_ICON_MAP[catOf(b)?.icon ?? ''] ?? Tag
    return (
      <button key={b.categoryId} type="button" className="budget-ring" aria-pressed={on} aria-label={`${b.categoryName}: ${status(b)}`} onClick={() => setPicked(on ? null : b.categoryId)}>
        <span className="budget-ring-dial">
          <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden>
            <circle cx="28" cy="28" r="25" fill="none" stroke="var(--aurora-track)" strokeWidth="4.5" />
            {pct > 0 && <circle cx="28" cy="28" r="25" fill="none" stroke={BUDGET_LEVEL_COLOR[levelOf(b)]} strokeWidth="4.5" strokeLinecap="round" pathLength={100} strokeDasharray={`${pct} 100`} transform="rotate(-90 28 28)" />}
          </svg>
          <Icon size={21} color={colorOf(b)} strokeWidth={1.8} aria-hidden />
        </span>
        <span className="budget-ring-name">{b.categoryName}</span>
      </button>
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
  // What can be spent a day: fixed payments still to come are not free money
  const perDay = daysLeft && daysLeft > 0 ? (left - fixedToCome) / daysLeft : null
  const shown = calm.find(b => b.categoryId === picked)

  return (
    <GlassCard radius={20}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 28, marginBottom: 10 }}>
        <h3 className="card-title">{title}</h3>
        {chip && items.length > 0 && (
          <span className="over-chip" style={{ color: chip.color, background: `color-mix(in srgb, ${chip.color} 14%, transparent)` }}>{chip.text}</span>
        )}
      </div>

      {items.length === 0 ? empty : (
        <div className={wide ? 'split-card' : undefined}>
          <div style={{ minWidth: 0 }}>
            <div className="quiet-line">{left < 0 ? t.dashboard.budgetOverTotal : daysLeft === undefined ? t.dashboard.budgetRemaining : t.dashboard.budgetLeftMonth}</div>
            <div className="big-sum" style={left < 0 ? { color: 'var(--aurora-over)' } : undefined}>{formatAmount(Math.abs(left))}</div>
            {perDay !== null && perDay > 0 && (
              <div className="quiet-line">
                <b style={{ color: 'var(--aurora-hi)' }}>{t.dashboard.budgetPerDay.replace('{amount}', formatAmount(perDay))}</b> · {pluralText(daysLeft!, t.dashboard.daysMore, locale)}
                {fixedToCome > 0 && <> · {t.dashboard.budgetFixedToCome.replace('{amount}', formatAmount(fixedToCome))}</>}
              </div>
            )}
            <div style={{ position: 'relative', margin: '16px 0 12px' }}>
              <div style={{ height: 14, borderRadius: 99, background: 'var(--aurora-track)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min((spent / limit) * 100, 100)}%`, borderRadius: 99, background: left < 0 ? 'var(--aurora-over)' : 'var(--aurora-out)' }} />
              </div>
              {markAt !== null && (
                <span aria-hidden style={{ position: 'absolute', top: -5, left: `calc(${markAt}% - 1.5px)`, width: 3, height: 24, borderRadius: 2, background: 'var(--aurora-hi)', boxShadow: '0 0 0 2px var(--aurora-card)' }} />
              )}
            </div>
            <div className="quiet-line">{t.dashboard.budgetSpentOf.replace('{spent}', formatAmount(spent)).replace('{limit}', formatAmountWhole(limit))}</div>
            {expected !== undefined && (
              <div className="quiet-line" style={{ marginTop: 4 }}>
                {t.dashboard.budgetMark.replace('{amount}', formatAmountWhole(Math.round(expected)))}
                {Math.abs(spent - expected) >= 1 && ` ${(spent > expected ? t.dashboard.budgetMarkAbove : t.dashboard.budgetMarkBelow).replace('{amount}', formatAmountWhole(Math.round(Math.abs(spent - expected))))}`}
              </div>
            )}
          </div>

          <div style={{ minWidth: 0, marginTop: wide ? 0 : 12 }}>
            {attention.length > 0
              ? <div className={wide ? 'budget-tiles' : undefined}>{attention.map(loudRow)}</div>
              : <p className="quiet-line" style={{ color: 'var(--aurora-hi)', margin: 0 }}>{t.dashboard.budgetAllOk}</p>}
            {calm.length > 0 && (
              <>
                {attention.length > 0 && (
                  <p className="quiet-line" style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, margin: '12px 0 0' }}><span>{t.dashboard.budgetInLimit}</span><span>{calm.length}</span></p>
                )}
                <div className="budget-rings">{calm.map(ring)}</div>
                {shown && (
                  <div className="cat-detail" role="status" style={{ margin: '10px 0 0' }}>
                    <div className="cat-row-top">
                      <span className="cat-row-name">{shown.categoryName}{scopeOf(shown) && <small> {scopeOf(shown)}</small>}</span>
                      <span className="cat-row-sum">{formatPair(shown.spent, shown.limit)}</span>
                    </div>
                    <div className="cat-row-top">
                      <span className="quiet-line">{status(shown)}</span>
                      <button type="button" className="card-link" style={{ minHeight: 32 }} onClick={() => onOpenCategory(shown.categoryId)}>{t.dashboard.budgetOpen}</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </GlassCard>
  )
}
