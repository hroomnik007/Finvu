import type { CSSProperties, ReactNode } from 'react'
import type { Category } from '../types'
import type { SharedBudget } from '../hooks/useSharedBudgets'
import { CategoryTiles, type CategoryFigure } from './CategoryTiles'
import { limitFigure } from '../utils/categoryFigure'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR, isPastLimit } from '../utils/budgetLevel'
import { useTranslation } from '../i18n'
import { useFormatters } from '../hooks/useFormatters'

const FALLBACK_COLOR = '#6b7280'

export interface BudgetOverviewItem {
  categoryId: string
  categoryName: string
  categoryIcon?: string | null
  percentage: number
  spent: number
  limit: number
  /** Shared category: the family's spend against the common limit. */
  shared?: SharedBudget
}

/**
 * Budget per category for the desktop side panel (Variabilné): the same tiles
 * as Prehľad / Rozpočet with the total at the end. A shared category shows the
 * family's figures, its limit is common.
 */
export function BudgetOverviewCard({ title, items, categories, onRowClick, empty, footer, style }: {
  title: string
  items: BudgetOverviewItem[]
  categories: Category[]
  onRowClick?: (categoryId: string) => void
  empty?: ReactNode
  footer?: ReactNode
  style?: CSSProperties
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPair } = useFormatters()
  // A shared limit is common, so the total counts the family's spend in it (as in Kategórie)
  const totalSpent = items.reduce((s, b) => s + (b.shared?.spent ?? b.spent), 0)
  const totalLimit = items.reduce((s, b) => s + b.limit, 0)

  const figure = (b: BudgetOverviewItem): CategoryFigure => {
    const cat = categories.find(c => c.id === b.categoryId)
    const { spent, limit } = b.shared ?? b
    const level = budgetLevel(spent, limit, limitIsFixedOnly(cat))
    const color = BUDGET_LEVEL_COLOR[level]
    const text = isPastLimit(spent, limit) ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(spent - limit))
      : level === 'planned' ? `✓ ${t.expenses.fixed.statusPaid}`
      : t.dashboard.budgetLeft.replace('{amount}', formatAmount(limit - spent))
    return {
      id: b.categoryId, name: b.categoryName, icon: b.categoryIcon ?? cat?.icon, color: cat?.color ?? FALLBACK_COLOR, shared: cat?.shared,
      ...limitFigure(spent, limit, color),
      short: formatAmountWhole(Math.round(limit - spent)), text, label: text, title: formatPair(spent, limit),
      tone: level === 'over' || level === 'near' ? color : undefined,
      onSelect: onRowClick && (() => onRowClick(b.categoryId)),
    }
  }

  return (
    <div style={{
      background: 'var(--aurora-glass)',
      border: '1px solid transparent',
      borderRadius: 16,
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      padding: 16,
      ...style,
    }}>
      <p style={{ fontFamily: "'Outfit', sans-serif", fontSize: 14, fontWeight: 600, color: 'var(--aurora-hi)', margin: '0 0 8px' }}>{title}</p>
      {items.length > 0 && <div style={{ marginBottom: 12 }}><CategoryTiles items={items.map(figure)} /></div>}
      {items.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, marginTop: 2, borderTop: '1px solid var(--aurora-gline)', fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-faint)' }}>
          <span>{t.annual.total}</span>
          <span style={{ fontFamily: "'Outfit', sans-serif", fontWeight: 700, color: 'var(--aurora-hi)', fontVariantNumeric: 'tabular-nums' }}>
            {formatAmount(totalSpent)} <span style={{ fontWeight: 500, color: 'var(--aurora-faint)' }}>{t.expenses.categories.ofLimit.replace('{amount}', formatAmount(totalLimit))}</span>
          </span>
        </div>
      )}
      {items.length === 0 && empty}
      {items.length > 0 && footer}
    </div>
  )
}
