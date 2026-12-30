// The rows of Kategórie: the everyday one with its budget and a detail under
// it, and the one for arranging (select several, drag to reorder).
import { Check, ChevronRight, GripVertical, Pencil, Receipt, Users } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useFormatters } from '../../hooks/useFormatters'
import { useTranslation } from '../../i18n'
import type { Category } from '../../types'
import { sharedFixedLimit } from '../../utils/sharedLimit'
import { budgetLevel, limitIsFixedOnly, BUDGET_LEVEL_COLOR } from '../../utils/budgetLevel'
import { CategoryIconTile } from '../CategoryIconTile'
import { SplitBar } from '../CategoryBudget'
import type { MemberShare } from '../CategoryBudget'

export type BudgetStatus = { categoryId: string; spent: number; percentage: number; limit: number }

// "fixné X + variabilné Y" for auto-limit categories that reserve room for variable spending
// (and shared ones whose limit is the household's fixed expenses plus a common reserve)
function limitBreakdown(cat: Category, formatAmount: (n: number) => string, t: ReturnType<typeof useTranslation>['t']): string {
  const shared = sharedFixedLimit(cat)
  if (shared) {
    if (!shared.reserve) return ''
    return t.expenses.categories.limitBreakdown.replace('{fixed}', formatAmount(shared.fixedTotal)).replace('{reserve}', formatAmount(shared.reserve))
  }
  if (!cat.autoLimit || !cat.limitReserve || cat.budgetLimit == null) return ''
  const fixed = Math.max(0, cat.budgetLimit - cat.limitReserve)
  return t.expenses.categories.limitBreakdown.replace('{fixed}', formatAmount(fixed)).replace('{reserve}', formatAmount(cat.limitReserve))
}

const SharedMark = () => {
  const { t } = useTranslation()
  return <Users size={13} color="var(--aurora-faint)" aria-label={t.expenses.categories.sharedBadge} style={{ display: 'inline', marginLeft: 6, verticalAlign: '-1px' }} />
}

/**
 * One expense category: spend, a bar against the limit and what is left in
 * money. A shared category counts the whole family (its limit is common). A
 * tap opens the detail with the links to its payments and to its form.
 */
export function CategoryRow({ cat, status, split, totalSpent, daysLeft, fixedToCome, open, onToggle, onEdit, onShowPayments }: {
  cat: Category
  /** Own spend, or the family's for a shared category. */
  status: BudgetStatus | undefined
  /** Shared category only: who spent how much of it. */
  split?: MemberShare[]
  /** This month's spend of all categories, for the share. */
  totalSpent: number
  daysLeft: number
  /** Fixed payments of the category still to come this month; undefined = not known here. */
  fixedToCome: number | undefined
  open: boolean
  onToggle: () => void
  onEdit: () => void
  onShowPayments: () => void
}) {
  const { t } = useTranslation()
  const { formatAmount, formatAmountWhole, formatPercent } = useFormatters()
  const ct = t.expenses.categories
  const spent = status?.spent ?? 0
  const limit = cat.budgetLimit != null ? status?.limit ?? 0 : 0
  const fixedOnly = limitIsFixedOnly(cat)
  const level = budgetLevel(spent, limit, fixedOnly)
  const color = BUDGET_LEVEL_COLOR[level]
  const loud = level === 'over' || level === 'near'
  const breakdown = limitBreakdown(cat, formatAmount, t)
  const text = limit <= 0 ? ct.noLimit
    : level === 'over' ? t.dashboard.budgetOverBy.replace('{amount}', formatAmount(spent - limit))
    : level === 'planned' ? `✓ ${ct.paidAsPlanned}`
    : ct.leftAmount.replace('{amount}', formatAmount(limit - spent))
  const free = fixedToCome === undefined ? 0 : limit - spent - fixedToCome
  const members = split?.filter(m => m.amount > 0) ?? []

  return (
    <div data-cat-id={cat.id} className={loud ? 'cat-cell is-loud' : 'cat-cell'} style={loud ? { ['--cell-tint' as string]: color } : undefined}>
      <button type="button" className="cat-row" aria-expanded={open} onClick={onToggle}>
        <CategoryIconTile icon={cat.icon} color={cat.color} />
        <span className="cat-row-main">
          <span className="cat-row-top">
            <span className="cat-row-name">{cat.name}{cat.shared && <SharedMark />}</span>
            <span className="cat-row-sum">{formatAmount(spent)}</span>
          </span>
          {limit > 0 && <SplitBar title={formatPercent((spent / limit) * 100)} parts={[{ id: 'all', amount: spent, color }]} spent={spent} limit={limit} height={7} />}
          <span className="cat-row-top cat-row-note">
            <span style={loud ? { color, fontWeight: 700 } : undefined}>{text}</span>
            {limit > 0 && <span>{ct.ofLimit.replace('{amount}', formatAmountWhole(limit))}</span>}
          </span>
        </span>
      </button>
      {open && (
        <div className="cat-detail">
          {members.map(m => (
            <span key={m.id} className="member-line"><i style={{ background: m.color }} /><span>{m.me ? ct.you : m.name}</span><b>{formatAmount(m.amount)}</b></span>
          ))}
          {breakdown && <span className="quiet-line">{breakdown}</span>}
          {totalSpent > 0 && <span className="cat-row-top"><span className="quiet-line">{ct.shareOfSpending}</span><b>{formatPercent((spent / totalSpent) * 100)}</b></span>}
          {limit > 0 && !fixedOnly && free > 0 && daysLeft > 0 && (
            <span className="cat-row-top"><span className="quiet-line">{ct.perDayLeft}</span><b>{formatAmount(free / daysLeft)}</b></span>
          )}
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
            <button type="button" className="soft-pill cat-action" onClick={onShowPayments}><Receipt size={15} aria-hidden />{ct.showPayments}</button>
            <button type="button" className="soft-pill cat-action" onClick={onEdit}><Pencil size={14} aria-hidden />{ct.bulkEdit}</button>
          </span>
        </div>
      )}
    </div>
  )
}

/** An income category has no limit and no bar: a tap opens its form. */
export function IncomeCategoryRow({ cat, onEdit }: { cat: Category; onEdit: () => void }) {
  return (
    <div data-cat-id={cat.id} className="cat-cell">
      <button type="button" className="cat-row" onClick={onEdit}>
        <CategoryIconTile icon={cat.icon} color={cat.color} />
        <span className="cat-row-main"><span className="cat-row-name">{cat.name}</span></span>
        <ChevronRight size={16} color="var(--aurora-faint)" aria-hidden style={{ flexShrink: 0 }} />
      </button>
    </div>
  )
}

/** While arranging: a tap selects the category, the handle drags it. */
export function ArrangeCategoryRow({ cat, selected, onToggle }: { cat: Category; selected: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cat.id! })
  return (
    <div ref={setNodeRef} style={{ display: 'flex', alignItems: 'center', gap: 4, transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.85 : 1, position: 'relative', zIndex: isDragging ? 2 : undefined, background: 'var(--aurora-card)' }}>
      <button type="button" className="cat-row" role="checkbox" aria-checked={selected} onClick={onToggle} style={{ flex: 1, minWidth: 0, margin: '0 0 0 -8px' }}>
        <span aria-hidden className={selected ? 'pick-dot is-on' : 'pick-dot'}>{selected && <Check size={14} strokeWidth={3} />}</span>
        <CategoryIconTile icon={cat.icon} color={cat.color} size={34} />
        <span className="cat-row-main"><span className="cat-row-name">{cat.name}{cat.shared && <SharedMark />}</span></span>
      </button>
      <button type="button" {...attributes} {...listeners} aria-label={`${t.common.reorder}: ${cat.name}`} style={{ width: 44, height: 44, marginRight: -10, border: 'none', background: 'transparent', color: 'var(--aurora-faint)', display: 'grid', placeItems: 'center', flexShrink: 0, cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none' }}>
        <GripVertical size={16} aria-hidden />
      </button>
    </div>
  )
}
