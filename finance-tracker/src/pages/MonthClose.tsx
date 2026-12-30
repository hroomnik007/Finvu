import { useEffect, useState } from 'react'
import { Tag } from 'lucide-react'
import { PageHead } from '../components/PageHead'
import { GlassCard } from '../components/GlassCard'
import { QueryError, Skeleton } from '../components/QueryState'
import { closedMonth, markMonthCloseSeen, useMonthClose } from '../hooks/useMonthClose'
import { useFormatters } from '../hooks/useFormatters'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { useTranslation } from '../i18n'
import { BUDGET_LEVEL_COLOR } from '../utils/budgetLevel'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import type { Page } from '../App'

const cardTitle: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 12px' }
const tileLabel: React.CSSProperties = { fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 700, color: 'var(--aurora-faint)', marginBottom: 4 }
const tileValue: React.CSSProperties = { fontFamily: "'Outfit', sans-serif", fontSize: 'clamp(14px, 4.2vw, 19px)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

/**
 * Mesačná uzávierka: opened from the notification or the Prehľad strip in the
 * first week of a month. Full width (U10): on the left the month's result and
 * the categories that ended over their limit, on the right the expenses
 * without a category (each with a picker) and the month before for comparison.
 */
export function MonthClosePage({ onNavigate, onMonthChange }: {
  onNavigate: (page: Page) => void
  onMonthChange: (month: number, year: number, onPage?: Page) => void
}) {
  const { t } = useTranslation()
  const { formatAmount, formatDate } = useFormatters()
  const feedback = useSaveFeedback()
  const [{ month, year }] = useState(() => closedMonth())
  const { isLoading, isError, refetch, income, expense, result, prev, over, uncategorized, categories, updateVariableExpense } = useMonthClose(month, year)
  // Opened: the Prehľad strip for this month is done
  useEffect(() => { markMonthCloseSeen(month, year) }, [month, year])
  const expenseCategories = categories.filter(c => c.type !== 'income')
  const monthTitle = `${t.months[month - 1]} ${year}`

  const assign = async (id: string, categoryId: string) => {
    if (!categoryId) return
    try { await updateVariableExpense(id, { categoryId }); feedback.saved() } catch (err) { feedback.failed(err) }
  }

  const openMonth = () => { onMonthChange(month, year, 'dashboard'); onNavigate('dashboard') }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: `20px calc(20px + var(--page-inset, 0px)) var(--page-pad-bottom-nofab)` }}>
      <PageHead />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <h1 style={{ fontFamily: "'Outfit', sans-serif", fontSize: 20, fontWeight: 700, color: 'var(--aurora-hi)', margin: 0 }}>
            {t.notifications.monthCloseTitle.replace('{month}', monthTitle)}
          </h1>
          <button type="button" onClick={openMonth}
            style={{ height: 34, padding: '0 14px', borderRadius: 20, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            {t.notifications.mcOpenMonth}
          </button>
        </div>

        <div className="month-close-grid">
        <div className="month-close-col">
        {isError ? <QueryError onRetry={refetch} /> : (
          <GlassCard radius={18} style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            {([
              [t.dashboard.income, `+${formatAmount(income)}`, 'var(--aurora-emerald)'],
              [t.dashboard.expenses, `−${formatAmount(expense)}`, 'var(--aurora-expense)'],
              [t.dashboard.monthResult, `${result >= 0 ? '+' : '−'}${formatAmount(Math.abs(result))}`, result >= 0 ? 'var(--aurora-emerald)' : 'var(--aurora-rose)'],
            ] as const).map(([label, value, color]) => (
              <div key={label} style={{ minWidth: 0 }}>
                <div style={tileLabel}>{label}</div>
                {isLoading ? <Skeleton width="80%" height={18} /> : <div style={{ ...tileValue, color }}>{value}</div>}
              </div>
            ))}
          </GlassCard>
        )}

        <GlassCard radius={18}>
          <h2 style={cardTitle}>{t.notifications.mcOverLimit}</h2>
          {over.length === 0 ? (
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-emerald)', margin: 0 }}>{t.dashboard.budgetAllOk}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {over.map(s => {
                const cat = categories.find(c => c.id === s.categoryId)
                const Icon = CATEGORY_ICON_MAP[cat?.icon ?? s.categoryIcon ?? ''] ?? Tag
                const color = cat?.color ?? s.categoryColor
                return (
                  <div key={s.categoryId} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 10, background: `color-mix(in srgb, ${color} 16%, transparent)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Icon size={15} color={color} strokeWidth={1.8} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.categoryName}</div>
                      <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{formatAmount(s.spent)} / {formatAmount(s.limit)}</div>
                    </div>
                    <span style={{ fontFamily: "'Outfit', sans-serif", fontSize: 13, fontWeight: 700, color: BUDGET_LEVEL_COLOR.over, whiteSpace: 'nowrap' }}>
                      {t.expenses.categories.overBy.replace('{amount}', formatAmount(s.spent - s.limit))}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </GlassCard>

        </div>
        <div className="month-close-col">
        <GlassCard radius={18}>
          <h2 style={cardTitle}>{t.notifications.mcUncategorized}</h2>
          {uncategorized.length === 0 ? (
            <p style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-emerald)', margin: 0 }}>{t.notifications.mcAllCategorized}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {uncategorized.map(e => (
                <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                    <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, color: 'var(--aurora-hi)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.note || t.annual.noCategory}</div>
                    <div style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>{formatDate(e.date)} · {formatAmount(e.amount)}</div>
                  </div>
                  <select
                    defaultValue=""
                    aria-label={`${t.notifications.mcAssign}: ${e.note || formatAmount(e.amount)}`}
                    onChange={ev => void assign(e.id!, ev.target.value)}
                    style={{ height: 34, padding: '0 10px', borderRadius: 10, border: '1px solid var(--aurora-violet)', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', colorScheme: 'var(--aurora-color-scheme)', maxWidth: '100%' }}
                  >
                    <option value="" disabled>{t.notifications.mcAssign}</option>
                    {expenseCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        {/* Only here, not in the Prehľad hero: the closed month against the one before */}
        {prev && (
          <GlassCard radius={18}>
            <h2 style={cardTitle}>{t.notifications.mcCompare}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', columnGap: 16, rowGap: 8, alignItems: 'baseline', fontFamily: "'Manrope', sans-serif", fontSize: 13 }}>
              <span />
              <span style={{ fontSize: 13, color: 'var(--aurora-faint)', textAlign: 'right' }}>{t.notifications.mcPrevMonth}</span>
              <span style={{ fontSize: 13, color: 'var(--aurora-faint)', textAlign: 'right' }}>{t.months[month - 1]}</span>
              {([
                [t.dashboard.income, prev.income, income],
                [t.dashboard.expenses, prev.expense, expense],
                [t.dashboard.monthResult, prev.result, result],
              ] as const).map(([label, a, b]) => (
                <div key={label} style={{ display: 'contents' }}>
                  <span style={{ color: 'var(--aurora-lo)' }}>{label}</span>
                  <span style={{ color: 'var(--aurora-faint)', textAlign: 'right', whiteSpace: 'nowrap' }}>{a < 0 ? '−' : ''}{formatAmount(Math.abs(a))}</span>
                  <span style={{ color: 'var(--aurora-hi)', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>{b < 0 ? '−' : ''}{formatAmount(Math.abs(b))}</span>
                </div>
              ))}
            </div>
          </GlassCard>
        )}
        </div>
        </div>
      </div>
    </div>
  )
}
